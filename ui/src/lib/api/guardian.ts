/**
 * Guardian (`/api/guardian`): spend/usage telemetry, budgets, plugin toggles
 * and the free-tier model tracker.
 */


/* -------------------------------------------------------------------------- */
/* Guardian / Token Guard (/api/guardian)                                     */
/* -------------------------------------------------------------------------- */

/** Only these values are accepted by `GET /stats` (400 `guardian_unknown_timeframe` otherwise). */
export type GuardianTimeframe = "all" | "24h" | "7d" | "30d";


export interface GuardianModelUsage {
  model: string;
  calls: number;
  total_tokens: number;
  cost: number;
}


export interface GuardianProfileUsage {
  profile: string;
  total_tokens: number;
  cache_read_tokens: number;
  total_with_cache: number;
  total_cost: number;
  total_calls: number;
  models: GuardianModelUsage[];
}


export interface GuardianSessionUsage {
  session_id: string;
  profile: string;
  model: string;
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cache_tokens: number;
  total_tokens: number;
  cost: number;
  /** Pre-formatted `dd.mm.YYYY HH:MM` by the backend, or "-". */
  first_seen: string;
  last_seen: string;
  last_seen_ts: number;
}


export interface GuardianTrendPoint {
  /** `YYYY-MM-DD`. */
  date: string;
  tokens: number;
  cost: number;
  calls: number;
}


/** GET /api/guardian/stats — aggregates every profile's state.db. */
export interface GuardianStats {
  status?: string;
  timeframe?: GuardianTimeframe;
  grand_total_tokens?: number;
  grand_cache_read_tokens?: number;
  grand_total_cost?: number;
  grand_total_calls?: number;
  window_note?: string;
  max_last_seen?: number;
  last_activity_str?: string;
  idle_seconds?: number;
  idle_str?: string;
  checked_at?: string;
  profiles?: GuardianProfileUsage[];
  models?: GuardianModelUsage[];
  sessions?: GuardianSessionUsage[];
  trend?: GuardianTrendPoint[];
  /** Tageswerte der gesamten Aufzeichnung, unabhängig von `timeframe`. */
  history?: GuardianTrendPoint[];
  /** Erster Tag mit Aufzeichnung (`YYYY-MM-DD`), `null` ohne Daten. */
  data_since?: string | null;
}


export interface GuardianBudget {
  daily_budget?: number;
  task_budget?: number;
}


/** Guardian limits — keys mirror `GUARDIAN_CONFIG_KEYS` in the router. */
export interface GuardianLimits {
  max_context_tokens?: number;
  max_history_messages?: number;
  max_steps_per_task?: number;
  session_timeout_seconds?: number;
  loop_detection_enabled?: boolean;
  cache_ttl_hours?: number;
  max_cache_entries?: number;
  watchdog_interval_seconds?: number;
}


export interface GuardianPlugin {
  id: string;
  name?: string;
  desc?: string;
  problem?: string;
  solution?: string;
  tradeoff?: string;
  when_to_disable?: string;
  category?: string;
  tools?: string[];
  icon?: string;
  version?: string;
  enabled?: boolean;
  is_modular_plugin?: boolean;
}


/** GET /api/guardian/config — plugins are discovered dynamically from disk + plugin manager. */
export interface GuardianConfig {
  status?: string;
  plugins?: GuardianPlugin[];
  budget?: GuardianBudget;
  limits?: GuardianLimits;
}


/** POST /api/guardian/config — every field is optional (`exclude_unset` on the server). */
export interface GuardianConfigSaveRequest extends GuardianLimits, GuardianBudget {}


export interface GuardianConfigSaveResponse {
  status?: string;
  message?: string;
}


/** POST /api/guardian/plugins/toggle → `{plugin_id, enabled}`. */
export interface GuardianPluginToggleRequest {
  plugin_id: string;
  enable: boolean;
}


export interface GuardianPluginToggleResponse {
  status?: string;
  plugin_id?: string;
  enabled?: boolean;
  message?: string;
}


/** Arbitrary per-plugin key/value bag — the server keeps unknown keys. */
export type GuardianPluginConfigValue = string | number | boolean | null;


export interface GuardianPluginConfig {
  [key: string]: GuardianPluginConfigValue | string[] | undefined;
}


export interface GuardianPluginConfigResponse {
  status?: string;
  plugin_id?: string;
  config?: GuardianPluginConfig;
  message?: string;
}


/**
 * POST /api/guardian/cache/clear. Returns `status: "not_configured"` (HTTP 200)
 * when no cache file exists, so a clean 200 is not proof that data was removed.
 */
export interface GuardianCacheClearResponse {
  status?: string;
  cleared?: boolean;
  files?: string[];
  message?: string;
  errors?: string[];
}
