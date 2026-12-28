/**
 * Project overview (`/api/projects`) and the output-economics report.
 */


/* ==========================================================================
 * Projekt-Zentrale — `GET /api/operations/projects/overview`
 * Quelle: backend/operations_projects.py (`build_projects_overview`)
 * ========================================================================== */

export interface ProjectSubtasksSummary {
  total?: number;
  completed?: number;
  [key: string]: unknown;
}


export interface ProjectAssigneeObject {
  id: string;
  person_name?: string;
  title?: string;
  display?: string;
  avatar_url?: string | null;
}


export interface ProjectFilesSummary {
  zwischenberichte?: number;
  medien?: number;
  endprodukte?: number;
}


export interface ProjectOverviewItem {
  id: string;
  title: string;
  status: "in_progress" | "completed" | "planned" | string;
  folder?: string;
  created_at?: string;
  created_ts?: number;
  task_number?: string;
  lead_agent?: string;
  lead_agent_display?: string;
  assignees?: string[];
  assignee_objects?: ProjectAssigneeObject[];
  progress?: number;
  tasks_total?: number;
  tasks_completed?: number;
  subtasks?: Array<Record<string, unknown>>;
  total_tokens?: number;
  total_cost_usd?: number;
  approved_tools?: Array<Record<string, unknown> | string>;
  used_tools?: Array<Record<string, unknown> | string>;
  primary_document?: string | null;
  has_html_report?: boolean;
  files_summary?: ProjectFilesSummary;
  archived?: boolean;
  description?: string;
  goal?: string;
  seq_number?: number;
}


export interface ProjectCadreOption {
  id: string;
  display: string;
  person_name?: string;
}


/** Antwort von `GET /api/operations/projects/overview` (bereits vorsortiert). */
export interface ProjectsOverviewResponse {
  status: string;
  total: number;
  in_progress: ProjectOverviewItem[];
  completed: ProjectOverviewItem[];
  planned: ProjectOverviewItem[];
  archived: ProjectOverviewItem[];
  all: ProjectOverviewItem[];
  cadre_options: ProjectCadreOption[];
}


/** Ein Vault-File eines Projektordners; `dir` ist `"Root"` auf oberster Ebene. */
export interface ProjectFolderFile {
  name: string;
  path: string;
  dir: string;
  size: number;
}


/** Antwort von `GET /api/operations/projects/{project_id}/files`. */
export interface ProjectFilesResponse {
  status: string;
  project_id: string;
  folder: string;
  files: ProjectFolderFile[];
}


/** Antwort von `GET /api/operations/projects/{project_id}/meta`. */
export interface ProjectMetaResponse {
  status: string;
  project_id: string;
  meta: Record<string, unknown>;
}


/** Limits und Verbrauch eines Projekts in EUR; `null` bedeutet: kein Limit. */
export interface ProjectBudget {
  project_id: string;
  daily_cost_limit_eur: number | null;
  monthly_cost_limit_eur: number | null;
  cost_eur_today: number;
  cost_eur_month: number;
  tokens_today: number;
  tokens_month: number;
  cost_eur_reserved: number;
}


/** Antwort von `GET` und `PUT /api/operations/projects/{project_id}/budget`. */
export interface ProjectBudgetResponse {
  status: string;
  budget: ProjectBudget;
}


/* ==========================================================================
 * Output-Economics — `GET /api/operations/kpi/output-economics`
 * Quelle: backend/output_economics.py (`aggregate_output_economics`)
 * ========================================================================== */

export interface OutputEconomicsBucket {
  /** Nur bei `groups[]` gesetzt; identisch zum Feld `group_by`. */
  key?: string;
  project?: string;
  agent_profile?: string;
  period?: string;
  output_type?: string;
  task_count: number;
  tokens: number;
  estimated_cost_eur: number;
  actual_cost_eur: number;
  cost_delta_eur: number;
  models: string[];
}


export interface OutputEconomicsSummary extends OutputEconomicsBucket {
  deliverable_count: number;
  general_count: number;
}


export interface OutputEconomicsSeriesPoint {
  output_type: string;
  period: string;
  task_count: number;
  tokens: number;
  estimated_cost_eur: number;
  actual_cost_eur: number;
  cost_delta_eur: number;
}


export interface OutputEconomicsMeta {
  group_by: string;
  period: string;
  filters: {
    project: string | null;
    agent: string | null;
    output_type: string | null;
    date_from: string | null;
    date_to: string | null;
  };
  task_count_scanned: number;
  sources?: {
    memory_db_path?: string;
    tables?: Record<string, boolean>;
    kanban_meta_tasks?: number;
  };
  warnings: string[];
}


/** Antwort von `GET /api/operations/kpi/output-economics` (`status: "ok"`). */
export interface OutputEconomicsResponse {
  status: string;
  summary: OutputEconomicsSummary;
  groups: OutputEconomicsBucket[];
  time_series: OutputEconomicsSeriesPoint[];
  meta: OutputEconomicsMeta;
}


/** Erlaubte `group_by`-Werte (Server fällt sonst still auf `project` zurück). */
export type OutputEconomicsGroupBy = "project" | "agent_profile" | "period" | "output_type";


/** Erlaubte `period`-Werte für die Zeitreihe. */
export type OutputEconomicsPeriod = "day" | "week" | "month";


export interface OutputEconomicsQuery {
  group_by?: OutputEconomicsGroupBy;
  project?: string;
  agent?: string;
  output_type?: string;
  date_from?: string;
  date_to?: string;
  period?: OutputEconomicsPeriod;
}
