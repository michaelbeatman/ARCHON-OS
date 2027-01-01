/* Workflows & Automationen — endpoint table.
 *
 * Kept apart from the wire types so neither file has to carry both halves.
 * Every path was read out of the routers:
 *   archon/routers/v2_capabilities.py → `/api/v2/workflows/...`
 *   archon/routers/operations_dag.py  → `/api/operations/workflows/...`
 *
 * No React, no fetching.
 */

export const WF_TEMPLATES_API = "/api/v2/workflows/templates";
export const WF_N8N_IMPORT_API = "/api/v2/workflows/templates/import-n8n";
export const WF_DAG_RUN_API = "/api/v2/workflows/dag/run";
export const WF_DAG_RUNS_API = "/api/v2/workflows/dag/runs";
export const WF_SCHEDULES_API = "/api/v2/workflows/schedules";
export const WF_EVENTS_API = "/api/v2/workflows/events";
export const WF_EVENT_EMIT_API = "/api/v2/workflows/events/emit";
export const WF_EVENT_POLICIES_API = "/api/v2/workflows/event-policies";
export const WF_NODE_PLUGINS_API = "/api/v2/workflows/node-plugins";

/** `/api/operations/workflows/...` (mounted with the `/api/operations` prefix). */
export const OPS_CHECKPOINTS_API = "/api/operations/workflows/checkpoints";
export const OPS_RUN_RESUME_SUSPENDED_API = "/api/operations/workflows/runs";

export function templateApi(tplId: string): string {
  return `${WF_TEMPLATES_API}/${encodeURIComponent(tplId)}`;
}

export function templateRunApi(tplId: string): string {
  return `${templateApi(tplId)}/run`;
}

export function dagRunApi(runId: string): string {
  return `${WF_DAG_RUNS_API}/${encodeURIComponent(runId)}`;
}

export function dagRunResumeApi(runId: string): string {
  return `${dagRunApi(runId)}/resume`;
}

export function scheduleApi(scheduleId: string): string {
  return `${WF_SCHEDULES_API}/${encodeURIComponent(scheduleId)}`;
}

export function eventReplayApi(eventId: string): string {
  return `${WF_EVENTS_API}/${encodeURIComponent(eventId)}/replay`;
}

export function checkpointResumeApi(checkpointId: string): string {
  return `${OPS_CHECKPOINTS_API}/${encodeURIComponent(checkpointId)}/resume`;
}

export function suspendedResumeApi(runId: string): string {
  return `${OPS_RUN_RESUME_SUSPENDED_API}/${encodeURIComponent(runId)}/resume-suspended`;
}

export function harnessChangesApi(runId: string, nodeId: string): string {
  return `/api/arcx/runs/${encodeURIComponent(runId)}/${encodeURIComponent(nodeId)}/changes`;
}

export function harnessApplyApi(runId: string, nodeId: string): string {
  return `/api/arcx/runs/${encodeURIComponent(runId)}/${encodeURIComponent(nodeId)}/apply`;
}
