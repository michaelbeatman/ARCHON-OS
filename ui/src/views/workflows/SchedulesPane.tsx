/** Zeitpläne: was von selbst startet, darunter die Ereignisse, rechts der gewählte Zeitplan. */

import { useState, type ReactNode } from "react";
import { CalendarClock, Hand, Plus, Radar, Zap } from "lucide-react";
import { Button, ConfirmDialog, EmptyState, Hint, IconTile, ListRow, Pane, Switch } from "@/components/ui";
import type { WorkflowTemplate } from "./contracts";
import type { WorkflowSchedule } from "./contracts-schedule";
import { EventEmitDialog } from "./EventEmitDialog";
import { EventList, RuleTable } from "./EventList";
import { ScheduleForm } from "./ScheduleForm";
import { kindOf, lastProblem, newDraft, scheduleSentence, toDraft, toPayload, type ScheduleDraft } from "./scheduleText";
import { cleanTitle } from "./templateText";
import type { useWorkflowSchedules } from "./useWorkflowSchedules";

const ICONS = { cron: CalendarClock, watchdog: Radar, event: Zap, manual: Hand };

export interface SchedulesPaneProps {
  head: ReactNode;
  state: ReturnType<typeof useWorkflowSchedules>;
  templates: ReadonlyArray<WorkflowTemplate>;
  /** Vorbelegter neuer Zeitplan, zum Beispiel aus „Planen“ bei einer Vorlage. */
  request: ScheduleDraft | null;
  starting: boolean;
  onRequestDone: () => void;
  onStart: (template: WorkflowTemplate, inputs: Record<string, unknown>) => void;
  onOpenRun: (id: string) => void;
}

export function SchedulesPane({ head, state, templates, request, starting, onRequestDone, onStart, onOpenRun }: SchedulesPaneProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const [fresh, setFresh] = useState<ScheduleDraft | null>(null);
  const [emitting, setEmitting] = useState(false);
  const [deleting, setDeleting] = useState<WorkflowSchedule | null>(null);

  const draft = request ?? fresh;
  const selected = draft ? undefined : (state.schedules.find((s) => s.id === picked) ?? state.schedules[0]);
  const titleOf = (s: WorkflowSchedule) => {
    const template = templates.find((t) => t.id === s.template_id);
    return s.title && s.title !== s.template_id ? s.title : template ? cleanTitle(template) : s.template_id;
  };
  const subOf = (s: WorkflowSchedule) => {
    const next = s.enabled && s.next_run_at ? new Date(s.next_run_at) : null;
    const when = next && !Number.isNaN(next.getTime()) ? `nächster Lauf ${next.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit" })}` : "";
    return [scheduleSentence(s), when, s.run_count ? (s.run_count === 1 ? "1 Lauf bisher" : `${s.run_count} Läufe bisher`) : "", lastProblem(s.last_status)].filter(Boolean).join(", ");
  };
  const select = (id: string | null, next: ScheduleDraft | null = null) => {
    onRequestDone();
    setFresh(next);
    setPicked(id);
  };
  const initial = draft ?? (selected ? toDraft(selected) : null);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        {head}
        <span className="ml-auto">
          <Button variant="primary" onClick={() => select(null, newDraft())}>
            <Plus className="h-4 w-4" />
            Neuer Zeitplan
          </Button>
        </span>
      </div>
      {state.error ? <Hint tone="bad">{state.error.message}</Hint> : null}
      {state.actionError && !emitting ? <Hint tone="bad">{state.actionError.message}</Hint> : null}
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(360px,420px)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-5 lg:overflow-y-auto lg:pr-1">
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ds-text-muted)]">Zeitpläne</h3>
            {state.schedules.map((s) => {
              const kind = kindOf(s);
              const Icon = ICONS[kind];
              return (
                <div key={s.id} className="relative">
                  <ListRow title={titleOf(s)} sub={subOf(s)} lead={<IconTile><Icon /></IconTile>} selected={selected?.id === s.id} onClick={() => select(s.id)} className={kind === "manual" ? undefined : "pr-16"} />
                  {kind === "manual" ? null : (
                    <span className="absolute top-1/2 right-3.5 -translate-y-1/2">
                      <Switch
                        checked={s.enabled === true}
                        disabled={state.isSaving}
                        aria-label={`${titleOf(s)} ein- oder ausschalten`}
                        onCheckedChange={(enabled) => void state.saveSchedule({ ...toPayload({ ...toDraft(s), enabled }), start_at: s.start_at ?? "", end_at: s.end_at ?? "", max_runs: s.max_runs ?? null, end_condition: s.end_condition ?? "none" })}
                        className="[&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
                      />
                    </span>
                  )}
                </div>
              );
            })}
            {!state.isLoading && state.schedules.length === 0 ? <p className="py-3 text-[13px] text-[var(--ds-text-muted)]">Noch startet nichts von selbst.</p> : null}
          </section>
          <EventList
            state={state}
            onEmit={() => {
              state.setActionError(null);
              setEmitting(true);
            }}
            onOpenRun={onOpenRun}
          />
          <RuleTable state={state} />
        </div>
        {initial ? (
          <ScheduleForm
            key={initial.id || `neu-${initial.templateId}-${request ? "plan" : "leer"}`}
            initial={initial}
            templates={templates}
            policies={state.policies}
            templateTargets={state.templateTargets}
            busy={state.isSaving}
            starting={starting}
            error={state.saveError}
            onAllow={(source, target) => void state.savePolicy({ source, target, policy: "allow", max_per_min: 20 })}
            onSave={(payload) =>
              void state.saveSchedule(payload).then((saved) => {
                if (saved) select(saved.id);
              })
            }
            onDelete={() => selected && setDeleting(selected)}
            onStart={onStart}
          />
        ) : (
          <Pane className="grid place-items-center p-6">
            <EmptyState icon={<CalendarClock className="h-4 w-4" />} title="Noch kein Zeitplan" description="Lass einen Ablauf jeden Montag laufen, oder sobald der Watchdog etwas findet." />
          </Pane>
        )}
      </div>
      {emitting ? (
        <EventEmitDialog
          sources={state.eventSources}
          busy={state.isEmitting}
          error={state.actionError}
          onClose={() => setEmitting(false)}
          onSubmit={(payload) => void state.emitEvent(payload).then((ok) => ok && setEmitting(false))}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        tone="danger"
        title="Zeitplan löschen?"
        description={state.deleteError?.message ?? (deleting ? `„${titleOf(deleting)}“ startet dann nicht mehr von selbst. Bisherige Läufe bleiben.` : "")}
        confirmLabel="Löschen"
        loading={state.isDeleting}
        onClose={() => setDeleting(null)}
        onConfirm={async () => {
          if (!deleting || !(await state.deleteSchedule(deleting.id))) return;
          setDeleting(null);
          select(null);
        }}
      />
    </div>
  );
}
