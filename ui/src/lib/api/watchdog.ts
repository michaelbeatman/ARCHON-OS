/**
 * Watchdog (`/api/watchdog`): scanned targets, findings, config and the
 * free-tier model registry it monitors.
 */


/* ---- Internet-Watchdog (/api/v1/watchdog/*) ---- */

export interface WatchdogTarget {
  id?: string;
  name?: string;
  category?: string;
  type?: string;
  query_or_url?: string;
  active?: boolean;
  last_check?: string | null;
  last_status?: string | null;
  keywords?: string[];
}


export interface WatchdogFinding {
  id?: string;
  title?: string;
  target_name?: string;
  category?: string;
  snippet?: string;
  link?: string;
  detected_at?: string;
  is_priority?: boolean;
  [extra: string]: unknown;
}


export interface WatchdogConfig {
  enabled?: boolean;
  interval_minutes?: number;
  auto_kanban_sync?: boolean;
  auto_ideas_sync?: boolean;
  basket_threshold?: number;
  priority_keywords?: string[];
  basket?: WatchdogFinding[];
  channels?: Record<string, boolean>;
  targets?: WatchdogTarget[];
  last_run?: string | null;
  recent_findings?: WatchdogFinding[];
  [extra: string]: unknown;
}


export interface WatchdogConfigSaveResponse {
  ok?: boolean;
  config?: WatchdogConfig;
}


export interface WatchdogRunNowResponse {
  config?: WatchdogConfig;
  [extra: string]: unknown;
}


export interface WatchdogDispatchResponse {
  ok?: boolean;
  task_id?: string;
  title?: string;
  assignee?: string;
  status?: string;
  error?: string;
}


/* ---- Free-Tier-Radar (/api/v1/watchdog/free-tier*) ---- */

export type FreeTierTier =
  | "fresh_drop"
  | "curated_promo"
  | "codename_test"
  | "gateway_exclusive"
  | "shared_pool";


export interface FreeTierModel {
  key: string;
  provider?: string;
  provider_label?: string;
  model_id?: string;
  name?: string;
  description?: string;
  tier?: FreeTierTier | string;
  is_codename?: boolean;
  context_length?: number;
  max_output?: number;
  release_date?: string;
  expires_at?: string | null;
  days_since_release?: number | null;
  days_tracked?: number;
  fresh_drop?: boolean;
  tools_supported?: boolean;
  reasoning_supported?: boolean;
  vision_supported?: boolean;
  open_weights?: boolean;
  rate_limit_hint?: string;
  privacy_note?: string;
  base_url?: string;
  opencode_ref?: string;
  source_url?: string;
  is_new?: boolean;
  stale?: boolean;
  first_seen_at?: string;
}


export interface FreeTierSourceStatus {
  label?: string;
  url?: string;
  ok?: boolean;
  enabled?: boolean;
  count?: number;
  latency_ms?: number;
  checked_at?: string;
  message?: string;
}


export interface FreeTierTrackerLink {
  id?: string;
  name?: string;
  url?: string;
  kind?: string;
  note?: string;
}


export interface FreeTierConfig {
  enabled?: boolean;
  auto_scan_with_watchdog?: boolean;
  interval_minutes?: number;
  notify_on_new?: boolean;
  notify_exclude_shared_pool?: boolean;
  min_context_k?: number;
  sources?: Record<string, boolean>;
}


export interface FreeTierCounts {
  total?: number;
  fresh_drop?: number;
  curated_promo?: number;
  codename_test?: number;
  gateway_exclusive?: number;
  shared_pool?: number;
  new_since_last?: number;
  removed_recently?: number;
  dismissed?: number;
}


export interface FreeTierRemovedItem {
  key?: string;
  provider?: string;
  provider_label?: string;
  model_id?: string;
  name?: string;
  tier?: string;
  removed_at?: string;
}


export interface FreeTierSnapshot {
  never_scanned?: boolean;
  last_scan?: string | null;
  config?: FreeTierConfig;
  source_status?: Record<string, FreeTierSourceStatus>;
  counts?: FreeTierCounts;
  models?: FreeTierModel[];
  removed_recently?: FreeTierRemovedItem[];
  tracker_links?: FreeTierTrackerLink[];
  status?: string;
  new_drops_count?: number;
  [extra: string]: unknown;
}
