/* Workflows & Automationen — view-level glue (translator type, tab registry).
 *
 * Endpoints and wire shapes live in `./contracts` and `./contracts-schedule`;
 * this file only holds what the shell and the components share.
 */

import type { I18nParams } from "@/lib/i18n";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

export type WorkflowsTabId = "studio" | "templates" | "runs" | "schedule";

export interface WorkflowsTabDef {
  id: WorkflowsTabId;
  labelKey: string;
  labelFallback: string;
  /** Short line under the tab strip. */
  hintFallback: string;
}

export const WORKFLOWS_TABS: ReadonlyArray<WorkflowsTabDef> = [
  {
    id: "studio",
    labelKey: "view.workflows.tab_studio",
    labelFallback: "Matrix-Editor",
    hintFallback:
      "Visueller Multi-Agent Prozessablaufplan: Bausteine per Drag & Drop auf die Matrix ziehen, Stationen verknüpfen, konfigurieren & starten.",
  },
  {
    id: "templates",
    labelKey: "view.workflows.tab_templates",
    labelFallback: "Templates & DAG-Start",
    hintFallback:
      "Vorlagen aus dem Studio, n8n-Import und ein Ad-hoc-DAG. Ein Start materialisiert Kanban-Tasks und läuft asynchron weiter.",
  },
  {
    id: "runs",
    labelKey: "view.workflows.tab_runs",
    labelFallback: "Runs & Checkpoints",
    hintFallback:
      "Laufende, pausierte und angehaltene Runs mit Knoten-Status, Zeitstempeln und Resume-Aktionen.",
  },
  {
    id: "schedule",
    labelKey: "view.workflows.tab_schedule",
    labelFallback: "Zeitpläne & Events",
    hintFallback:
      "Cron- und Ereignis-Trigger, das Event-Log mit Replay sowie die Zustellregeln des Event-Bus.",
  },
];

export const DEFAULT_WORKFLOWS_TAB: WorkflowsTabId = "studio";

/** Run/node/event statuses that allow a resume attempt. */
export const RESUMABLE_RUN_STATUSES: ReadonlyArray<string> = ["paused", "suspended", "failed"];

export function isResumableStatus(status?: string | null): boolean {
  return RESUMABLE_RUN_STATUSES.includes((status ?? "").toLowerCase());
}

/** `true` for statuses where a run will not progress on its own any more. */
export function isTerminalStatus(status?: string | null): boolean {
  return ["completed", "failed", "cancelled", "canceled"].includes((status ?? "").toLowerCase());
}

/** Counts entry for the tab badge; `undefined` hides the badge. */
export function tabBadge(count: number | undefined): string | undefined {
  if (count === undefined) return undefined;
  return count > 99 ? "99+" : String(count);
}
