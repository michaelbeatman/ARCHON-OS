/* Tab 3 — the schedule table.
 *
 * One row per `workflow_schedules` entry. `next_run_at` is computed server-side
 * only for enabled cron schedules (`parse_cron_next`), so an enabled row without
 * a next run is a real signal — a non-cron trigger or a past end date — and is
 * labelled as such instead of left blank.
 */

import { useState } from "react";
import { CalendarClock, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { ErrorBanner, IdChip, Panel, StatusPill, formatTimestamp } from "./WorkflowsKit";
import type { WorkflowSchedule } from "./contracts-schedule";
import type { WfError } from "./errors";

export interface ScheduleListPanelProps {
  schedules: WorkflowSchedule[];
  activeCount: number;
  isLoading: boolean;
  error: WfError | null;
  lang: string;
  onReload: () => void;
  onCreate: () => void;
  onEdit: (schedule: WorkflowSchedule) => void;
  onDelete: (schedule: WorkflowSchedule) => void;
}

/** Human label for a trigger type; unknown values fall back to the raw string. */
const TRIGGER_LABEL: Record<string, string> = {
  cron: "Cron",
  watchdog: "Watchdog",
  cron_and_watchdog: "Cron + Watchdog",
  inbox: "Posteingang",
  research: "Research Lab",
  boardroom: "Boardroom",
  calendar: "Kalender",
  approval: "Freigaben",
  any_event: "Jedes Event",
};

function nextRunLabel(schedule: WorkflowSchedule, lang: string): string {
  if (schedule.enabled !== true) return "inaktiv";
  if (schedule.next_run_at) return formatTimestamp(schedule.next_run_at, lang);
  const trigger = schedule.trigger_type ?? "cron";
  if (trigger.includes("cron") && !schedule.cron_expr) return "kein Cron-Ausdruck";
  if (!trigger.includes("cron") && trigger !== "any_event") return "ereignisgesteuert";
  return "nicht berechnet (Enddatum erreicht?)";
}

export function ScheduleListPanel({
  schedules,
  activeCount,
  isLoading,
  error,
  lang,
  onReload,
  onCreate,
  onEdit,
  onDelete,
}: ScheduleListPanelProps) {
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? schedules : schedules.slice(0, 25);

  return (
    <Panel
      title="Zeitpläne"
      description="Cron- und Ereignis-Trigger. Gespeichert wird per Upsert — eine vorhandene ID wird überschrieben."
      actions={
        <>
          <Button variant="primary" size="sm" onClick={onCreate}>
            <Plus className="w-3.5 h-3.5" />
            Zeitplan
          </Button>
          <Button variant="ghost" size="sm" onClick={onReload} disabled={isLoading}>
            Neu laden
          </Button>
        </>
      }
    >
      {error && <ErrorBanner error={error} />}

      <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)]">
        <Badge tone="success">{activeCount} aktiv</Badge>
        <Badge tone="neutral">{schedules.length} gesamt</Badge>
      </div>

      {isLoading && schedules.length === 0 && (
        <div className="space-y-2">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-12 w-full" />
        </div>
      )}

      {!isLoading && schedules.length === 0 && !error && (
        <EmptyState
          icon={<CalendarClock className="w-5 h-5" />}
          title="Keine Zeitpläne"
          description="Ohne Zeitplan startet ein Workflow nur manuell oder über ein zugestelltes Event."
          action={
            <Button variant="primary" size="sm" onClick={onCreate}>
              <Plus className="w-3.5 h-3.5" />
              Zeitplan anlegen
            </Button>
          }
        />
      )}

      <ul className="space-y-1.5">
        {visible.map((schedule) => {
          const enabled = schedule.enabled === true;
          const maxRuns = schedule.max_runs ?? null;
          const runCount = schedule.run_count ?? 0;
          return (
            <li
              key={schedule.id}
              className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={enabled ? "enabled" : "disabled"} />
                <span className="text-xs font-medium text-[var(--text-primary)]">
                  {schedule.title || schedule.template_id}
                </span>
                <Badge tone="info">{TRIGGER_LABEL[schedule.trigger_type ?? ""] ?? schedule.trigger_type ?? "cron"}</Badge>
                {schedule.cron_expr && (
                  <code className="rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--text-secondary)]">
                    {schedule.cron_expr}
                  </code>
                )}
                <div className="ml-auto flex items-center gap-1.5">
                  <Button variant="ghost" size="icon" onClick={() => onEdit(schedule)} title="Zeitplan bearbeiten" aria-label="Zeitplan bearbeiten">
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    variant="danger"
                    size="icon"
                    onClick={() => onDelete(schedule)}
                    title="Zeitplan löschen"
                    aria-label="Zeitplan löschen"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                </div>
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs font-mono font-sans! text-[var(--text-muted)]">
                <span>Vorlage: {schedule.template_id}</span>
                <span>nächster Lauf: {nextRunLabel(schedule, lang)}</span>
                <span>
                  Läufe: {runCount}
                  {maxRuns !== null ? ` / ${maxRuns}` : ""}
                </span>
                {schedule.last_status && <span>zuletzt: {schedule.last_status}</span>}
                {schedule.watchdog_keyword && <span>Stichwort: {schedule.watchdog_keyword}</span>}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 text-xs font-mono font-sans! text-[var(--text-muted)]">
                <IdChip value={schedule.id} />
                {schedule.start_at && <span>Start: {formatTimestamp(schedule.start_at, lang)}</span>}
                {schedule.end_at && <span>Ende: {formatTimestamp(schedule.end_at, lang)}</span>}
              </div>
            </li>
          );
        })}
      </ul>

      {schedules.length > 25 && (
        <Button variant="ghost" size="sm" onClick={() => setShowAll((prev) => !prev)}>
          {showAll ? "Weniger anzeigen" : `Alle ${schedules.length} anzeigen`}
        </Button>
      )}
    </Panel>
  );
}
