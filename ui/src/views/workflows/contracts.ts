/* Workflows & Automationen — contract surface (wire types).
 *
 * Every field below was read out of the routers/backends, nothing is guessed:
 *   archon/routers/v2_capabilities.py   → /api/v2/workflows/{templates,dag,schedules,events,event-policies,node-plugins}
 *   archon/routers/operations_dag.py    → /api/operations/workflows/{checkpoints,runs}
 *   backend/workflow_templates.py       → list/save/delete/launch + n8n import
 *   backend/dag_resume.py               → run + node-state shapes
 *   backend/workflow_scheduler.py       → schedules, events, event policies
 *   backend/durable_execution_kernel.py → SUSPENDED/PAUSED transitions
 *
 * RBAC: **every** route in this view sits behind `require_admin_or_503`, so a
 * missing admin session answers 503 (not 403). `operations_dag.py` also mounts
 * `forbid_viewer_writes` at router level, which answers 403 for viewers.
 *
 * Endpoint paths live in `./endpoints` and are re-exported here so callers
 * only ever import one module.
 *
 * No React, no fetching.
 */

export * from "./endpoints";

/* -------------------------------------------------------------------------- *
 * Templates
 * -------------------------------------------------------------------------- */

/** One declared template input. `list_workflow_templates()` ships `{key,label,default}`. */
export interface TemplateInput {
  key?: string;
  label?: string;
  default?: string | number | boolean | null;
  type?: string;
  placeholder?: string;
  required?: boolean;
}

/**
 * One DAG node of a template.
 *
 * `type` is validated server-side against
 * `{agent, fanout, gate, quality_gate, research, media_render, clip_matrix}` plus
 * registered node plugins; anything else is rejected in `save_workflow_template`.
 */
export interface TemplateNode {
  id?: string;
  title?: string;
  type?: string;
  agent_id?: string;
  tool_preset?: string;
  soul_mode?: string;
  prompt?: string;
  depends_on?: string[];
  require_hitl?: boolean;
  position?: { x?: number; y?: number } | number[];
  [key: string]: unknown;
}

export interface WorkflowTemplate {
  id: string;
  title: string;
  category?: string;
  description?: string;
  schedule_hint?: string;
  n8n_webhook_hint?: string;
  inputs?: TemplateInput[];
  nodes?: TemplateNode[];
  edges?: Array<Record<string, unknown>>;
  /** `true` for shipped templates — DELETE answers 404 for these. */
  builtin?: boolean;
  /** Eigene Fassung einer Standard-Vorlage; Löschen holt das Original zurück. */
  overrides_builtin?: boolean;
  max_budget_eur?: number | null;
  header_image?: string;
  [key: string]: unknown;
}

export interface TemplatesResponse {
  status?: string;
  templates?: WorkflowTemplate[];
  /** Altnamen („writer“) und die Personen dahinter. */
  agent_aliases?: Record<string, string>;
}

export interface TemplateSaveResponse {
  status?: string;
  template?: WorkflowTemplate;
}

/**
 * `POST /api/v2/workflows/templates/{id}/run`.
 *
 * `launch_workflow_run()` materialises the template into Kanban tasks **and**
 * starts the DAG. It answers `{run_id, resolved_inputs, created_tasks,
 * dag_nodes, execution}`; `execution` is `async_task` (running event loop) or
 * `thread` (background thread), never a blocking execution.
 */
export interface TemplateRunResponse {
  status?: string;
  run_id?: string;
  resolved_inputs?: Record<string, unknown>;
  created_tasks?: Array<{ node_id?: string; task_id?: string; title?: string }>;
  dag_nodes?: number;
  execution?: string;
  message?: string;
}

/** Body of `WorkflowTemplateRunRequest`. */
export interface TemplateRunPayload {
  inputs: Record<string, unknown>;
  cron_schedule?: string | null;
  n8n_webhook_url?: string | null;
  execute: boolean;
}

/** Body of `N8nImportRequest`. `workflow` is the only field the UI needs. */
export interface N8nImportPayload {
  workflow: Record<string, unknown>;
  title?: string;
}

/**
 * `POST /api/v2/workflows/dag/run` — `WorkflowDagRunRequest`.
 *
 * The request model has exactly `dag` and `run_id`. There is deliberately no
 * `noop` / `gate_approvals` field (audit 23.11.2026 removed them: they were
 * client-controlled HITL bypasses), so the UI never sends them either.
 */
export interface DagRunPayload {
  dag: Record<string, unknown>;
  run_id?: string;
}

/**
 * Response of `POST /api/v2/workflows/dag/run`.
 *
 * `status` is the **honest** run outcome, not a blanket "success" — the router
 * maps it 1:1 onto `dag_status`. Observed values from `run_workflow_dag`:
 * `completed`, `paused` (a gate awaits HITL), `failed`, `blocked`
 * (budget exhausted, `needs_human:true`), `cancelled`, `already_running`,
 * `skipped` (durable claim refused). Only `completed` is a clean success, so
 * the UI must render the value instead of assuming it.
 */
export interface DagRunResponse {
  status?: string;
  dag_status?: string;
  run_id?: string;
  workflow_id?: string;
  node_statuses?: Record<string, string>;
  outputs?: Record<string, Record<string, unknown>>;
  error?: string;
  needs_human?: boolean;
  failure_reason?: string;
  trajectory_id?: string;
  flightlog_flags?: unknown;
}

/* -------------------------------------------------------------------------- *
 * Runs & node states
 * -------------------------------------------------------------------------- */

/** `workflow_node_states` row as `get_workflow_run()` returns it. */
export interface WorkflowNodeState {
  status?: string;
  fingerprint?: string;
  output?: Record<string, unknown>;
  updated_at?: string | number;
}

/**
 * `get_workflow_run()`. `status` is the persisted run status
 * (`paused`, `running`, `completed`, `failed`, ...).
 */
export interface WorkflowRun {
  run_id: string;
  tenant_id?: string;
  workflow_id?: string;
  status?: string;
  dag?: {
    title?: string;
    nodes?: TemplateNode[];
    edges?: Array<Record<string, unknown>>;
    inputs?: Array<{ label?: string; value?: string }>;
  };
  nodes?: Record<string, WorkflowNodeState>;
  total_cost_eur?: number;
  created_at?: string | number;
  updated_at?: string | number;
}

/** `list_workflow_runs()` — one flat row per run, no `nodes` map. */
export interface WorkflowRunSummary {
  run_id: string;
  tenant_id?: string;
  workflow_id?: string;
  status?: string;
  title?: string;
  /** Erste ausgefüllte Startangabe, zum Beispiel das Thema. */
  topic?: string;
  step_count?: number;
  done_count?: number;
  /** Schritt, der wartet oder gescheitert ist; 0, wenn keiner auffällt. */
  current_step?: number;
  current_title?: string;
  total_cost_eur?: number;
  created_at?: string | number;
  updated_at?: string | number;
}

export interface RunListResponse {
  status?: string;
  runs?: WorkflowRunSummary[];
}

export interface RunDetailResponse {
  status?: string;
  run?: WorkflowRun;
}

/**
 * `POST …/dag/runs/{run_id}/resume`. Two distinct non-resumed answers, neither
 * of them an error:
 *   - `already_terminal` — the run is not `paused`/`running`; the unchanged run
 *     is returned in `run`. Nothing was scheduled.
 *   - `resume_scheduled` — a background task was queued
 *     (`schedule_workflow_resume`, non-blocking). It does **not** mean the run
 *     has progressed; the list has to be refetched to see that.
 */
export interface DagResumeResponse {
  status?: string;
  run_id?: string;
  prior_status?: string;
  run?: WorkflowRun;
}

/** `workflow_checkpoints` row (`local_memory_bridge`). */
export interface WorkflowCheckpoint {
  checkpoint_id: string;
  workflow_id?: string;
  agent_id?: string;
  current_step?: number;
  total_steps?: number;
  state?: Record<string, unknown>;
  status?: string;
  pause_reason?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CheckpointsResponse {
  status?: string;
  checkpoints?: WorkflowCheckpoint[];
}

export interface CheckpointResumeResponse {
  status?: string;
  message?: string;
  checkpoint?: WorkflowCheckpoint;
}

/**
 * `POST …/runs/{run_id}/resume-suspended` (`resume_suspended_workflow_run`).
 *
 * Answer shapes:
 *   - `not_suspended` — kernel state is not SUSPENDED, nothing happened.
 *   - `resume_blocked` — nodes marked completed have no persisted output;
 *     `missing_outputs[]` lists the first 20 node ids.
 *   - otherwise it is the `resume_workflow_run` result plus `resumed_from_step`
 *     / `reused_node_outputs`, and `status` is again the honest run status
 *     (`completed`, `paused`, `failed`, `skipped` when the CAS claim was lost).
 * 404 → no run, 409 → `InvalidTransitionError` / `StaleFencingTokenError`.
 */
export interface SuspendedResumeResponse {
  status?: string;
  run_id?: string;
  state?: string;
  reason?: string;
  missing_outputs?: string[];
  resumed_from_step?: number;
  reused_node_outputs?: number;
  claim_reason?: string;
  claim_state?: string;
}

/** `GET /api/arcx/runs/{run}/{node}/changes`. `token` belegt beim Übernehmen, was angesehen wurde. */
export interface HarnessChangesResponse {
  folder: string;
  token: string;
  applied_at: string;
  files: Array<{ path: string; change: string; conflict: boolean; diff: string; cut?: boolean }>;
}
