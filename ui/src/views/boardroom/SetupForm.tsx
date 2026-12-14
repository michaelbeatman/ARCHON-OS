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
import { Mic, Paperclip, Play, Plus, RotateCcw, Square, Trash2, Users, X } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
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
import { FieldLabel, PanelHeading } from "./BoardroomKit";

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
  onStart: (payload: BoardroomRequestPayload) => void;
  onStop: () => void;
}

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
  onStart,
  onStop,
}: SetupFormProps) {
  const [task, setTask] = useState("");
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
  const [slotIds, setSlotIds] = useState<string[]>([]);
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

  const toggleSlot = (id: string) => {
    setSlotIds((prev) => (prev.includes(id) ? prev.filter((entry) => entry !== id) : [...prev, id]));
  };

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

  return (
    <div className="flex min-h-0 flex-col gap-3 rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3">
      <PanelHeading
        title={t("ui.boardroom.method_title", "METHODIK & FRAMEWORK")}
        badge={
          selectedFramework ? (
            <Badge tone="accent">{selectedFramework.name}</Badge>
          ) : (
            <Badge tone="neutral">{t("ui.boardroom.frameworks", "Decision Frameworks")}</Badge>
          )
        }
      />

      {/* Framework */}
      <div>
        <FieldLabel htmlFor="boardroom-framework">
          {t("ui.boardroom.framework_label", "Framework auswählen")}
        </FieldLabel>
        <Select
          id="boardroom-framework"
          className="w-full"
          value={frameworkKey}
          onChange={(event) => setFrameworkKey(event.target.value)}
          disabled={isRunning}
        >
          <option value="">{t("view.boardroom.framework_default", "Backend-Standard verwenden")}</option>
          {grouped.map(([category, options]) => (
            <optgroup key={category} label={category}>
              {options.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.name}
                </option>
              ))}
            </optgroup>
          ))}
        </Select>
      </div>

      {selectedFramework && (
        <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2">
          <FieldLabel>{t("ui.boardroom.framework_spec", "Framework-Spezifikation & Leitlinien")}</FieldLabel>
          <textarea
            readOnly
            rows={4}
            value={selectedFramework.prompt}
            className="w-full resize-y bg-transparent font-mono text-[10.5px] leading-relaxed text-[var(--text-secondary)] focus:outline-none select-text"
            aria-label={t("ui.boardroom.framework_placeholder", "Methodik-Beschreibung & Leitlinien...")}
          />
        </div>
      )}

      {/* Budget stage */}
      <div>
        <FieldLabel>{t("view.boardroom.budget_label", "Budget-Stufe")}</FieldLabel>
        <div className="grid grid-cols-2 gap-1.5" role="group" aria-label={t("view.boardroom.budget_label", "Budget-Stufe")}>
          {BUDGET_PRESETS.map((preset) => {
            const active = preset.id === budget;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyBudget(preset.id)}
                disabled={isRunning}
                aria-pressed={active}
                className={cn(
                  "rounded-[var(--radius-md)] border px-2 py-1.5 text-left transition cursor-pointer disabled:opacity-50",
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:border-[var(--border-strong)]",
                )}
              >
                <span
                  className={cn(
                    "block text-[11px] font-semibold",
                    active ? "text-[var(--accent-primary)]" : "text-[var(--text-primary)]",
                  )}
                >
                  {t(preset.labelKey, preset.fallback)}
                </span>
                <span className="block text-[10px] leading-snug text-[var(--text-muted)]">
                  {t(preset.hintKey, preset.hintFallback)}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">
          {t(
            "view.boardroom.budget_gap_note",
            "Hinweis: Die Stufe setzt nur Runden und Reasoning — der Boardroom kennt kein eigenes Budget-Feld, die Modell-Tier prüft der Server.",
          )}
        </p>
      </div>

      {/* Rounds + reasoning + MoA */}
      <div className="grid grid-cols-2 gap-2">
        <div>
          <FieldLabel htmlFor="boardroom-rounds">{t("ui.boardroom.rounds", "Runden")}</FieldLabel>
          <Input
            id="boardroom-rounds"
            type="number"
            min={ROUNDS_MIN}
            max={ROUNDS_MAX}
            value={rounds}
            disabled={isRunning}
            onChange={(event) => setRounds(Number(event.target.value) || ROUNDS_MIN)}
            className="w-full"
          />
        </div>
        <div>
          <FieldLabel htmlFor="boardroom-reasoning">{t("ui.boardroom.reasoning", "Reasoning")}</FieldLabel>
          <Select
            id="boardroom-reasoning"
            className="w-full"
            value={reasoning}
            disabled={isRunning}
            onChange={(event) => setReasoning(event.target.value)}
            title={t("ui.boardroom.reasoning_title", "Reasoning-Tiefe für Boardroom-Teilnehmer")}
          >
            {REASONING_LEVELS.map((level) => (
              <option key={level.value} value={level.value}>
                {t(level.labelKey, level.fallback)}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <label className="flex items-center gap-2 text-[11px] text-[var(--text-secondary)] cursor-pointer select-none">
        <input
          type="checkbox"
          checked={useMoa}
          disabled={isRunning}
          onChange={(event) => setUseMoa(event.target.checked)}
          className="w-3.5 h-3.5 rounded accent-[var(--accent-primary)] cursor-pointer"
        />
        <span>{t("ui.boardroom.moa", "MoA")}</span>
        <span className="text-[10px] text-[var(--text-muted)]">
          {t("ui.boardroom.strategy", "Multi-Subagent Strategy")}
        </span>
      </label>

      {useMoa && (
        <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2">
          <FieldLabel>{t("view.boardroom.moa_refs", "MoA Referenzmodelle (optional — leer = Backend-Standard)")}</FieldLabel>
          {moaRefs.map((row, index) => (
            <div key={index} className="flex items-center gap-1.5">
              <Input
                value={row.model}
                disabled={isRunning}
                onChange={(event) =>
                  setMoaRefs((prev) => prev.map((r, i) => (i === index ? { ...r, model: event.target.value } : r)))
                }
                placeholder="Modell-ID (z. B. deepseek/deepseek-chat)"
                aria-label={`MoA Referenzmodell ${index + 1}`}
                className="min-w-0 flex-1"
              />
              <Input
                value={row.provider}
                disabled={isRunning}
                onChange={(event) =>
                  setMoaRefs((prev) => prev.map((r, i) => (i === index ? { ...r, provider: event.target.value } : r)))
                }
                placeholder="Provider"
                aria-label={`MoA Referenz-Provider ${index + 1}`}
                className="w-28 shrink-0"
              />
              <Button
                size="icon"
                variant="ghost"
                disabled={isRunning || moaRefs.length <= 1}
                onClick={() => setMoaRefs((prev) => prev.filter((_, i) => i !== index))}
                aria-label="Referenzmodell entfernen"
              >
                <X className="w-3 h-3" />
              </Button>
            </div>
          ))}
          <Button
            size="xs"
            variant="ghost"
            disabled={isRunning}
            onClick={() => setMoaRefs((prev) => [...prev, { model: "", provider: "" }])}
          >
            <Plus className="w-3 h-3" />
            <span>{t("view.boardroom.moa_add_ref", "Referenzmodell hinzufügen")}</span>
          </Button>
          <div className="grid grid-cols-2 gap-1.5">
            <div>
              <FieldLabel htmlFor="boardroom-moa-agg-model">
                {t("view.boardroom.moa_aggregator", "MoA Aggregator-Modell (optional)")}
              </FieldLabel>
              <Input
                id="boardroom-moa-agg-model"
                value={moaAggModel}
                disabled={isRunning}
                onChange={(event) => setMoaAggModel(event.target.value)}
                placeholder="Modell-ID"
                className="w-full"
              />
            </div>
            <div>
              <FieldLabel htmlFor="boardroom-moa-agg-provider">Aggregator-Provider</FieldLabel>
              <Input
                id="boardroom-moa-agg-provider"
                value={moaAggProvider}
                disabled={isRunning}
                onChange={(event) => setMoaAggProvider(event.target.value)}
                placeholder="Provider"
                className="w-full"
              />
            </div>
          </div>
        </div>
      )}

      {/* Chairman */}
      {participants.length > 0 && (
        <div>
          <FieldLabel htmlFor="boardroom-chairman">{t("view.boardroom.chairman", "Vorsitzender (Chairman)")}</FieldLabel>
          <Select
            id="boardroom-chairman"
            className="w-full"
            value={chairmanId}
            disabled={isRunning}
            onChange={(event) => setChairmanId(event.target.value)}
          >
            <option value="">{t("view.boardroom.chairman_default", "Backend-Standard (executive_decision_architect)")}</option>
            {participants.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name} — {person.role}
              </option>
            ))}
          </Select>
          <p className="mt-1 text-[10px] leading-snug text-[var(--text-muted)]">
            {t(
              "view.boardroom.chairman_hint",
              "Modell/Provider-Override läuft über die Slot-Felder der Teilnehmer (aktive Slots unten).",
            )}
          </p>
        </div>
      )}

      {/* Participants */}
      <div>
        <FieldLabel>
          <span className="inline-flex items-center gap-1">
            <Users className="w-3 h-3" />
            {t("ui.boardroom.slots_title", "BOARDROOM & SLOTS")}
            {slotIds.length > 0 && <Badge tone="info">{slotIds.length}</Badge>}
          </span>
        </FieldLabel>
        {participants.length === 0 ? (
          <p className="text-[10.5px] text-[var(--text-muted)]">
            {t("view.boardroom.no_participants", "Keine Profile verfügbar — der Server wählt die Besetzung selbst.")}
          </p>
        ) : (
          <div className="max-h-40 overflow-y-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
            {participants.map((person) => {
              const active = slotIds.includes(person.id);
              const override = slotOverrides[person.id] ?? { model: "", provider: "" };
              return (
                <div key={person.id}>
                  <label
                    className={cn(
                      "flex items-center gap-2 px-2 py-1.5 text-[11px] cursor-pointer transition",
                      active ? "bg-[var(--accent-soft)]" : "hover:bg-[var(--surface-muted)]",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={active}
                      disabled={isRunning}
                      onChange={() => toggleSlot(person.id)}
                      className="w-3.5 h-3.5 rounded accent-[var(--accent-primary)] cursor-pointer shrink-0"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-[var(--text-primary)]">{person.name}</span>
                      <span className="block truncate text-[10px] text-[var(--text-muted)]">{person.role}</span>
                    </span>
                  </label>
                  {active && (
                    <div className="flex items-center gap-1.5 px-2 pb-2 pl-7">
                      <Input
                        value={override.model}
                        disabled={isRunning}
                        onChange={(event) => setOverride(person.id, { model: event.target.value })}
                        placeholder="Modell-ID (optional)"
                        aria-label={`Modell-Override für ${person.name}`}
                        className="min-w-0 flex-1"
                      />
                      <Input
                        value={override.provider}
                        disabled={isRunning}
                        onChange={(event) => setOverride(person.id, { provider: event.target.value })}
                        placeholder="Provider (optional)"
                        aria-label={`Provider-Override für ${person.name}`}
                        className="w-28 shrink-0"
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {/* Custom slot: freie Rolle + echtes Profil (Backend verlangt beides) */}
        <div className="mt-2 space-y-1.5">
          <FieldLabel>{t("view.boardroom.custom_slot", "Eigener Slot (freie Rolle + Profil)")}</FieldLabel>
          <div className="flex items-center gap-1.5">
            <Input
              value={customRole}
              disabled={isRunning}
              onChange={(event) => setCustomRole(event.target.value)}
              placeholder={t("view.boardroom.custom_role_ph", "Rollenname (z. B. Datenschutz-Experte)")}
              aria-label={t("view.boardroom.custom_slot", "Eigener Slot")}
              className="min-w-0 flex-1"
            />
            <Select
              value={customProfileId}
              disabled={isRunning || participants.length === 0}
              onChange={(event) => setCustomProfileId(event.target.value)}
              aria-label="Profil für eigenen Slot"
              className="w-36 shrink-0"
            >
              <option value="">{participants[0]?.name ?? "—"}</option>
              {participants.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </Select>
            <Button
              size="sm"
              variant="secondary"
              disabled={isRunning || !customRole.trim() || customSlots.length >= 12}
              onClick={addCustomSlot}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t("view.boardroom.add_slot", "Slot")}</span>
            </Button>
          </div>
          {customSlots.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {customSlots.map((custom, index) => {
                const person = participants.find((entry) => entry.id === custom.profileId);
                return (
                  <span
                    key={`${custom.role}-${index}`}
                    className="inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10px] text-[var(--text-secondary)]"
                  >
                    {custom.role} · {person?.name ?? custom.profileId}
                    <button
                      type="button"
                      disabled={isRunning}
                      onClick={() => setCustomSlots((prev) => prev.filter((_, i) => i !== index))}
                      aria-label={`Eigenen Slot ${custom.role} entfernen`}
                      className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--status-danger)]"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
        </div>
        {slotIds.length > 0 && (
          <Button
            size="xs"
            variant="ghost"
            className="mt-1"
            onClick={() => setSlotIds([])}
            disabled={isRunning}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{t("view.boardroom.clear_slots", "Auswahl zurücksetzen")}</span>
          </Button>
        )}
      </div>

      {/* Attachment */}
      <div>
        <FieldLabel>{t("ui.boardroom.attach_title", "Datei anhängen (Code, TXT, Docs)")}</FieldLabel>
        {attachment ? (
          <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
            <Paperclip className="w-3 h-3 text-[var(--text-muted)] shrink-0" />
            <div className="min-w-0 flex-1">
              <div className="truncate text-[11px] font-medium text-[var(--text-primary)]">
                {attachment.filename}
              </div>
              <div className="text-[10px] text-[var(--text-muted)]">
                {attachment.text.length.toLocaleString("de-DE")} Zeichen
                {attachment.is_truncated ? " · serverseitig gekürzt" : ""}
              </div>
            </div>
            <Button size="icon" variant="ghost" onClick={onClearAttachment} aria-label="Anhang entfernen">
              <Trash2 className="w-3 h-3" />
            </Button>
          </div>
        ) : (
          <label
            className={cn(
              "flex items-center justify-center gap-1.5 rounded-[var(--radius-md)] border border-dashed px-2 py-2 text-[11px] cursor-pointer transition",
              "border-[var(--border-default)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              isParsing && "opacity-60 pointer-events-none",
            )}
          >
            <Paperclip className="w-3 h-3" />
            <span>
              {isParsing
                ? t("view.boardroom.parsing", "Anhang wird gelesen…")
                : t("view.boardroom.attach_cta", "Datei wählen (max. 25 MB)")}
            </span>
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
        )}
        {attachmentError && (
          <p className="mt-1 text-[10.5px] text-[var(--status-danger)]">{attachmentError}</p>
        )}
      </div>

      {/* Briefing */}
      <div className="min-h-0">
        <div className="flex items-center justify-between gap-2">
          <FieldLabel htmlFor="boardroom-task">{t("ui.boardroom.task_title", "DEBATTEN-AUFGABENSTELLUNG")}</FieldLabel>
          <Button
            size="xs"
            variant={recording ? "danger" : "secondary"}
            disabled={isRunning}
            onClick={() => void toggleDictation()}
            title={
              recording
                ? t("view.boardroom.dictation_stop", "Aufnahme stoppen & transkribieren")
                : t("ui.boardroom.dictate_title", "Aufgabe diktieren (Mikrofon)")
            }
          >
            {recording ? <Square className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
            <span>{recording ? t("view.boardroom.dictation_running", "Aufnahme läuft …") : t("view.boardroom.dictate", "Diktieren")}</span>
          </Button>
        </div>
        <textarea
          id="boardroom-task"
          rows={5}
          value={task}
          disabled={isRunning}
          onChange={(event) => setTask(event.target.value)}
          placeholder={t(
            "ui.boardroom.task_placeholder",
            "Gib hier deine strategische Fragestellung oder Aufgabe für das AI Mastermind Boardroom ein...",
          )}
          className="w-full resize-y rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 py-2 text-[11.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
        />
        {dictationError && (
          <p className="mt-1 text-[10.5px] text-[var(--status-danger)]" role="alert">
            {dictationError}
          </p>
        )}
        {touched && tooShort && (
          <p className="mt-1 text-[10.5px] text-[var(--status-danger)]">
            {t("view.boardroom.task_too_short", "Bitte formuliere die Fragestellung (mindestens 10 Zeichen).")}
          </p>
        )}
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2">
        <Button variant="primary" size="sm" onClick={submit} disabled={isRunning || tooShort}>
          <Play className="w-3.5 h-3.5" />
          <span>{t("ui.boardroom.start", "Starten")}</span>
        </Button>
        <Button variant="secondary" size="sm" onClick={onStop} disabled={!isRunning}>
          <Square className="w-3.5 h-3.5" />
          <span>{t("ui.boardroom.stop", "Stopp")}</span>
        </Button>
      </div>
    </div>
  );
}
