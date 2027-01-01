/**
 * Kanban board (`/api/kanban`). Machine statuses
 * (`draft`, `ready`, `running`, `review`, `blocked`, `done`, `failed`, `archived`, `cancelled`)
 * map onto the six UI columns in `views/kanban/`.
 */


/* ------------------------------------------------------------------ *
 * Operations-Kanban (`/api/operations/kanban/*`)
 *
 * Quelle: `backend/operations_api.py` (Zeilen 606-1010),
 * `backend/operations_kanban_crud.py`, `backend/operations_enrichment.py`
 * und `archon/routers/kanban.py`.
 *
 * Der Server kennt 9 Maschinen-Status (`triage`, `todo`, `ready`,
 * `in_progress`, `review`, `done`, `blocked`, `scheduled`, `failed`); die
 * View zeigt davon nur 6 Spalten. Das Mapping passiert im UI
 * (`views/operations/shared.ts`) — es ist reine Darstellung, kein
 * Engine-Eingriff.
 * ------------------------------------------------------------------ */

/** Ein angereicherter Task, wie ihn `_enrich_task()` liefert. */
export interface KanbanTask {
  id: string;
  title?: string;
  body?: string;
  status?: string;
  assignee?: string;
  created_by?: string;
  project_id?: string;
  parent_id?: string;
  priority?: number;
  created_at?: string;
  started_at?: string;
  completed_at?: string;
  /** Letztes Lebenszeichen (jüngstes Ereignis der Aufgabe). */
  last_event_at?: string | null;
  /** Angereichert serverseitig: */
  assignee_name?: string;
  /** Name der Person hinter dem Agenten, z. B. „Leonie Kramer“. */
  assignee_person?: string | null;
  assignee_role?: string;
  assignee_avatar?: string;
  due_date?: string;
  tags?: string[];
  obsidian?: string;
  tokens?: number;
  cost?: number;
  quality_review?: KanbanQualityReview;
  soul_mode?: string;
  reasoning_effort?: string;
  tool_preset?: string;
  token_budget?: number;
  cost_limit_usd?: number;
  require_hitl?: boolean;
  cron_schedule?: string;
  depends_on?: string[];
  trusted_input?: boolean;
  /** `block_kind === "approval"` heisst: wartet auf Autonomie-Freigabe. */
  block_kind?: string;
  decision?: KanbanDecision | null;
  subtasks?: unknown[];
  subtask_count?: number;
  subtask_done_count?: number;
  [key: string]: unknown;
}


/** Verschachtelte Entscheidungs-Referenz eines Tasks (falls vorhanden). */
export interface KanbanDecision {
  typ?: string;
  status?: string;
  titel?: string;
  ref_id?: string;
  content_hash?: string;
}


/**
 * 4-Augen-Review aus der Sidecar-SSOT (`operations_review.py:350`).
 * `status` ist `approved` oder `changes_requested`.
 */
export interface KanbanQualityReview {
  status?: string;
  reviewer?: string;
  reviewer_id?: string;
  requested_by?: string;
  score?: number | null;
  summary?: string;
  critique_points?: string[];
  actionable_next_steps?: string[];
  reviewed_at?: string;
  source?: string;
}


/** Ein Kommentar aus `GET /kanban/tasks/{id}`. */
export interface KanbanComment {
  author?: string;
  body?: string;
  created_at?: string;
}


/** Ein Audit-Event aus `GET /kanban/tasks/{id}`. */
export interface KanbanEvent {
  kind?: string;
  payload?: unknown;
  created_at?: string;
}


/**
 * Antwort von `GET /kanban/tasks` (aktiv).
 *
 * `columns` enthaelt die 9 Server-Buckets; sind einzelne leer, fehlen sie
 * moeglicherweise ganz — deshalb ueberall optional.
 */
export interface KanbanBoardResponse {
  status?: string;
  columns?: Partial<Record<string, KanbanTask[]>>;
  total_tasks?: number;
  counts?: Record<string, number>;
  /** WIP-Limits je Spalte (`0` = aufgehoben). */
  wip?: Record<string, number>;
}


/** Antwort von `GET /kanban/tasks?archived=true` — flache Liste, kein Board. */
export interface KanbanArchivedResponse {
  status?: string;
  archived?: boolean;
  tasks?: KanbanTask[];
  total?: number;
}


export interface WorkflowGateContext {
  run_id: string;
  node_id: string;
  workflow_id: string;
  workflow_title: string;
  run_status: string;
  node_status: string;
  depends_on: string[];
  upstream: Record<string, Record<string, unknown>>;
  missing_upstream: string[];
  missing_notice?: string;
  warnings?: string[];
  /** Startangaben des Laufs (Thema, Zielgruppe, Kostengrenze). */
  facts?: Array<{ label: string; value: string }>;
  /** Gesetzt, wenn der Schritt Claude Code, OpenCode oder Codex startet. */
  order?: { prompt: string };
}


/** Antwort von `GET /kanban/tasks/{task_id}`. */
export interface KanbanTaskDetailResponse {
  status?: string;
  task?: KanbanTask;
  comments?: KanbanComment[];
  events?: KanbanEvent[];
  subtasks?: KanbanTask[];
  workflow_gate_context?: WorkflowGateContext;
}


/** Antwort von `GET /kanban/stats` (`compute_kanban_stats`). */
export interface KanbanStatsResponse {
  status?: string;
  active_total?: number;
  per_status?: Record<string, number>;
  archived_total?: number;
  blocked?: number;
  done_7d?: number;
  created_7d?: number;
  avg_cycle_hours?: number | null;
}


/** Ein Balken aus `GET /kanban/gantt` (`build_gantt_items`). */
export interface KanbanGanttItem {
  id?: string;
  title?: string;
  status?: string;
  assignee?: string;
  priority?: number;
  project_id?: string;
  parent_id?: string;
  start?: string;
  end?: string;
  duration_hours?: number;
  /** `false` heisst: Start/Ende sind aus Status geschaetzt, nicht gesetzt. */
  has_explicit_dates?: boolean;
}


export interface KanbanGanttResponse {
  status?: string;
  items?: KanbanGanttItem[];
}


/** Ein Knoten aus `GET /kanban/graph` (`build_dependency_graph`). */
export interface KanbanGraphNode {
  id?: string;
  title?: string;
  status?: string;
  assignee?: string;
  /** Longest-Path-Ebene — bestimmt die Spalte im Graph. */
  layer?: number;
  blocked_by?: string[];
  blocks?: string[];
}


export interface KanbanGraphEdge {
  from?: string;
  to?: string;
  type?: string;
}


export interface KanbanGraphResponse {
  status?: string;
  nodes?: KanbanGraphNode[];
  edges?: KanbanGraphEdge[];
}


/**
 * Antwort von `POST /kanban/bulk`.
 * `undo_token` ist nur 600 Sekunden gueltig (`operations_bulk.py:320`).
 */
export interface KanbanBulkResponse {
  status?: string;
  action?: string;
  affected_count?: number;
  undo_token?: string;
  expires_in_seconds?: number;
}


/** Antwort von `POST /kanban/bulk/undo`. */
export interface KanbanBulkUndoResponse {
  status?: string;
  restored_count?: number;
  undone?: boolean;
  message?: string;
}


/** Antwort von `PATCH /kanban/tasks/{task_id}/status`. */
export interface KanbanStatusUpdateResponse {
  status?: string;
  task_id?: string;
  new_status?: string;
  message?: string;
  wip_exceeded?: boolean;
}


/** Antwort von `POST /kanban/tasks` (`_create_kanban_task_impl`). */
export interface KanbanCreateTaskResponse {
  status?: string;
  task_id?: string;
  message?: string;
  task?: KanbanTask;
}


/** Antwort von `POST /kanban/tasks/{task_id}/approve`. */
export interface KanbanApproveResponse {
  status?: string;
  task_id?: string;
  message?: string;
}


/**
 * Antwort von `POST /kanban/tasks/{task_id}/quality-review`.
 * Der Body kennt nur noch `comment`; `force_verdict` wurde entfernt
 * (`operations_review.py:40`, H-14-2/F022).
 */
export interface KanbanQualityReviewResponse {
  status?: string;
  task_id?: string;
  quality_review?: KanbanQualityReview;
}


/**
 * Antwort von `POST /kanban/tasks/{task_id}/hitl`.
 * `next_status` ist `todo` bei erfolgreicher Re-Verifikation, sonst `blocked`.
 */
export interface KanbanHitlResponse {
  status?: string;
  task_id?: string;
  next_status?: string;
  resolution?: string;
  verified?: boolean;
  reason?: string;
  passkey_verified?: boolean;
  token_budget?: number;
}


/** Antwort von `POST/GET /kanban/meta` (`save_kanban_meta`). */
export interface KanbanMetaResponse {
  status?: string;
  /** Board-weite Limits (`{todo: 3, in_progress: 2, ...}`). */
  wip?: Record<string, number>;
  task?: Record<string, unknown>;
  [key: string]: unknown;
}
