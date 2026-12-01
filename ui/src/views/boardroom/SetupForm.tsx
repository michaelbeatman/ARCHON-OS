/* Debatten-Setup: Briefing, Framework, Budget-Preset, Teilnehmer, Anhang.
 *
 * The form owns no transport — it emits a `BoardroomRequestPayload` via
 * `onStart`. Two contract notes are surfaced in the UI itself rather than
 * hidden:
 *
 * - The "Budget-Stufe" is a preset over `rounds` + `reasoning_level`, because
 *   `BoardroomRequest` has no budget field (see `BUDGET_PRESETS`).
 * - `use_moa` is passed through, but the MoA layer configuration
 *   (`moa_reference_models`, `moa_aggregator`) is left at the backend default;
 *   configuring it needs the model catalogue and is out of scope here.
 */

import { useMemo, useState } from "react";
import { Paperclip, Play, RotateCcw, Square, Trash2, Users } from "lucide-react";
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
  const [slotIds, setSlotIds] = useState<string[]>([]);
  const [touched, setTouched] = useState(false);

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

  const submit = () => {
    setTouched(true);
    if (tooShort || isRunning) return;

    const slots: BoardroomSlotItem[] = slotIds.flatMap((id) => {
      const person = participants.find((entry) => entry.id === id);
      if (!person) return [];
      return [{ role_name: person.role, profile_id: person.id }];
    });

    const payload: BoardroomRequestPayload = {
      task: trimmed,
      rounds: Math.min(ROUNDS_MAX, Math.max(ROUNDS_MIN, rounds)),
      reasoning_level: reasoning,
      framework: selectedFramework?.name,
      use_moa: useMoa,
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
              return (
                <label
                  key={person.id}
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
              );
            })}
          </div>
        )}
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
        <FieldLabel htmlFor="boardroom-task">{t("ui.boardroom.task_title", "DEBATTEN-AUFGABENSTELLUNG")}</FieldLabel>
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
