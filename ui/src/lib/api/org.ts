/**
 * Org chart, hierarchy, role budgets and concurrency limits (`/api/org`, `/api/settings`).
 */


/* ==========================================================================
 * Organigramm, Teams & Hierarchie
 * Quelle: `GET /api/operations/org-chart` (archon/routers/operations_org.py)
 * ========================================================================== */

/** Budget-Kurzinfo, die `_enrich()` an jeden Agenten-Knoten hängt. */
export interface OrgBudgetBrief {
  daily_token_budget?: number;
  daily_cost_limit_eur?: number;
  tokens_used_today?: number;
  cost_eur_today?: number;
  token_utilization_pct?: number;
  budget_status?: "ok" | "warning" | "paused_budget" | string;
}


/** Agenten-Knoten im Team-Organigramm (`tier1_executive` + `teams[].lead|members`). */
export interface OrgChartAgent extends OrgBudgetBrief {
  id: string;
  name?: string;
  /** Nur bei `/org-hierarchy` gesetzt — `/org-chart` liefert `name` (Agenten-Name). */
  person_name?: string;
  category?: string;
  role?: string;
  avatar?: string | null;
  model?: string;
  provider?: string;
  is_lead?: boolean;
  active_tasks?: number;
  status?: "active" | "paused" | string;
}


export interface OrgChartTeamNode {
  id: string;
  name: string;
  color?: string;
  lead: OrgChartAgent;
  member_count: number;
  members: OrgChartAgent[];
}


/** Antwort von `GET /api/operations/org-chart` (Operations-Übersicht). */
export interface OrgChartFullResponse {
  status: string;
  tier1_executive: {
    chairman: OrgChartAgent;
    orchestrator: OrgChartAgent;
    title: string;
  };
  teams: OrgChartTeamNode[];
  total_agents: number;
}


/* --------------------------------------------------------------------------
 * Freie Hierarchie (Nodes & Links) — `GET/POST/DELETE /org-hierarchy`
 * ------------------------------------------------------------------------ */

/** Ein Knoten der frei positionierten Hierarchie. `x`/`y` sind Canvas-Koordinaten. */
export interface OrgHierarchyNode {
  id: string;
  x: number;
  y: number;
  tier?: number;
  team_id?: string;
  name?: string;
  role?: string;
  category?: string;
  avatar?: string | null;
  model?: string;
  provider?: string;
  person_name?: string;
  active_tasks?: number;
  status?: string;
  /** Wird vom `POST`-Handler in die Profile-SSOT zurückgespiegelt. */
  reasoning_level?: string;
}


export interface OrgHierarchyLink {
  from: string;
  to: string;
}


export interface OrgHierarchyData {
  nodes: OrgHierarchyNode[];
  links: OrgHierarchyLink[];
  canvas_width: number;
  canvas_height: number;
  updated_at?: string;
}


/** Antwort von `GET /api/operations/org-hierarchy`. `custom=false` ⇒ Server-Default. */
export interface OrgHierarchyResponse {
  status: string;
  custom: boolean;
  data: OrgHierarchyData;
}


/** Body für `POST /api/operations/org-hierarchy` (`OrgHierarchySaveRequest`). */
export interface OrgHierarchySavePayload {
  nodes: OrgHierarchyNode[];
  links: OrgHierarchyLink[];
  canvas_width?: number;
  canvas_height?: number;
}


export interface OrgHierarchySaveResponse {
  status: string;
  message: string;
}


/** Antwort von `DELETE /api/operations/org-hierarchy` (Reset auf 6 Standard-Teams). */
export interface OrgHierarchyResetResponse {
  status: string;
  message: string;
  data: OrgHierarchyData;
}


/* ==========================================================================
 * Rollen-Budgets — `GET/POST /api/operations/org/budgets`
 * Quelle: backend/role_budget_engine.py (`get_role_usage_today`)
 * ========================================================================== */

export interface RoleBudgetUsage {
  agent_id: string;
  date?: string;
  tier?: number;
  tokens_used_today: number;
  daily_token_budget: number;
  token_utilization_pct: number;
  cost_eur_today: number;
  daily_cost_limit_eur: number;
  cost_utilization_pct: number;
  tokens_used_month?: number;
  cost_eur_month?: number;
  monthly_cost_limit_eur?: number;
  dispatches_today?: number;
  hard_cap_enabled?: boolean;
  auto_pause_on_exceed?: boolean;
  is_exceeded?: boolean;
  paused_at?: string | null;
  /** `paused_budget` ⇒ Agent ist hart gestoppt, `warning` ⇒ über Schwelle. */
  budget_status: "paused_budget" | "warning" | "ok" | string;
}


/** Eine Zeile aus `list_all_role_budgets()` — Usage plus SSOT-Anzeigenamen. */
export interface RoleBudgetEntry extends RoleBudgetUsage {
  person_name?: string;
  role_name?: string;
  category?: string;
  /** `true` ⇒ autonomer Sub-Agent, nicht im Profil-File. */
  ephemeral?: boolean;
  parent_task_id?: string;
}


/** Antwort von `GET /api/operations/org/budgets`. */
export interface RoleBudgetsResponse {
  status: string;
  date?: string;
  total_roles: number;
  total_tokens_today: number;
  total_cost_eur_today: number;
  paused_roles_count: number;
  roles: RoleBudgetEntry[];
}


/** Body für `POST /api/operations/org/budgets` (`RoleBudgetPolicyUpdateRequest`). */
export interface RoleBudgetPolicyPayload {
  agent_id: string;
  daily_token_budget?: number | null;
  daily_cost_limit_eur?: number | null;
  monthly_cost_limit_eur?: number | null;
  hard_cap_enabled?: boolean | null;
  auto_pause_on_exceed?: boolean | null;
}


export interface RoleBudgetPolicy {
  agent_id: string;
  daily_token_budget: number;
  daily_cost_limit_eur: number;
  monthly_cost_limit_eur: number;
  hard_cap_enabled: boolean;
  auto_pause_on_exceed: boolean;
  updated_at?: string;
}


export interface RoleBudgetPolicyResponse {
  status: string;
  policy: RoleBudgetPolicy;
  usage: RoleBudgetUsage;
}


/* ==========================================================================
 * Concurrency-Throttle — `GET/POST /api/operations/governance/concurrency`
 * ========================================================================== */

export interface ConcurrencySettings {
  status: string;
  max_tasks: number;
  active_semaphore_slots: number;
  available_slots: number;
}


/** Body für `POST` (`ConcurrencyUpdateRequest`); Server klemmt auf 1–20. */
export interface ConcurrencyUpdatePayload {
  max_tasks: number;
}


export interface ConcurrencyUpdateResponse {
  status: string;
  message: string;
  max_tasks: number;
}
