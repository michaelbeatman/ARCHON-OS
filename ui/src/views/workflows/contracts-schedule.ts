/* Workflows & Automationen — contract surface, part 2 (Tab 3 + plugins).
 *
 * Read out of `backend/workflow_scheduler.py` (schedule/event/policy tables,
 * `_row_to_dict` unwrapping) and `backend/workflow_node_plugins.py`
 * (`CORE_NODE_PLUGINS`). Nothing guessed.
 *
 * The endpoint paths used by these types are re-exported from `./endpoints`,
 * so a tab-3 component never has to import two modules.
 *
 * No React, no fetching.
 */

export {
  WF_SCHEDULES_API,
  WF_EVENTS_API,
  WF_EVENT_EMIT_API,
  WF_EVENT_POLICIES_API,
  WF_NODE_PLUGINS_API,
  scheduleApi,
  eventReplayApi,
} from "./endpoints";

/* -------------------------------------------------------------------------- *
 * Schedules
 * -------------------------------------------------------------------------- */

/** `workflow_schedules` row (`_row_to_dict`: `enabled` → bool, `inputs_json` → `inputs`). */
export interface WorkflowSchedule {
  id: string;
  template_id: string;
  title?: string;
  enabled?: boolean;
  trigger_type?: string;
  cron_expr?: string;
  start_at?: string;
  end_at?: string;
  start_condition?: string;
  end_condition?: string;
  max_runs?: number | null;
  run_count?: number;
  watchdog_keyword?: string;
  inputs?: Record<string, unknown>;
  n8n_webhook_url?: string;
  last_run_at?: string;
  next_run_at?: string;
  last_run_id?: string;
  last_status?: string;
  created_at?: string;
  company_id?: string;
  tenant_id?: string;
}

export interface SchedulesResponse {
  status?: string;
  schedules?: WorkflowSchedule[];
}

export interface ScheduleSaveResponse {
  status?: string;
  schedule?: WorkflowSchedule;
}

/** Body of `WorkflowScheduleSaveRequest`. */
export interface ScheduleSavePayload {
  id?: string;
  template_id: string;
  title?: string;
  enabled: boolean;
  trigger_type: string;
  cron_expr?: string;
  start_at?: string;
  end_at?: string;
  start_condition: string;
  end_condition: string;
  max_runs?: number | null;
  watchdog_keyword?: string;
  n8n_webhook_url?: string;
  inputs: Record<string, unknown>;
}

/** Accepted by `upsert_schedule`; anything else silently falls back to `cron`. */
export const SCHEDULE_TRIGGER_TYPES = [
  { value: "cron", label: "Nur Cron-Zeitplan" },
  { value: "watchdog", label: "Watchdog-Fund (Radar)" },
  { value: "inbox", label: "Posteingang (E-Mail / Rechnung / Drop)" },
  { value: "research", label: "Research Lab (Neues Ergebnis)" },
  { value: "boardroom", label: "AI Boardroom (Neuer Beschluss)" },
  { value: "calendar", label: "Kalender (Fälliger Termin / Frist)" },
  { value: "approval", label: "Freigaben (HITL / E-Mail-Entscheidung)" },
  { value: "cron_and_watchdog", label: "Cron + Watchdog-Fund" },
  { value: "any_event", label: "Jedes System-Event (Alle Quellen)" },
] as const;

export const START_CONDITIONS = [
  { value: "always", label: "Start: Immer" },
  { value: "no_active_run", label: "Start: Kein offener Run" },
] as const;

export const END_CONDITIONS = [
  { value: "none", label: "Ende: Bis Enddatum" },
  { value: "max_runs", label: "Ende: Nach N Runs" },
  { value: "on_error_stop", label: "Ende: Bei Fehler stoppen" },
] as const;

/* -------------------------------------------------------------------------- *
 * Events & policies
 * -------------------------------------------------------------------------- */

/**
 * `workflow_events` row. The `*_json` columns are unwrapped by
 * `list_workflow_events()` into `payload` / `matched_schedule_ids` /
 * `triggered_run_ids`.
 */
export interface WorkflowEvent {
  id: string;
  source?: string;
  event_type?: string;
  title?: string;
  summary?: string;
  payload?: Record<string, unknown> | null;
  correlation_id?: string;
  matched_schedule_ids?: string[] | null;
  triggered_run_ids?: string[] | null;
  status?: string;
  created_at?: string;
  trace_id?: string;
  hitl_decision_id?: string;
}

export interface EventsResponse {
  status?: string;
  events?: WorkflowEvent[];
}

/** Body of `WorkflowEventEmitRequest`. */
export interface EventEmitPayload {
  source: string;
  event_type: string;
  title?: string;
  summary?: string;
  payload: Record<string, unknown>;
  correlation_id?: string;
}

/**
 * `dispatch_workflow_event()` result. The `status` is the outcome of the whole
 * dispatch, and only `triggered` means a run actually started. Observed values
 * (`_dispatch_workflow_event_impl`):
 *
 *   triggered        at least one schedule matched and produced a run
 *   no_match         no enabled schedule matched source/trigger/keyword
 *   matched_skipped  schedules matched but produced no run (`_execute_schedule_row` → falsy)
 *   blocked_policy   a policy answered `deny`
 *   awaiting_hitl    policy is `require_hitl`; `hitl_decision_id` carries the proof
 *   trigger_failed   the effect raised — the breaker records a failure
 *   skipped_loop     dedup: same `correlation_id` already seen for this source
 *   rate_limited     per-minute cap reached (skipped statuses do not count)
 *   circuit_open     the (source,target) breaker is open; `circuit_target` names it
 *   hitl_decision_failed  fail-closed: no usable HITL decision, `blocked:true`
 *
 * The UI must render these distinctly — a `blocked`/`rate_limited` event is
 * not a delivery, and `no_match` is not an error either.
 */
export interface EventEmitResult {
  status?: string;
  event_id?: string;
  triggered?: Array<Record<string, unknown>>;
  reason?: string;
  detail?: string;
  /** Only on `circuit_open`. */
  circuit_target?: string;
  hitl_decision_id?: string;
  blocked?: boolean;
}

/** `event_bus_policies` row; unset combinations come back with the default. */
export interface EventPolicy {
  id?: string;
  source: string;
  target: string;
  policy: string;
  max_per_min?: number;
  note?: string;
  updated_at?: string;
}

export interface EventPoliciesResponse {
  status?: string;
  sources?: string[];
  targets?: string[];
  /** Bereich je Vorlage; danach richtet sich, welche Regel gilt. */
  template_targets?: Record<string, string>;
  policies?: EventPolicy[];
}

export interface EventPolicySaveResponse {
  status?: string;
  rule?: EventPolicy;
}

/**
 * `POST /api/v2/workflows/events/{id}/replay` → `replay_workflow_event`.
 * Re-dispatch with `skip_dedup`, so the reply has the same `status` vocabulary
 * as `EventEmitResult` (the router wraps it as `{"status": "ok", **res}` — the
 * *outer* status is the envelope, the *inner* `status` from `res` wins because
 * it is spread last).
 *
 * One extra guard: an event that was `hitl_decision_failed`, `blocked`, or
 * `awaiting_hitl` **without** a decision id can never be replayed — the server
 * answers `status:"blocked"`, `reason:"hitl_decision_missing"`. Replay is not a
 * way around a missing approval.
 */
export type EventReplayResult = EventEmitResult;

/** `upsert_event_policy` coerces anything unknown to `deny` (H1, fail-closed). */
export const EVENT_POLICY_VALUES = [
  { value: "allow", label: "Erlauben" },
  { value: "require_hitl", label: "Nur mit HITL-Freigabe" },
  { value: "deny", label: "Blockieren" },
] as const;

/* -------------------------------------------------------------------------- *
 * Node plugins (read-only overview)
 * -------------------------------------------------------------------------- */

/**
 * `list_workflow_node_plugins()` merges core + third-party plugins. Rendered
 * read-only: install/uninstall lives in the plugin marketplace (M123) and is
 * deliberately out of scope here.
 */
export interface NodePlugin {
  plugin_id?: string;
  label?: string;
  category?: string;
  icon?: string;
  adapter?: string;
  description?: string;
  outputs_schema?: string[];
  params_schema?: Array<Record<string, unknown>>;
  [key: string]: unknown;
}

export interface NodePluginsResponse {
  status?: string;
  plugins?: NodePlugin[];
}
