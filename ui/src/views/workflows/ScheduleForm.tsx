/** Rechte Seite der Zeitpläne: ein Zeitplan, von „Welcher Ablauf?“ bis „Speichern“. */

import { useState } from "react";
import { Play, Save, ShieldAlert } from "lucide-react";
import { Button, Fold, Hint, Input, Pane, Tabs, TextLink } from "@/components/ui";
import { FIELD_CLASS, TaskField, TaskSelect, TaskSwitch } from "@/views/operations/NewTaskParts";
import type { WorkflowTemplate } from "./contracts";
import type { EventPolicy, ScheduleSavePayload } from "./contracts-schedule";
import { DAY_OPTIONS, cronSentence, nextRuns, simpleSchedule, toCron } from "./cronText";
import type { WfError } from "./errors";
import { draftProblem, EVENT_KINDS, parseObject, sourceName, toPayload, type ScheduleDraft, type StartKind } from "./scheduleText";
import { cleanTitle, startQuestions } from "./templateText";

const KINDS: ReadonlyArray<{ id: StartKind; label: string }> = [
  { id: "cron", label: "Zeitplan" },
  { id: "watchdog", label: "Watchdog" },
  { id: "event", label: "Ereignis" },
  { id: "manual", label: "Von Hand" },
];

const shortDate = (date: Date) => date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" });

function CronFields({ draft, set }: { draft: ScheduleDraft; set: (next: Partial<ScheduleDraft>) => void }) {
  const simple = simpleSchedule(draft.cron);
  const from = draft.from ? new Date(`${draft.from}T00:00:00`) : new Date();
  const runs = nextRuns(draft.cron, 3, from > new Date() ? new Date(from.getTime() - 1000) : new Date());
  const sameDay = runs.length > 1 && shortDate(runs[0]!) === shortDate(runs[1]!);
  const list = runs.map((run) => (sameDay ? run.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : shortDate(run))).join(", ");
  return (
    <div>
      {simple ? (
        <div className="grid grid-cols-2 gap-3">
          <TaskSelect id="wf-plan-day" label="Tag" value={simple.day} options={DAY_OPTIONS} onChange={(day) => set({ cron: toCron(day, simple.time) })} />
          <TaskField label="Uhrzeit" htmlFor="wf-plan-time">
            <input id="wf-plan-time" type="time" value={simple.time} onChange={(e) => e.target.value && set({ cron: toCron(simple.day, e.target.value) })} className={FIELD_CLASS} />
          </TaskField>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span>{cronSentence(draft.cron) || "Kein Zeitplan"}</span>
          <TextLink onClick={() => set({ cron: "0 8 * * 1" })}>Tag und Uhrzeit wählen</TextLink>
        </div>
      )}
      <p className="mt-2 text-[13px] text-[var(--ds-text-muted)]">{list ? `Nächste Läufe: ${list}` : "Zu diesem Zeitplan gibt es keinen nächsten Lauf."}</p>
    </div>
  );
}

function InputFields({ template, draft, set }: { template?: WorkflowTemplate; draft: ScheduleDraft; set: (next: Partial<ScheduleDraft>) => void }) {
  const values = parseObject(draft.inputs);
  if (!template || !values) return null;
  return (
    <>
      {startQuestions(template).map((row) => (
        <TaskField key={row.key} label={row.label} htmlFor={`wf-plan-${row.key}`}>
          <Input
            id={`wf-plan-${row.key}`}
            value={String(values[row.key] ?? "")}
            placeholder={row.default ? String(row.default) : row.placeholder}
            onChange={(e) => set({ inputs: JSON.stringify({ ...values, [row.key]: e.target.value }, null, 2) })}
          />
        </TaskField>
      ))}
    </>
  );
}

export interface ScheduleFormProps {
  initial: ScheduleDraft;
  templates: ReadonlyArray<WorkflowTemplate>;
  policies: ReadonlyArray<EventPolicy>;
  templateTargets: Readonly<Record<string, string>>;
  busy: boolean;
  starting: boolean;
  error: WfError | null;
  onAllow: (source: string, target: string) => void;
  onSave: (payload: ScheduleSavePayload) => void;
  onDelete: () => void;
  onStart: (template: WorkflowTemplate, inputs: Record<string, unknown>) => void;
}

export function ScheduleForm({ initial, templates, policies, templateTargets, busy, starting, error, onAllow, onSave, onDelete, onStart }: ScheduleFormProps) {
  const [draft, setDraft] = useState(initial);
  const set = (next: Partial<ScheduleDraft>) => setDraft((old) => ({ ...old, ...next }));
  const template = templates.find((t) => t.id === draft.templateId);
  const options = [...templates].map((t) => ({ id: t.id, label: cleanTitle(t) })).sort((a, b) => a.label.localeCompare(b.label, "de"));
  if (draft.templateId && !template) options.unshift({ id: draft.templateId, label: draft.title || draft.templateId });
  const problem = draftProblem(draft);

  const byEvent = draft.kind === "watchdog" || draft.kind === "event";
  const source = draft.kind === "watchdog" ? "watchdog" : draft.event === "any_event" ? "n8n" : draft.event;
  const target = templateTargets[draft.templateId] ?? "workflow";
  const rule = policies.find((p) => p.source === source && p.target === target)?.policy;

  return (
    <Pane className="flex min-h-0 flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <h2 className="text-[17px] leading-snug font-semibold">{draft.id ? draft.title || (template ? cleanTitle(template) : draft.templateId) : "Neuer Zeitplan"}</h2>
        {error ? <Hint tone="bad">{error.message}</Hint> : null}
        <TaskSelect
          id="wf-plan-template"
          label="Welcher Ablauf?"
          value={draft.templateId}
          options={draft.templateId ? options : [{ id: "", label: "Ablauf wählen" }, ...options]}
          onChange={(templateId) => set({ templateId })}
        />
        <TaskField label="Wann startet er?">
          <Tabs aria-label="Wann startet er?" items={KINDS} value={draft.kind} onChange={(kind) => set({ kind, enabled: kind !== "manual" })} />
        </TaskField>

        {draft.kind === "event" ? (
          <TaskSelect id="wf-plan-event" label="Welches Ereignis?" value={draft.event} options={EVENT_KINDS} onChange={(event) => set({ event })} />
        ) : null}
        {byEvent ? (
          <TaskField label="Nur bei diesem Stichwort" htmlFor="wf-plan-keyword" hint="Mehrere mit Komma trennen, leer heißt: bei jedem">
            <Input id="wf-plan-keyword" value={draft.keyword} placeholder="z. B. Gemini, Preise" onChange={(e) => set({ keyword: e.target.value })} />
          </TaskField>
        ) : null}
        {draft.kind === "watchdog" ? <TaskSwitch label="Zusätzlich nach Zeitplan" description="Startet auch ohne Fund zur festen Zeit" checked={draft.alsoCron} onChange={(alsoCron) => set({ alsoCron })} /> : null}
        {draft.kind === "cron" || (draft.kind === "watchdog" && draft.alsoCron) ? <CronFields draft={draft} set={set} /> : null}
        {draft.kind === "manual" ? <p className="text-[13px] text-[var(--ds-text-muted)]">Startet nie von selbst. Die Angaben bleiben gespeichert, los geht es mit „Jetzt starten“.</p> : null}

        {byEvent && rule === "deny" ? (
          <Hint tone="warn" icon={<ShieldAlert />}>
            {sourceName(source)} darf diesen Ablauf noch nicht starten.
            <span className="mt-2 block">
              <Button size="sm" variant="secondary" onClick={() => onAllow(source, target)}>
                Erlauben
              </Button>
            </span>
          </Hint>
        ) : byEvent && rule === "require_hitl" ? (
          <Hint icon={<ShieldAlert />}>Vor jedem Start wirst du gefragt.</Hint>
        ) : null}

        {draft.kind !== "manual" ? (
          <div className="grid grid-cols-2 gap-3">
            <TaskField label="Ab" htmlFor="wf-plan-from">
              <input id="wf-plan-from" type="date" value={draft.from} onChange={(e) => set({ from: e.target.value })} className={FIELD_CLASS} />
            </TaskField>
            <TaskField label="Höchstens" htmlFor="wf-plan-max">
              <Input id="wf-plan-max" inputMode="numeric" value={draft.maxRuns} placeholder="unbegrenzt" onChange={(e) => set({ maxRuns: e.target.value })} />
            </TaskField>
          </div>
        ) : null}

        <Fold label="Angaben, Bedingungen, Cron-Ausdruck">
          <div className="space-y-4">
            <InputFields template={template} draft={draft} set={set} />
            <TaskField label="Eigener Name" htmlFor="wf-plan-title">
              <Input id="wf-plan-title" value={draft.title} placeholder={template ? cleanTitle(template) : ""} onChange={(e) => set({ title: e.target.value })} />
            </TaskField>
            <TaskSwitch label="Nur wenn kein Lauf offen ist" description="Überspringt den Start, solange der letzte Lauf noch wartet" checked={draft.onlyWhenIdle} onChange={(onlyWhenIdle) => set({ onlyWhenIdle })} />
            <TaskSwitch label="Bei Fehler anhalten" description="Schaltet den Zeitplan ab, wenn ein Start nicht klappt" checked={draft.stopOnError} onChange={(stopOnError) => set({ stopOnError })} />
            <TaskField label="Endet am" htmlFor="wf-plan-until">
              <input id="wf-plan-until" type="date" value={draft.until} onChange={(e) => set({ until: e.target.value })} className={FIELD_CLASS} />
            </TaskField>
            <TaskField label="Cron-Ausdruck" htmlFor="wf-plan-cron" hint={cronSentence(draft.cron)}>
              <Input id="wf-plan-cron" value={draft.cron} onChange={(e) => set({ cron: e.target.value })} />
            </TaskField>
            <TaskField label="n8n beim Start benachrichtigen" htmlFor="wf-plan-hook">
              <Input id="wf-plan-hook" value={draft.webhook} placeholder="https://" onChange={(e) => set({ webhook: e.target.value })} />
            </TaskField>
            <TaskField label="Alle Angaben als JSON" htmlFor="wf-plan-json">
              <textarea id="wf-plan-json" rows={4} spellCheck={false} value={draft.inputs} onChange={(e) => set({ inputs: e.target.value })} className={`${FIELD_CLASS} h-auto! resize-y py-2.5! font-mono text-[12px]! leading-snug`} />
            </TaskField>
          </div>
        </Fold>
        {problem && draft.templateId ? <Hint tone="bad">{problem}</Hint> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        {draft.id ? (
          <Button variant="ghost" onClick={onDelete}>
            Löschen
          </Button>
        ) : null}
        <span className="ml-auto flex gap-2">
          {template ? (
            <Button variant="secondary" disabled={Boolean(problem) || starting} onClick={() => onStart(template, parseObject(draft.inputs) ?? {})}>
              <Play className="h-4 w-4" />
              {starting ? "Starte …" : "Jetzt starten"}
            </Button>
          ) : null}
          <Button variant="primary" disabled={Boolean(problem) || busy} onClick={() => onSave(toPayload(draft))}>
            <Save className="h-4 w-4" />
            {busy ? "Speichere …" : "Speichern"}
          </Button>
        </span>
      </div>
    </Pane>
  );
}
