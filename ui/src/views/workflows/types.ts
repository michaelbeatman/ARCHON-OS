/** Reiter der Workflows. */

export type WorkflowsTabId = "studio" | "templates" | "runs" | "schedule";

export const WORKFLOWS_TABS: ReadonlyArray<{ id: WorkflowsTabId; labelKey: string; labelFallback: string }> = [
  { id: "studio", labelKey: "view.workflows.tab_studio", labelFallback: "Editor" },
  { id: "templates", labelKey: "view.workflows.tab_templates", labelFallback: "Vorlagen" },
  { id: "runs", labelKey: "view.workflows.tab_runs", labelFallback: "Läufe" },
  { id: "schedule", labelKey: "view.workflows.tab_schedule", labelFallback: "Zeitpläne" },
];

export const DEFAULT_WORKFLOWS_TAB: WorkflowsTabId = "studio";
