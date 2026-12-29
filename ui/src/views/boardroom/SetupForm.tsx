/* Debatten-Setup: Briefing, Framework, Budget-Preset, Teilnehmer, Anhang.
 *
 * The form owns no transport — it emits a `BoardroomRequestPayload` via
 * `onStart`. Two contract notes are surfaced in the UI itself rather than
 * hidden:
 *
 * - The "Budget-Stufe" is a preset over `rounds` + `reasoning_level`, because
 *   `BoardroomRequest` has no budget field (see `BUDGET_PRESETS`).
 * - MoA (Paket 3): `use_moa` plus optional reference-model rows and an
 *   aggregator (`moa_reference_models`/`moa_aggregator`); empty rows are
 *   omitted and the backend defaults in `dispatch_boardroom_rounds` apply.
 *   The chairman is selectable via `chairman_id` (model/provider overrides
 *   for the chairman slot itself are per-slot `model_id`/`provider` fields —
 *   the deprecated top-level chairman overrides are ignored by the backend).
 * - Custom slots carry a free-text `role_name` plus a real `profile_id`
 *   (the backend requires both). Dictation runs MediaRecorder →
 *   `POST /api/voice/transcribe`, same pattern as the CRM drawer.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { Mic, Paperclip, Play, Plus, Square, X } from "lucide-react";
import { Button, Input, ProviderModelPicker, Tabs } from "@/components/ui";
import { Avatar, Fold, Pane } from "@/components/ui/Flat";
import { FIELD_CLASS, TaskField, TaskSelect, TaskSwitch } from "@/views/operations/NewTaskParts";
import {
  BUDGET_PRESETS,
  REASONING_LEVELS,
  ROUNDS_MAX,
  ROUNDS_MIN,
  type BoardroomRequestPayload,
  type BoardroomSlotItem,
  type BudgetStage,
  type FrameworkOption,
  type ParsedAttachment,
  type ParticipantOption,
} from "./contracts";
import { costLabel } from "./decisions";
import { useDebateCost } from "./useDebateCost";

export interface SetupFormProps {
  t: (key: string, fallback?: string, params?: Record<string, string | number>) => string;
  frameworks: ReadonlyArray<FrameworkOption>;
  participants: ReadonlyArray<ParticipantOption>;
  attachment: ParsedAttachment | null;
  isParsing: boolean;
  attachmentError: string | null;
  isRunning: boolean;
  onParseFile: (file: File) => void;
  onClearAttachment: () => void;
  /** Aufgabe von außen, etwa „Neu beraten“. */
  preset?: string;
  onStart: (payload: BoardroomRequestPayload) => void;
}

const SEATS_KEY = "archon:boardroom-seats";
const DEFAULT_CHAIR = "executive_decision_architect";

export function SetupForm({
  t,
  frameworks,
  participants,
  attachment,
  isParsing,
  attachmentError,
  isRunning,
  onParseFile,
  onClearAttachment,
  preset,
  onStart,
}: SetupFormProps) {
  const [task, setTask] = useState(preset ?? "");
  const [frameworkKey, setFrameworkKey] = useState("");
  const [rounds, setRounds] = useState(2);
  const [reasoning, setReasoning] = useState("profile");
  const [budget, setBudget] = useState<BudgetStage>("balanced");
  const [useMoa, setUseMoa] = useState(false);
  const [moaRefs, setMoaRefs] = useState<Array<{ model: string; provider: string }>>([
    { model: "", provider: "" },
  ]);
  const [moaAggModel, setMoaAggModel] = useState("");
  const [moaAggProvider, setMoaAggProvider] = useState("");
  const [savedSeats, setSavedSeats] = useState<string[] | null>(() => {
    try {
      const list: unknown = JSON.parse(localStorage.getItem(SEATS_KEY) || "null");
      return Array.isArray(list) ? list.filter((id): id is string => typeof id === "string") : null;
    } catch {
      return null;
    }
  });
  const [openSeat, setOpenSeat] = useState("");
  const [adding, setAdding] = useState(false);
  const [slotOverrides, setSlotOverrides] = useState<Record<string, { model: string; provider: string }>>({});
  const [customSlots, setCustomSlots] = useState<Array<{ role: string; profileId: string }>>([]);
  const [customRole, setCustomRole] = useState("");
  const [customProfileId, setCustomProfileId] = useState("");
  const [chairmanId, setChairmanId] = useState(() => {
    try {
      return localStorage.getItem("archon:boardroom-chairman") || "";
    } catch {
      return "";
    }
  });
  const [touched, setTouched] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    try {
      if (chairmanId) localStorage.setItem("archon:boardroom-chairman", chairmanId);
      else localStorage.removeItem("archon:boardroom-chairman");
    } catch {
      /* optional */
    }
  }, [chairmanId]);

  useEffect(
    () => () => {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((tr) => tr.stop());
    },
    [],
  );

  const toggleDictation = async () => {
    if (recording) {
      recorderRef.current?.stop();
      return;
    }
    setDictationError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setDictationError(
        t("view.boardroom.dictation_unavailable", "Audio-Diktat nicht verfügbar: Dieser Browser unterstützt keine Audioaufnahme."),
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        setRecording(false);
        stream.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
        recorderRef.current = null;
        const chunks = chunksRef.current;
        chunksRef.current = [];
        if (!chunks.length) {
          setDictationError(t("view.boardroom.dictation_no_data", "Keine Audiodaten aufgenommen."));
          return;
        }
        try {
          const blob = new Blob(chunks, { type: chunks[0]?.type || "audio/webm" });
          const form = new FormData();
          form.append("file", blob, "diktat.webm");
          form.append("language", "de");
          const res = await fetch("/api/voice/transcribe", { method: "POST", body: form });
          if (!res.ok) throw new Error(`Transkription fehlgeschlagen: HTTP ${res.status}`);
          const data = (await res.json()) as { text?: string; transcript?: string };
          const text = (data.text || data.transcript || "").trim();
          if (!text) throw new Error(t("view.boardroom.dictation_empty", "Transkription war leer."));
          setTask((prev) => (prev.trim() ? `${prev.trimEnd()} ${text}` : text));
        } catch (err) {
          setDictationError(err instanceof Error ? err.message : String(err));
        }
      };
      recorder.start();
      setRecording(true);
    } catch (err) {
      setDictationError(err instanceof Error ? err.message : String(err));
    }
  };

  const selectedFramework = useMemo(
    () => frameworks.find((option) => option.key === frameworkKey) ?? null,
    [frameworks, frameworkKey],
  );

  const grouped = useMemo(() => {
    const byCategory = new Map<string, FrameworkOption[]>();
    for (const option of frameworks) {
      const bucket = byCategory.get(option.category);
      if (bucket) bucket.push(option);
      else byCategory.set(option.category, [option]);
    }
    return Array.from(byCategory.entries());
  }, [frameworks]);

  const applyBudget = (stage: BudgetStage) => {
    setBudget(stage);
    const preset = BUDGET_PRESETS.find((entry) => entry.id === stage);
    if (!preset) return;
    setReasoning(preset.reasoning);
    setRounds(preset.rounds);
  };

  const chair = participants.find((p) => p.id === (chairmanId || DEFAULT_CHAIR));
  const slotIds = (savedSeats ?? participants.filter((p) => p.id !== chair?.id).slice(0, 3).map((p) => p.id)).filter((id) => participants.some((p) => p.id === id));
  const setSlotIds = (next: string[]) => {
    setSavedSeats(next);
    try {
      localStorage.setItem(SEATS_KEY, JSON.stringify(next));
    } catch {
      /* optional */
    }
  };
  const seatModel = (id: string) => slotOverrides[id]?.model.trim() || participants.find((p) => p.id === id)?.model || "";
  const cost = useDebateCost(
    [...slotIds.map((id) => ({ model: seatModel(id) })), ...customSlots.map((c) => ({ model: seatModel(c.profileId) }))],
    { model: chair?.model ?? "" },
    rounds,
  );

  const trimmed = task.trim();
  const tooShort = trimmed.length < 10;

  const setOverride = (id: string, patch: Partial<{ model: string; provider: string }>) => {
    setSlotOverrides((prev) => ({
      ...prev,
      [id]: { model: prev[id]?.model ?? "", provider: prev[id]?.provider ?? "", ...patch },
    }));
  };

  const addCustomSlot = () => {
    const role = customRole.trim();
    const profileId = customProfileId || participants[0]?.id || "";
    if (!role || !profileId || customSlots.length >= 12) return;
    setCustomSlots((prev) => [...prev, { role, profileId }]);
    setCustomRole("");
  };

  const submit = () => {
    setTouched(true);
    if (tooShort || isRunning) return;

    const slots: BoardroomSlotItem[] = slotIds.flatMap((id) => {
      const person = participants.find((entry) => entry.id === id);
      if (!person) return [];
      const override = slotOverrides[id];
      return [
        {
          role_name: person.role,
          profile_id: person.id,
          ...(override?.model.trim() ? { model_id: override.model.trim() } : {}),
          ...(override?.provider.trim() ? { provider: override.provider.trim() } : {}),
        },
      ];
    });
    for (const custom of customSlots) {
      slots.push({ role_name: custom.role, profile_id: custom.profileId });
    }

    const refModels = moaRefs
      .filter((row) => row.model.trim())
      .map((row) => ({
        model: row.model.trim(),
        ...(row.provider.trim() ? { provider: row.provider.trim() } : {}),
        name: row.model.trim(),
      }));

    const payload: BoardroomRequestPayload = {
      task: trimmed,
      rounds: Math.min(ROUNDS_MAX, Math.max(ROUNDS_MIN, rounds)),
      reasoning_level: reasoning,
      framework: selectedFramework?.name,
      ...(chairmanId ? { chairman_id: chairmanId } : {}),
      use_moa: useMoa,
      ...(useMoa && refModels.length > 0 ? { moa_reference_models: refModels } : {}),
      ...(useMoa && moaAggModel.trim()
        ? {
            moa_aggregator: {
              model: moaAggModel.trim(),
              ...(moaAggProvider.trim() ? { provider: moaAggProvider.trim() } : {}),
            },
          }
        : {}),
      ...(slots.length > 0 ? { slots } : {}),
    };
    onStart(payload);
  };

  const seatRow = (key: string, name: string, role: string, avatar: string | undefined, onRemove?: () => void, onClick?: () => void) => (
    <div key={key} className="flex items-center gap-3 rounded-[10px] border border-[var(--ds-border)] px-3 py-2">
      <button type="button" onClick={onClick} disabled={!onClick} title={onClick ? "Modell für diesen Platz wählen" : undefined} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left disabled:cursor-default">
        <Avatar src={avatar} name={name} size={28} />
        <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{name}</span>
        <span className="truncate text-xs text-[var(--ds-text-muted)]">{role}</span>
      </button>
      {onRemove ? (
        <button type="button" onClick={onRemove} disabled={isRunning} aria-label={`${name} entfernen`} className="cursor-pointer text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
          <X className="h-4 w-4" />
        </button>
      ) : null}
    </div>
  );

  const free = participants.filter((p) => p.id !== chair?.id && !slotIds.includes(p.id));

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <TaskField label="Worum geht es?" htmlFor="boardroom-task">
          <textarea
            id="boardroom-task"
            rows={4}
            value={task}
            disabled={isRunning}
            onChange={(event) => setTask(event.target.value)}
            placeholder="Welche Frage soll der Tisch entscheiden?"
            className={FIELD_CLASS}
          />
        </TaskField>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] px-3 py-1.5 text-[13px] font-semibold">
            <Paperclip className="h-4 w-4" /> {isParsing ? "Wird gelesen …" : "Datei"}
            <input
              type="file"
              className="hidden"
              disabled={isParsing || isRunning}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) onParseFile(file);
                event.target.value = "";
              }}
            />
          </label>
          <Button variant={recording ? "danger" : "secondary"} disabled={isRunning} onClick={() => void toggleDictation()}>
            {recording ? <Square className="h-4 w-4" /> : <Mic className="h-4 w-4" />} {recording ? "Aufnahme stoppen" : "Diktieren"}
          </Button>
          {attachment ? (
            <span className="inline-flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
              {attachment.filename} ({attachment.text.length.toLocaleString("de-DE")} Zeichen{attachment.is_truncated ? ", gekürzt" : ""})
              <button type="button" onClick={onClearAttachment} aria-label="Anhang entfernen" className="cursor-pointer">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ) : null}
        </div>
        {attachmentError || dictationError || (touched && tooShort) ? (
          <p role="alert" className="text-xs text-red-600">
            {attachmentError || dictationError || "Bitte formuliere die Frage mit mindestens 10 Zeichen."}
          </p>
        ) : null}

        <div className="space-y-2">
          <p className="text-[13px] font-semibold">Wer sitzt am Tisch?</p>
          {participants.length === 0 ? <p className="text-xs text-[var(--ds-text-muted)]">Keine Profile verfügbar. Archon besetzt den Tisch selbst.</p> : null}
          {chair ? seatRow("chair", chair.name, "leitet", chair.avatar) : null}
          {slotIds.map((id) => {
            const person = participants.find((p) => p.id === id)!;
            const override = slotOverrides[id] ?? { model: "", provider: "" };
            return (
              <div key={id} className="space-y-1">
                {seatRow(id, person.name, person.role, person.avatar, () => setSlotIds(slotIds.filter((x) => x !== id)), () => setOpenSeat(openSeat === id ? "" : id))}
                {openSeat === id ? (
                  <ProviderModelPicker compact provider={override.provider || "omniroute"} model={override.model} disabled={isRunning} onChange={({ provider, model }) => setOverride(id, { provider, model })} />
                ) : null}
              </div>
            );
          })}
          {customSlots.map((custom, index) => {
            const person = participants.find((p) => p.id === custom.profileId);
            return seatRow(`${custom.role}-${index}`, person?.name ?? custom.profileId, custom.role, person?.avatar, () => setCustomSlots((prev) => prev.filter((_, i) => i !== index)));
          })}
          {slotIds.length + customSlots.length === 0 && participants.length > 0 ? <p className="text-xs text-[var(--ds-text-muted)]">Ohne Plätze wählt Archon drei Teilnehmer selbst.</p> : null}
          <button type="button" onClick={() => setAdding((v) => !v)} disabled={isRunning} className="inline-flex cursor-pointer items-center gap-1 text-[13px] text-[var(--ds-text-muted)] hover:underline">
            <Plus className="h-4 w-4" /> Platz hinzufügen
          </button>
          {adding ? (
            <div className="space-y-2 rounded-[10px] bg-[var(--ds-bg-subtle)] p-3">
              <TaskSelect
                id="boardroom-add-seat"
                label="Aus dem Kader"
                value=""
                options={[{ id: "", label: "Person wählen" }, ...free.map((p) => ({ id: p.id, label: `${p.name} · ${p.role}` }))]}
                onChange={(id) => id && setSlotIds([...slotIds, id])}
              />
              <TaskSelect
                id="boardroom-custom-profile"
                label="Oder freie Rolle mit dem Profil von"
                value={customProfileId}
                options={[{ id: "", label: participants[0]?.name ?? "–" }, ...participants.map((p) => ({ id: p.id, label: p.name }))]}
                onChange={setCustomProfileId}
              />
              <div className="flex gap-2">
                <Input value={customRole} onChange={(event) => setCustomRole(event.target.value)} placeholder="Rolle, z. B. Datenschutz" aria-label="Freie Rolle" className="min-w-0 flex-1" />
                <Button variant="secondary" disabled={!customRole.trim() || customSlots.length >= 12} onClick={addCustomSlot}>
                  Hinzufügen
                </Button>
              </div>
            </div>
          ) : null}
        </div>

        <TaskSelect
          id="boardroom-framework"
          label="Methode"
          value={frameworkKey}
          options={[{ id: "", label: "Automatisch wählen" }, ...grouped.flatMap(([category, options]) => options.map((o) => ({ id: o.key, label: `${category}: ${o.name}` })))]}
          onChange={setFrameworkKey}
        />

        <div className="space-y-1.5">
          <p className="text-[13px] font-semibold">Wie gründlich?</p>
          <Tabs variant="segmented" aria-label="Wie gründlich?" items={BUDGET_PRESETS.map((p) => ({ id: p.id, label: t(p.labelKey, p.fallback) }))} value={budget} onChange={applyBudget} />
        </div>

        <Fold label="Weitere Einstellungen" hint={`${rounds} ${rounds === 1 ? "Runde" : "Runden"}`}>
          <div className="space-y-3 pt-2">
            <TaskSelect
              id="boardroom-rounds"
              label="Runden"
              value={String(rounds)}
              options={Array.from({ length: ROUNDS_MAX - ROUNDS_MIN + 1 }, (_, i) => ({ id: String(ROUNDS_MIN + i), label: String(ROUNDS_MIN + i) }))}
              onChange={(v) => setRounds(Number(v))}
            />
            <TaskSelect id="boardroom-reasoning" label="Nachdenktiefe" value={reasoning} options={REASONING_LEVELS.map((l) => ({ id: l.value, label: t(l.labelKey, l.fallback) }))} onChange={setReasoning} />
            {participants.length > 0 ? (
              <TaskSelect
                id="boardroom-chairman"
                label="Vorsitz"
                value={chairmanId}
                options={[{ id: "", label: "Standard" }, ...participants.map((p) => ({ id: p.id, label: `${p.name} · ${p.role}` }))]}
                onChange={setChairmanId}
              />
            ) : null}
            <TaskSwitch checked={useMoa} onChange={setUseMoa} label="Mehrere Modelle mischen" description="Mixture of Agents: Referenzmodelle beraten vor" />
            {useMoa ? (
              <div className="space-y-2">
                <p className="text-xs text-[var(--ds-text-muted)]">Referenzmodelle, leer bedeutet Standard</p>
                {moaRefs.map((row, index) => (
                  <div key={index} className="flex items-end gap-1.5">
                    <ProviderModelPicker compact provider={row.provider || "omniroute"} model={row.model} disabled={isRunning} onChange={({ provider, model }) => setMoaRefs((prev) => prev.map((r, i) => (i === index ? { provider, model } : r)))} className="min-w-0 flex-1" />
                    <Button size="icon" variant="ghost" disabled={moaRefs.length <= 1} onClick={() => setMoaRefs((prev) => prev.filter((_, i) => i !== index))} aria-label="Referenzmodell entfernen">
                      <X className="h-4 w-4 shrink-0" />
                    </Button>
                  </div>
                ))}
                <Button variant="ghost" onClick={() => setMoaRefs((prev) => [...prev, { model: "", provider: "" }])}>
                  <Plus className="h-4 w-4" /> Referenzmodell
                </Button>
                <p className="text-xs text-[var(--ds-text-muted)]">Zusammenführendes Modell (optional)</p>
                <ProviderModelPicker
                  compact
                  provider={moaAggProvider || "omniroute"}
                  model={moaAggModel}
                  disabled={isRunning}
                  providerId="boardroom-moa-agg-provider"
                  modelId="boardroom-moa-agg-model"
                  onChange={({ provider, model }) => {
                    setMoaAggProvider(provider);
                    setMoaAggModel(model);
                  }}
                />
              </div>
            ) : null}
            {selectedFramework ? <p className="whitespace-pre-wrap rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-xs">{selectedFramework.prompt}</p> : null}
          </div>
        </Fold>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-3 border-t border-[var(--ds-border)] px-4 py-3">
        <p className="text-[13px] text-[var(--ds-text-muted)]" title="Schätzung aus den Listenpreisen der gewählten Modelle">
          {costLabel(cost)}
        </p>
        <span className="ml-auto">
          <Button variant="primary" onClick={submit} disabled={isRunning || tooShort}>
            <Play className="h-4 w-4" /> Debatte starten
          </Button>
        </span>
      </div>
    </Pane>
  );
}
