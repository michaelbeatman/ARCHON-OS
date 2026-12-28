/**
 * Konstanten & kleine Typen für die Operations-Übersicht
 * (Organigramm, Rollen-Budgets, Projekt-Zentrale & Output-Economics).
 *
 * Alle Endpunkte sind read-only bzw. admin-gated und werden ausschließlich
 * konsumiert — die Backend-Verträge liegen in
 * `archon/routers/operations_org.py` und `backend/operations_api.py`.
 */

/** Übersetzer-Signatur von `useI18n().t(key, fallback, params)`. */
export type TFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

export const ORG_CHART_API = "/api/operations/org-chart";
export const ORG_HIERARCHY_API = "/api/operations/org-hierarchy";
export const ROLE_BUDGETS_API = "/api/operations/org/budgets";
export const CONCURRENCY_API = "/api/operations/governance/concurrency";
export const PROJECTS_OVERVIEW_API = "/api/operations/projects/overview";
export const OUTPUT_ECONOMICS_API = "/api/operations/kpi/output-economics";

/** `/projects/{id}/files` — id wird URL-kodiert eingesetzt. */
export function projectFilesApi(projectId: string): string {
  return `/api/operations/projects/${encodeURIComponent(projectId)}/files`;
}

/** `/projects/{id}/budget` — Limits und Verbrauch eines Projekts. */
export function projectBudgetApi(projectId: string): string {
  return `/api/operations/projects/${encodeURIComponent(projectId)}/budget`;
}

/** Die Projekt-Übersicht rollt viele Unteraufgaben auf; großzügiger Timeout. */
export const ORG_READ_TIMEOUT_MS = 30_000;
export const PROJECTS_READ_TIMEOUT_MS = 60_000;
export const ORG_WRITE_TIMEOUT_MS = 20_000;

/** Server klemmt `max_tasks` in `update_concurrency_settings()` auf 1–20. */
export const CONCURRENCY_MIN = 1;
export const CONCURRENCY_MAX = 20;

/**
 * Untergrenzen aus `set_role_budget_policy()` — der Server clampt hart
 * (`max(1000, …)`, `max(0.01, …)`, `max(0.10, …)`), die UI clampt identisch,
 * damit ein zu kleiner Wert nicht stillschweigend korrigiert wird.
 */
export const DAILY_TOKEN_BUDGET_MIN = 1_000;
export const DAILY_COST_LIMIT_MIN_EUR = 0.01;
export const MONTHLY_COST_LIMIT_MIN_EUR = 0.1;

export type OrgTab = "org" | "budgets" | "projects";

export type ProjectStatusFilter = "all" | "in_progress" | "completed" | "planned" | "archived";

/** Label-Schlüssel je Status — die Werte existieren bereits in `de.json`. */
export const PROJECT_STATUS_LABEL_KEYS: Record<ProjectStatusFilter, string> = {
  all: "ui.ops.filter_all",
  in_progress: "ui.board.in_progress",
  completed: "ui.board.done",
  planned: "ui.board.planned",
  archived: "ui.ops.filter_archived",
};

export const PROJECT_STATUS_FALLBACKS: Record<ProjectStatusFilter, string> = {
  all: "Alle",
  in_progress: "In Bearbeitung",
  completed: "Abgeschlossen",
  planned: "Geplant",
  archived: "Archiv",
};

export const PROJECT_STATUS_FILTERS: ReadonlyArray<ProjectStatusFilter> = [
  "all",
  "in_progress",
  "completed",
  "planned",
  "archived",
];

export type BadgeToneName = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

/** Statusfarbe einer Projekt-Karte (`status` aus `build_projects_overview`). */
export function projectStatusTone(status: string | undefined): BadgeToneName {
  if (status === "completed") return "success";
  if (status === "in_progress") return "warning";
  if (status === "planned") return "info";
  return "neutral";
}

/** Statusfarbe eines Agenten: `paused` ist ein Budget-Stopp, kein Fehler. */
export function agentStatusTone(status: string | undefined): BadgeToneName {
  if (status === "paused") return "warning";
  return "success";
}

/** Auslastungsfarbe: ≥100 % Fehler, ≥80 % Warnung, sonst neutral. */
export function utilizationTone(pct: number | undefined): BadgeToneName {
  const value = Number(pct ?? 0);
  if (!Number.isFinite(value)) return "neutral";
  if (value >= 100) return "danger";
  if (value >= 80) return "warning";
  if (value > 0) return "info";
  return "neutral";
}

/**
 * Budget-Status → Badge-Farbe. `paused_budget` heißt: der Agent ist wegen
 * seines harten Caps gestoppt (`agentStatusTone` setzt denselben Knoten
 * ebenfalls auf `paused`).
 */
export function budgetStatusTone(status: string | undefined): BadgeToneName {
  if (status === "paused_budget") return "danger";
  if (status === "warning") return "warning";
  return "success";
}

/** Team-Farben: das Backend liefert Namen wie `indigo`, `blue`, `rose`. */
const TEAM_COLOR_CLASSES: Record<string, string> = {
  indigo: "bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/30",
  blue: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  amber: "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
  emerald:
    "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]",
  rose: "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]",
  teal: "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]",
  purple: "bg-[var(--accent-soft)] text-[var(--accent-primary)] border-[var(--accent-primary)]/30",
};

/** Liefert die Token-Klassen für einen Team-Farbnamen, sonst die neutrale Variante. */
export function teamColorClass(color: string | undefined): string {
  const key = String(color ?? "").toLowerCase();
  return (
    TEAM_COLOR_CLASSES[key] ??
    "bg-[var(--surface-muted)] text-[var(--text-secondary)] border-[var(--border-subtle)]"
  );
}

/**
 * Reihenfolge der Vault-Unterordner aus `renderProjectFilesTab()` im Legacy-UI.
 * Unbekannte Ordner landen hinter den bekannten, `Root` steht immer vorn.
 */
export const PROJECT_DIR_ORDER: ReadonlyArray<string> = [
  "Root",
  "01_Zwischenberichte",
  "02_Medien",
  "03_Endprodukte",
];

/** Sortiert Ordneramen nach `PROJECT_DIR_ORDER`, Unbekanntes alphabetisch dahinter. */
export function projectDirRank(dir: string): number {
  const index = PROJECT_DIR_ORDER.indexOf(dir);
  return index === -1 ? PROJECT_DIR_ORDER.length : index;
}

/** `group_by`-Optionen für die Economics-KPIs (Server kennt nur diese vier). */
export const ECONOMICS_GROUP_OPTIONS: ReadonlyArray<{
  value: "project" | "agent_profile" | "period" | "output_type";
  label: string;
}> = [
  { value: "project", label: "Projekt" },
  { value: "agent_profile", label: "Rolle" },
  { value: "output_type", label: "Output-Typ" },
  { value: "period", label: "Zeitraum" },
];

/** `period`-Optionen für die Zeitreihe. */
export const ECONOMICS_PERIOD_OPTIONS: ReadonlyArray<{
  value: "day" | "week" | "month";
  label: string;
}> = [
  { value: "day", label: "Tag" },
  { value: "week", label: "Woche" },
  { value: "month", label: "Monat" },
];
