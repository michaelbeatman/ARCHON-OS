/**
 * System-level summaries (`/api/hermes`, `/api/org-chart`).
 * Settings, backup, update, health, auth and credential calls are issued directly
 * via `apiFetch` from their views; only the shared response shapes live here.
 */


export interface HermesProfileSummary {
  id: string;
  name?: string;
  person_name?: string;
  avatar?: string;
  role?: string;
}


export interface OrgChartResponse {
  teams?: Array<{
    id?: string;
    name?: string;
    agents?: Array<{ id: string; name?: string }>;
  }>;
}
