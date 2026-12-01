export interface ApiErrorDetail {
  code?: string;
  detail?: unknown;
  params?: Record<string, unknown>;
}

export class ApiError extends Error {
  readonly status: number;
  readonly url: string;
  readonly code?: string;
  readonly detail?: unknown;

  constructor(
    message: string,
    options: { status: number; url: string; code?: string; detail?: unknown },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.url = options.url;
    this.code = options.code;
    this.detail = options.detail;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}

function extractErrorInfo(payload: unknown, fallbackMessage: string): {
  message: string;
  code?: string;
  detail?: unknown;
} {
  if (typeof payload === "string" && payload.trim()) {
    return { message: payload.trim(), detail: payload };
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const detail = obj.detail ?? obj.error ?? obj.message;
    if (typeof detail === "string" && detail.trim()) {
      return {
        message: detail.trim(),
        code: typeof obj.code === "string" ? obj.code : undefined,
        detail,
      };
    }
    if (detail && typeof detail === "object") {
      const nested = detail as ApiErrorDetail;
      const msg =
        typeof nested.detail === "string"
          ? nested.detail
          : typeof nested.code === "string"
            ? nested.code
            : fallbackMessage;
      return {
        message: msg,
        code: typeof nested.code === "string" ? nested.code : undefined,
        detail,
      };
    }
  }
  return { message: fallbackMessage, detail: payload };
}

async function parseErrorResponse(res: Response, url: string): Promise<ApiError> {
  const fallback = `HTTP ${res.status} ${res.statusText || "Request failed"}`.trim();
  const contentType = res.headers.get("content-type") || "";
  let payload: unknown = null;
  try {
    if (contentType.includes("application/json")) {
      payload = await res.json();
    } else {
      const txt = await res.text();
      payload = txt.slice(0, 400);
    }
  } catch {
    payload = null;
  }
  const info = extractErrorInfo(payload, fallback);
  return new ApiError(info.message, {
    status: res.status,
    url,
    code: info.code,
    detail: info.detail,
  });
}

function createAbortSignal(
  externalSignal?: AbortSignal,
  timeoutMs?: number,
): { signal?: AbortSignal; cleanup: () => void } {
  if (!timeoutMs && !externalSignal) {
    return { signal: undefined, cleanup: () => {} };
  }
  if (!timeoutMs) {
    return { signal: externalSignal, cleanup: () => {} };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(new DOMException("Timeout", "AbortError")), timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}

export async function apiFetch<T>(url: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, headers, signal: externalSignal, timeoutMs, ...rest } = options;
  const { signal, cleanup } = createAbortSignal(externalSignal, timeoutMs);

  const finalHeaders = new Headers(headers);
  let finalBody: BodyInit | undefined;

  if (body !== undefined && body !== null) {
    if (body instanceof FormData || body instanceof Blob || typeof body === "string") {
      finalBody = body;
    } else {
      if (!finalHeaders.has("Content-Type")) {
        finalHeaders.set("Content-Type", "application/json");
      }
      finalBody = JSON.stringify(body);
    }
  }

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body: finalBody,
      credentials: "include",
      signal,
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, url);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  } finally {
    cleanup();
  }
}

export async function apiFetchBlob(url: string, options: ApiRequestOptions = {}): Promise<Blob> {
  const { body, headers, signal: externalSignal, timeoutMs, ...rest } = options;
  const { signal, cleanup } = createAbortSignal(externalSignal, timeoutMs);

  const finalHeaders = new Headers(headers);
  let finalBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (body instanceof FormData || body instanceof Blob || typeof body === "string") {
      finalBody = body;
    } else {
      if (!finalHeaders.has("Content-Type")) {
        finalHeaders.set("Content-Type", "application/json");
      }
      finalBody = JSON.stringify(body);
    }
  }

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body: finalBody,
      credentials: "include",
      signal,
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, url);
    }
    return await res.blob();
  } finally {
    cleanup();
  }
}

/* Shared domain types for Log-Stream & Operations API */

export interface ContainerLogsResponse {
  logs?: string;
}

export interface ContainerMetricsResponse {
  cpu?: number;
  memory_mb?: number;
}

export interface HermesProfileSummary {
  id: string;
  name?: string;
  person_name?: string;
  avatar?: string;
  role?: string;
}

export interface AuditLogEntry {
  id: number | string;
  timestamp?: string;
  category?: string;
  agent_id?: string;
  action?: string;
  event_type?: string;
  payload?: unknown;
  payload_json?: string;
  payload_parsed?: Record<string, unknown>;
  provider?: string;
  model?: string;
  target_host?: string;
  target_endpoint?: string;
  prev_hash?: string;
  hash?: string;
  current_hash?: string;
}

export interface AuditLogResponse {
  entries?: AuditLogEntry[];
}

export interface AuditVerifyResponse {
  verification?: {
    valid?: boolean;
    total_records?: number;
    corrupted_id?: number | string;
    reason?: string;
  };
}

export interface CommFeedItem {
  id?: string | number;
  type?: string;
  channel?: string;
  author_id?: string;
  author_name?: string;
  author_avatar?: string;
  target_id?: string;
  task_id?: string | number;
  timestamp?: string;
  message?: string;
}

export interface CommFeedResponse {
  feed?: CommFeedItem[];
}

export interface OrgChartResponse {
  teams?: Array<{
    id?: string;
    name?: string;
    agents?: Array<{ id: string; name?: string }>;
  }>;
}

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

/* -------------------------------------------------------------------------- */
/* Usecase catalog (/api/usecases)                                            */
/* -------------------------------------------------------------------------- */

export type UsecaseRatingOrigin = "auto" | "manuell" | "quelle";

export interface UsecaseSource {
  id: string;
  name: string;
  kind?: string;
  url?: string;
  enabled?: boolean;
  default_rating?: number;
  max_items?: number;
  last_scanned?: string | null;
  entry_count?: number;
  note?: string;
}

export interface UsecaseEntry {
  id: string;
  name?: string;
  quote?: string;
  category?: string;
  job_to_be_done?: string;
  trigger_input?: string;
  tool_chain?: string[];
  output?: string;
  target_niche?: string;
  money_model?: string;
  price?: string;
  source_url?: string;
  source_date?: string;
  source_type?: string;
  source_id?: string;
  evidence_level?: number;
  status?: string;
  effort?: string;
  hitl_risk?: string;
  claim?: boolean;
  /** Server-computed rating 1..5 (`_rating()` in the router). */
  rating?: number;
  rating_origin?: UsecaseRatingOrigin;
  discarded?: boolean;
  /** Translated fields live flat on the entry: `name_de`, `quote_ja`, … */
  [extra: string]: unknown;
}

export type UsecaseScope = "shortlist" | "archive";

export interface UsecaseQueryParams {
  scope?: UsecaseScope;
  limit?: number;
  offset?: number;
  source?: string;
  category?: string;
  min_rating?: number;
  min_evidence?: number;
  q?: string;
}

export interface UsecaseQueryResponse {
  status?: string;
  total?: number;
  offset?: number;
  limit?: number;
  next_offset?: number | null;
  items?: UsecaseEntry[];
}

export interface UsecaseSourcesResponse {
  status?: string;
  sources?: UsecaseSource[];
  last_scout?: string | null;
}

export interface UsecaseSourceResponse {
  status?: string;
  source?: UsecaseSource;
  removed?: boolean;
}

export interface UsecaseScoutStats {
  source?: string;
  found?: number;
  error?: string;
}

export interface UsecaseScoutResponse {
  stats?: UsecaseScoutStats[];
  new_entries?: number;
  shortlist?: number;
  archive?: number;
}

export interface UsecaseUrlResponse {
  status?: string;
  entry?: UsecaseEntry;
}

export interface UsecaseRateResponse {
  status?: string;
  id?: string;
  rating?: number;
}

export interface UsecaseDiscardResponse {
  status?: string;
  discarded_count?: number;
}

export interface UsecaseEntryDeleteResponse {
  status?: string;
  removed?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Approval policies (/api/operations/approvals)                              */
/* -------------------------------------------------------------------------- */

/** Row of `approval_policies` — GET /approvals/policies. */
export interface ApprovalPolicy {
  id?: number;
  domain?: string;
  policy_key?: string;
  policy_value?: string;
  label?: string | null;
  description?: string | null;
  updated_at?: string;
  updated_by?: string;
}

export interface ApprovalPoliciesResponse {
  status?: string;
  policies?: ApprovalPolicy[];
}

/**
 * Result of POST /approvals/policies. Finance thresholds that a single admin may
 * not move return `status: "pending_four_eyes"` plus a `proposal_id` instead of
 * writing the value directly.
 */
export interface ApprovalPolicyUpdateResult {
  policy_key?: string;
  old_value?: string;
  new_value?: string;
  status?: string;
  proposal_id?: string;
  message?: string;
  audit_hash?: string;
  updated_at?: string;
}

export interface ApprovalPolicyUpdateResponse {
  status?: string;
  result?: ApprovalPolicyUpdateResult;
}

export type ApprovalRequestStatus =
  | "pending"
  | "first_approved"
  | "escalated"
  | "approved"
  | "auto_approved"
  | "rejected"
  | string;

/** Row of `approval_requests` — GET /approvals/requests. */
export interface ApprovalRequestItem {
  id: string;
  domain?: string;
  reference_id?: string | null;
  title?: string;
  amount?: number;
  currency?: string;
  status?: ApprovalRequestStatus;
  requires_four_eyes?: number;
  first_approver?: string | null;
  first_approved_at?: string | null;
  second_approver?: string | null;
  second_approved_at?: string | null;
  rejected_by?: string | null;
  rejected_reason?: string | null;
  escalated_at?: string | null;
  expires_at?: string | null;
  created_at?: string;
  requester_id?: string | null;
  created_by?: string | null;
  payload_json?: string | null;
}

export interface ApprovalRequestsResponse {
  status?: string;
  requests?: ApprovalRequestItem[];
}

export interface ApprovalActionResult {
  request_id?: string;
  status?: string;
  [extra: string]: unknown;
}

export interface ApprovalActionResponse {
  status?: string;
  result?: ApprovalActionResult;
}

/** Row of `delegation_settings` — GET /approvals/delegation. */
export interface DelegationSettings {
  user_id?: string;
  is_active?: number | boolean;
  substitute_id?: string;
  substitute_name?: string;
  updated_at?: string;
}

export interface DelegationResponse {
  status?: string;
  actor?: string;
  delegation?: DelegationSettings;
}

export interface DelegationSetResponse {
  status?: string;
  result?: DelegationSettings;
}

/** Row of `approval_policy_audit_chain` — GET /approvals/audit-chain. */
export interface AuditChainEntry {
  id: number;
  prev_hash?: string;
  current_hash?: string;
  timestamp?: string;
  user_id?: string;
  action?: string;
  domain?: string | null;
  policy_key?: string | null;
  old_value?: string | null;
  new_value?: string | null;
  signature_valid?: number;
}

export interface AuditChainResponse {
  status?: string;
  chain?: AuditChainEntry[];
}

/** GET /approvals/audit-verify — mirrored from `_verify_audit_integrity_raw()`. */
export interface AuditIntegrity {
  valid?: boolean;
  count?: number;
  hmac_active?: boolean;
  hmac_blocks?: number;
  latest_hash?: string;
  broken_at_id?: number;
  downgraded_ids?: number[];
  message?: string;
}

export interface AuditVerifyResponse {
  status?: string;
  integrity?: AuditIntegrity;
}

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

/* -------------------------------------------------------------------------- */
/* Incoming Archon tokens (/api/operations/keys)                              */
/* -------------------------------------------------------------------------- */

/**
 * Incoming token scopes. The catalogue is served by `/keys/scopes`, the union is
 * hardcoded here only so the badges can be coloured reliably.
 */
export type ApiKeyScope = "read_only" | "kanban_rw" | "agent_execute" | "admin_full";

export interface ApiKeyScopeDef {
  scope: string;
  description: string;
}

/** GET /api/operations/keys/scopes */
export interface ApiKeyScopesResponse {
  status?: string;
  scopes?: ApiKeyScopeDef[];
}

/**
 * One row of `GET /api/operations/keys`. Never contains the plaintext token or
 * its hash — only the first 18 chars plus an ellipsis (`key_prefix`).
 */
export interface ApiKeyRecord {
  key_id: string;
  name: string;
  /** `archon_live_ab12cd34...` — display-only mask. */
  key_prefix: string;
  scopes: string[];
  rate_limit_rpm: number;
  rate_limit_rpd: number;
  created_at?: string;
  created_by?: string;
  last_used_at?: string | null;
  is_active: boolean;
  revoked_at?: string | null;
  revoked_by?: string | null;
  tenant_id?: string;
}

export interface ApiKeysResponse {
  status?: string;
  keys?: ApiKeyRecord[];
}

/** POST /api/operations/keys — `extra="ignore"` on the server, `created_by` comes from the session. */
export interface ApiKeyCreateRequest {
  name: string;
  scopes: string[];
  rate_limit_rpm: number;
  rate_limit_rpd: number;
}

/**
 * Create/rotate result. `raw_token` is the ONLY place the plaintext token ever
 * appears — it must never be stored, logged or kept in React state longer than
 * the one-time panel is visible.
 */
export interface ApiKeyWriteResult {
  key_id: string;
  name?: string;
  raw_token?: string;
  key_prefix?: string;
  key_masked?: string;
  key_prefix_masked?: string;
  scopes?: string[];
  rate_limit_rpm?: number;
  rate_limit_rpd?: number;
  created_at?: string;
  created_by?: string;
  rotated_at?: string;
  rotated_by?: string;
  tenant_id?: string;
}

export interface ApiKeyWriteResponse {
  status?: string;
  result?: ApiKeyWriteResult;
  message?: string;
}

/** POST /api/operations/keys/{key_id}/revoke */
export interface ApiKeyRevokeResponse {
  status?: string;
  message?: string;
}

/* -------------------------------------------------------------------------- */
/* Outgoing provider keys (/api/provider-keys)                                */
/* -------------------------------------------------------------------------- */

/**
 * GET /api/provider-keys. `key_masked` is produced by `mask_secret()` on the
 * server; `has_key: false` means the env var is unset (or empty).
 */
export interface ProviderKeyEntry {
  provider: string;
  name?: string;
  has_key: boolean;
  key_env?: string | null;
  key_masked?: string;
  /** `process_env` | `env_file` | `none`. */
  source?: string;
  updated_at?: string | null;
  scopes?: string[];
  is_active?: boolean;
  /** Only present for `omniroute`. */
  base_url?: string;
  scope?: string;
  available_scopes?: string[];
  model?: string | null;
}

export interface ProviderKeysResponse {
  status?: string;
  provider_keys?: ProviderKeyEntry[];
}

/** POST /api/provider-keys/{provider} — plaintext travels in the body only. */
export interface ProviderKeySetRequest {
  key_value: string;
}

export interface ProviderKeySetResponse {
  status?: string;
  provider?: string;
  key_env?: string;
  has_key?: boolean;
  key_masked?: string;
  source?: string;
  updated_at?: string | null;
}

/** DELETE /api/provider-keys/{provider} */
export interface ProviderKeyRevokeResponse {
  status?: string;
  provider?: string;
  has_key?: boolean;
  revoked_envs?: string[];
  updated_at?: string | null;
}

/** POST /api/provider-keys/omniroute/scope — routing profile, no key material. */
export interface OmniRouteScopeRequest {
  scope: string;
  model?: string | null;
  base_url?: string | null;
}

export interface OmniRouteScopeResponse {
  status?: string;
  scope?: string;
  model?: string;
  base_url?: string;
  available_scopes?: string[];
}

/* -------------------------------------------------------------------------- */
/* Research Lab                                                               */
/* -------------------------------------------------------------------------- */

/**
 * `GET /api/v1/research/providers` — one row per engine in
 * `research_engine.PROVIDERS_CONFIG` plus its live configuration status.
 */
export interface ResearchProvider {
  id: string;
  name: string;
  /** Emoji string from PROVIDERS_CONFIG (e.g. "🦆"), not an image URL. */
  icon?: string;
  /** web | encyclopedia | academic | meta | agent_api | llm_search */
  type?: string;
  requires_key?: boolean;
  description?: string;
  default_enabled?: boolean;
  /** tavily is only configured once a key exists. */
  is_configured?: boolean;
  /** tavily only. */
  api_key_set?: boolean;
  /** searxng only. */
  endpoint_url?: string;
}

export interface ResearchProvidersResponse {
  status?: string;
  providers?: ResearchProvider[];
}

/** `GET /api/v1/research/sources` — curated pool + trust tier registry. */
export interface ResearchSource {
  id: string;
  name: string;
  category: string;
  domain: string;
  trust_tier: string;
  source_type: string;
  query_or_url?: string;
  homepage?: string;
  description?: string;
  active?: boolean;
  license?: string;
  rights?: string;
  rights_status?: string;
  /** 1..5, from TRUST_TIERS[tier].level. */
  tier_level?: number;
  tier_name?: string;
  tier_weight?: number;
  tier_color?: string;
}

export interface ResearchTrustTier {
  level: number;
  name: string;
  weight: number;
  badge_color: string;
  description?: string;
}

export interface ResearchSourcesResponse {
  status?: string;
  sources?: ResearchSource[];
  trust_tiers?: Record<string, ResearchTrustTier>;
}

/** One dossier row of `GET /api/v1/research/history`. */
export interface ResearchDossierEntry {
  filename: string;
  title: string;
  size_bytes: number;
  /** Pre-formatted `"%Y-%m-%d %H:%M"` — shown verbatim, never re-parsed. */
  modified: string;
}

export interface ResearchHistoryResponse {
  /** `degraded` whenever at least one dossier could not be read. */
  status?: string;
  dossiers?: ResearchDossierEntry[];
  skipped?: Array<{ file: string; reason: string }>;
}

/**
 * `POST /api/v1/research/run` body. The router model sets
 * `extra="forbid"` — sending an unknown key is a hard 422, so this type is
 * deliberately closed and every key is required.
 */
export interface ResearchRunRequest {
  query: string;
  profile: string;
  engines: string[];
  /** 1..10 */
  depth: number;
  adversarial: boolean;
  export_obsidian: boolean;
  model: string;
  agent_role: string;
  reflect: boolean;
}

export interface ResearchQualityGate {
  score?: number;
  recommendation?: string;
  verdict?: string;
  reasons?: string[];
}

/** `POST /api/v1/research/run` — `success` | `unverified` | `no_evidence`. */
export interface ResearchRunResponse {
  status?: string;
  query?: string;
  profile?: string;
  model?: string;
  agent_role?: string;
  duration_seconds?: number;
  triangulation_verdict?: string;
  triangulation_score?: number;
  unique_domains?: number;
  total_sources?: number;
  blocked_snippets?: number;
  quality_gate?: ResearchQualityGate;
  filename?: string;
  local_path?: string;
  obsidian_saved?: boolean;
  obsidian_path?: string;
  dossier_markdown?: string;
  /** Empty in the reflect variant (`research_engine_v2`). */
  sources?: Array<Record<string, unknown>>;
  mode?: string;
  scraped_sources?: number;
}

/** `GET /api/v1/research/dossier/{filename}` — filename is basenamed server-side. */
export interface ResearchDossierResponse {
  status?: string;
  filename?: string;
  content?: string;
}

/** `GET /api/roles` — only the identity fields the lab needs. */
export interface ResearchRoleEntry {
  id?: string;
  name?: string;
  person_name?: string;
  [key: string]: unknown;
}

/* ------------------------------------------------------------------ */
/* Inbox / Triage                                                      */
/* ------------------------------------------------------------------ */

/** Channel ids used by the inbox view; matches the legacy column keys. */
export type InboxChannel = "webhook" | "internal" | "email" | "messenger";

/**
 * One triage row. Field availability depends on the channel:
 * `badge` exists for internal/telegram/webhook rows, `sender` not for internal.
 */
export interface InboxItem {
  id?: string;
  title?: string;
  preview?: string;
  content?: string;
  html?: string;
  sender?: string;
  timestamp?: string;
  time?: string;
  badge?: string;
  badge_color?: string;
  badge_bg?: string;
  mtime?: number;
  /**
   * NOT always a filesystem path: internal rows use `watchdog://alarm` /
   * `paperclip://task/<id>`, telegram rows use a human-readable session label
   * and webhook rows may use `webhook://...`. Only absolute paths can be
   * previewed through `GET /api/views/inbox/file`.
   */
  path?: string;
  source?: string;
  security_status?: string;
  security_flags?: string[];
}

/**
 * `GET /api/views/inbox/items` — every list is duplicated under a short and a
 * long key for legacy compatibility. The exception fallback in `views_core.py`
 * returns ONLY `internal`, `emails`, `telegram`, so all keys are optional.
 */
export interface InboxItemsResponse {
  webhooks?: InboxItem[];
  webhook?: InboxItem[];
  internal?: InboxItem[];
  intern?: InboxItem[];
  emails?: InboxItem[];
  email?: InboxItem[];
  telegram?: InboxItem[];
  messenger?: InboxItem[];
}

/** `GET /api/views/inbox/file?path=...` — admin-gated (503 without session). */
export interface InboxFileResponse {
  path?: string;
  filename?: string;
  content?: string;
}

/**
 * `POST /api/v1/inbox/emails/sync` — returns HTTP 500 *with a JSON body* on
 * failure instead of raising, so callers must inspect `status`/`message`.
 */
export interface InboxEmailSyncResponse {
  status?: string;
  message?: string;
  synced?: number;
  emails?: InboxItem[];
  [key: string]: unknown;
}

/** CEO-Inbox priority levels (`_PRIORITÄTEN` in `backend/ceo_inbox.py`). */
export type CeoInboxPriority = "P0" | "P1" | "P2";

/** Telegram acknowledgement block attached to every CEO-Inbox quittung. */
export interface CeoInboxTelegramAck {
  status?: string;
  execution_id?: string;
  trace_id?: string;
  channel?: string;
  chain_signature?: string;
}

/** One persisted CEO-Inbox message (the "Quittung"). */
export interface CeoInboxMessage {
  id?: string;
  source?: string;
  priority?: CeoInboxPriority | string;
  payload?: Record<string, unknown>;
  trace_id?: string;
  received_at?: string;
  zustaendig?: string;
  status?: string;
  canonical_chain?: unknown;
  delivery_state?: string;
  telegram_ack?: CeoInboxTelegramAck;
}

/** `GET /api/ceo-inbox/messages` — admin-gated (503 without session). */
export interface CeoInboxMessagesResponse {
  status?: string;
  messages?: CeoInboxMessage[];
  counts?: { P0?: number; P1?: number; P2?: number; total?: number };
}

/** `POST /api/ceo-inbox/submit` — admin-gated; ValueError → 422, RuntimeError → 503. */
export interface CeoInboxSubmitRequest {
  source: string;
  priority?: CeoInboxPriority | string;
  payload?: Record<string, unknown>;
  trace_id?: string;
}

export interface CeoInboxSubmitResponse {
  status?: string;
  quittung?: CeoInboxMessage;
}

/** `GET /api/inbox-watcher/config`. */
export interface InboxWatcherConfig {
  enabled?: boolean;
  watch_folder?: string;
  processed_folder?: string;
  interval_seconds?: number;
  auto_assignee?: string;
  [key: string]: unknown;
}

export interface InboxWatcherConfigResponse {
  status?: string;
  config?: InboxWatcherConfig;
  folder_exists?: boolean;
  file_count?: number;
}

/**
 * `POST /api/inbox-watcher/scan-now` — the router adds `internet_watchdog` on
 * success or `internet_watchdog_error` on failure.
 */
export interface InboxWatcherScanResponse {
  status?: string;
  message?: string;
  watch_folder?: string;
  scanned_files?: number;
  processed_count?: number;
  processed_items?: Array<{
    file?: string;
    task_id?: string;
    size?: number;
    processed_path?: string;
  }>;
  dedup_strategy?: string;
  internet_watchdog?: Record<string, unknown>;
  internet_watchdog_error?: string;
}

/* ------------------------------------------------------------------ */
/* Showroom                                                            */
/* ------------------------------------------------------------------ */

/** Section keys of a project node; `auftraege` may also hold sub-folders. */
export type ShowroomSection = "zwischenberichte" | "medien" | "endprodukte" | "auftraege";

/**
 * One tree entry (file or, for `auftraege` / trash, a folder).
 * `ext` is `"[Ordner]"` for directories — never a real extension.
 */
export interface ShowroomFileEntry {
  name: string;
  path: string;
  ext?: string;
  size?: number;
  /** Human formatted server-side, e.g. `01.12.2026 14:30`. */
  date?: string;
  is_dir?: boolean;
}

/** `GET /api/views/showroom/tree` — projects under `<vault>/01_PROJEKTE`. */
export interface ShowroomProject {
  id: string;
  title?: string;
  folder?: string;
  path?: string;
  sections?: Partial<Record<ShowroomSection, ShowroomFileEntry[]>>;
  root_files?: ShowroomFileEntry[];
}

export interface ShowroomTreeResponse {
  status?: string;
  cached?: boolean;
  tree?: ShowroomProject[];
}

/**
 * `GET /api/views/showroom/file-content?path=...` — admin-gated (503).
 * `type` decides the viewer: image/pdf carry a `data_url`, the rest `content`.
 */
export interface ShowroomFileContentResponse {
  type?: "image" | "pdf" | "markdown" | "html" | "text";
  name?: string;
  path?: string;
  size?: number;
  mtime?: string;
  data_url?: string;
  content?: string;
}

/** `GET /api/views/showroom/reports`. */
export interface ShowroomReportEntry {
  filename: string;
  title?: string;
  mtime?: number;
  date?: string;
  size?: number;
  path?: string;
}

export interface ShowroomReportsResponse {
  reports?: ShowroomReportEntry[];
}

/** `GET /api/views/showroom/report-content?filename=...`. */
export interface ShowroomReportContentResponse {
  filename?: string;
  content?: string;
}

/** `GET /api/views/showroom/apps`. */
export interface ShowroomAppEntry {
  id: string;
  name?: string;
  url?: string;
  folder?: string | null;
  mtime?: number;
  date?: string;
}

export interface ShowroomAppsResponse {
  apps?: ShowroomAppEntry[];
}

/** Shared `{status, message}` body of the file mutation endpoints. */
export interface ShowroomActionResult {
  status?: string;
  message?: string;
  trash_path?: string;
  target_path?: string;
  desktop_path?: string;
}

/**
 * `POST /api/views/showroom/run-code` — Docker sandbox is fail-closed:
 * answers 501 when the sandbox is unavailable, 403 outside the vault/workspace.
 */
export interface ShowroomRunCodeRequest {
  filepath?: string;
  code?: string;
  language?: string;
  stdin?: string;
}

export interface ShowroomRunCodeResponse {
  status?: "success" | "error" | "timeout";
  exit_code?: number;
  stdout?: string;
  stderr?: string;
  duration_ms?: number;
  language?: string;
  engine?: string;
}

/* ------------------------------------------------------------------ */
/* Wissensbibliothek (Obsidian Vault, Bücher-Katalog, Memory)          */
/* ------------------------------------------------------------------ */

/**
 * Vault tree node as produced by `_build_vault_tree_fast()` in `views_core.py`.
 * Directories carry `children`, files carry `extension` + `size`. The scan is
 * depth-capped (max_depth 4) and skips dot-folders plus a few blocklisted names.
 */
export interface VaultNode {
  name: string;
  path: string;
  type: "directory" | "file";
  children?: VaultNode[];
  extension?: string;
  size?: number;
}

export interface VaultTreeResponse {
  vault_path?: string;
  tree?: VaultNode[];
  cached?: boolean;
  source?: "memory" | "disk" | "live";
}

export interface VaultFileResponse {
  path?: string;
  filename?: string;
  content?: string;
  truncated?: boolean;
  mtime?: number;
}

/** `GET /api/v1/library/books` → `list_indexed_books()`. */
export interface LibraryBookEntry {
  filename: string;
  title: string;
  rel_path: string;
  category: string;
  total_pages?: number;
  ocr_used?: boolean;
  is_index?: boolean;
  size_bytes?: number;
}

export interface LibraryBooksResponse {
  status?: string;
  count?: number;
  books?: LibraryBookEntry[];
}

export interface LibraryBookContentResponse {
  status?: string;
  path?: string;
  filename?: string;
  content?: string;
  size?: number;
}

/** Per-file ingest summary nested in the upload response. */
export interface LibraryIngestItem {
  status?: string;
  total_pages?: number;
  chapters_count?: number;
  category?: string;
  error?: string;
}

export interface LibraryUploadItem {
  filename?: string;
  size_bytes?: number;
  saved_path?: string;
  ingest?: LibraryIngestItem;
}

export interface LibraryUploadResponse {
  status?: string;
  uploaded_count?: number;
  items?: LibraryUploadItem[];
}

export interface LibraryIngestResponse {
  status?: string;
  summary?: Record<string, unknown>;
}

/** `GET /api/v1/memory/stats` */
export interface MemoryStatsResponse {
  status?: string;
  learnings_count?: number;
  conversations_count?: number;
  stale_count?: number;
  vault_notes_count?: number;
  vault_path?: string;
}

export interface MemoryConsolidateResponse {
  status?: "success" | "empty";
  message?: string;
  note_file?: string | null;
  facts_count?: number;
}

export interface MemoryEvictResponse {
  status?: string;
  conversations_pruned?: number;
  learnings_pruned?: number;
  threshold?: number;
  dry_run?: boolean;
}

/* ------------------------------------------------------------------ *
 * Agenten-Kader / Hermes-Profile (`/api/hermes/profiles`)
 *
 * Quelle: `archon/routers/hermes_profiles.py` +
 * `archon/core/profiles.py::_project_profiles_for_lang`. Die Antwort ist
 * durchreichig ("viele optionale Legacy-Felder") — deshalb sind fast alle
 * Felder optional und es gibt einen Index-Zugriff fuer Unbekanntes.
 * ------------------------------------------------------------------ */

/** Ein Eintrag aus `GET /api/hermes/profiles` (angereichert um `_en`-Varianten). */
export interface AgentProfile {
  id: string;
  name?: string;
  person_name?: string;
  callsign?: string;
  category?: string;
  description?: string;
  prompt?: string;
  system_prompt?: string;
  skills?: string[];
  tools?: string[];
  avatar?: string;
  avatar_url?: string;
  provider?: string;
  model?: string;
  reasoning_level?: string;
  status?: string;
  is_favorite?: boolean;
  soul_mode?: string;
  daily_token_budget?: number;
  daily_cost_limit_eur?: number;
  monthly_cost_limit_eur?: number;
  negative_scope?: string;
  /** Vom `/api/agents/profiles`-Alias gesetzt, im Standard-Endpoint selten. */
  runtime_status?: string;
  /** Lokalisierte Varianten (vom Backend je nach `lang` gespiegelt). */
  name_en?: string;
  category_en?: string;
  description_en?: string;
  prompt_en?: string;
  system_prompt_en?: string;
  negative_scope_en?: string;
  [key: string]: unknown;
}

export type AgentProfileListResponse = AgentProfile[];

/**
 * Antwort von `POST /api/hermes/profiles`.
 *
 * Drei Ausgaenge, die das UI unterscheiden MUSS:
 * - `success` — Profil gespeichert (`profile` ist der neue Stand)
 * - `pending_owner_approval` — neue Tools = Rechte-Erweiterung, Gate offen
 * - `eval_gate_failed` — serverseitiges Eval-Gate hat nicht bestanden
 */
export interface AgentProfileSaveResponse {
  status?: string;
  profile?: AgentProfile;
  gate_id?: string;
  message?: string;
  eval_id?: string;
  score?: number | null;
  details?: unknown;
}

/** Antwort von `POST /api/hermes/profiles/{id}/status`. */
export interface AgentProfileStatusResponse {
  status?: string;
  profile_id?: string;
  new_status?: string;
  message?: string;
}

/** Antwort von `POST /api/hermes/profiles/{id}/model`. */
export interface AgentProfileModelResponse {
  status?: string;
  provider?: string;
  model?: string;
  result?: unknown;
  message?: string;
}

/** Antwort von `POST /api/hermes/profiles/{id}/favorite`. */
export interface AgentProfileFavoriteResponse {
  status?: string;
  profile_id?: string;
  is_favorite?: boolean | null;
  path?: string;
}

/** Antwort von `POST /api/hermes/profiles/{id}/avatar`. */
export interface AgentProfileAvatarResponse {
  status?: string;
  profile_id?: string;
  avatar_url?: string;
  revision?: number;
}

/**
 * Antwort von `DELETE /api/hermes/profiles/{id}`.
 * `pending_owner_approval` ist hier der Normalfall — Loeschen ist ein
 * Rechte-Entzug und braucht die Owner-Bestaetigung per Telegram.
 */
export interface AgentProfileDeleteResponse {
  status?: string;
  profile_id?: string;
  gate_id?: string;
  message?: string;
  archived_to?: string[];
}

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
  /** Angereichert serverseitig: */
  assignee_name?: string;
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
  [key: string]: unknown;
}

/** Verschachtelte Entscheidungs-Referenz eines Tasks (falls vorhanden). */
export interface KanbanDecision {
  typ?: string;
  status?: string;
  titel?: string;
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

/** Antwort von `GET /kanban/tasks/{task_id}`. */
export interface KanbanTaskDetailResponse {
  status?: string;
  task?: KanbanTask;
  comments?: KanbanComment[];
  events?: KanbanEvent[];
  subtasks?: KanbanTask[];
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


/* ==========================================================================
 * Operations-Kalender (`/api/v1/calendar`, siehe backend/calendar_models.py)
 * ========================================================================== */

/** Ein Kalendertermin — `custom` (eigene), `kanban`/`erp`/`n8n` (abgeleitet), `external`. */
export interface CalendarEvent {
  id: string;
  /** Bei Serien: ID des Serien-Stammtermins. */
  parent_id?: string;
  title: string;
  date: string;
  time?: string;
  start?: string;
  end?: string;
  all_day?: boolean;
  category?: string;
  source?: string;
  source_id?: string;
  location?: string;
  meeting_url?: string;
  attendees?: string;
  resource?: string;
  reminder_min?: number;
  recurrence?: string;
  recurrence_days?: number[];
  recurrence_until?: string;
  color?: string;
  trigger_workflow_id?: string;
  notes?: string;
  company_id?: string;
  created_at?: string;
  /** Nur bei Serien-Expansion gesetzt (`_expand_recurring`). */
  occurrence_date?: string;
  [key: string]: unknown;
}

/** Antwort von `GET /api/v1/calendar/events`. */
export interface CalendarEventsResponse {
  status?: string;
  count?: number;
  events: CalendarEvent[];
}

/** Antwort von `POST`/`PATCH /api/v1/calendar/events[/{id}]` und `/quick-add`. */
export interface CalendarEventResponse {
  status?: string;
  event: CalendarEvent;
}

/** Antwort von `DELETE /api/v1/calendar/events/{id}`. */
export interface CalendarEventDeleteResponse {
  status?: string;
  deleted_id: string;
}

/**
 * Body für `POST /api/v1/calendar/events` (`CalendarEventCreateRequest`).
 * `title` ist Pflicht; alle übrigen Felder sind optional und werden bei
 * Nichtangabe serverseitig gesetzt (`extra="ignore"` verwirft Unbekanntes).
 */
export interface CalendarEventCreatePayload {
  title: string;
  start?: string;
  end?: string;
  date?: string;
  time?: string;
  all_day?: boolean;
  category?: string;
  location?: string;
  meeting_url?: string;
  attendees?: string;
  resource?: string;
  allow_conflict?: boolean;
  reminder_min?: number;
  recurrence?: string;
  recurrence_days?: number[];
  recurrence_until?: string;
  color?: string;
  trigger_workflow_id?: string;
  notes?: string;
  company_id?: string;
}

/** Body für `PATCH /api/v1/calendar/events/{id}` (`CalendarEventUpdateRequest`). */
export interface CalendarEventUpdatePayload extends Partial<CalendarEventCreatePayload> {
  occurrence_date?: string;
  rsvp_status?: Record<string, unknown>;
}

/** Body für `POST /api/v1/calendar/quick-add` (`CalendarTextRequest`). */
export interface CalendarQuickAddPayload {
  text: string;
}

/** Ein Fokus-/Freihalte-Slot aus `GET /api/v1/calendar/focus-slots`. */
export interface CalendarFocusSlot {
  date: string;
  start: string;
  end: string;
  label: string;
}

/** Antwort von `GET /api/v1/calendar/focus-slots`. */
export interface CalendarFocusSlotsResponse {
  status?: string;
  slots: CalendarFocusSlot[];
}

/** Eine externe Kalenderquelle (`GET /api/v1/calendar/sources`; Secrets entfernt). */
export interface CalendarSource {
  id: string;
  name: string;
  provider?: string;
  url?: string;
  username?: string;
  expires_at?: string;
  two_way_sync?: boolean;
  color?: string;
  enabled?: boolean;
  last_sync?: string;
  event_count?: number;
  last_status?: string;
  [key: string]: unknown;
}

/** Antwort von `GET /api/v1/calendar/sources`. */
export interface CalendarSourcesResponse {
  status?: string;
  sources: CalendarSource[];
}

/** Antwort von `POST /api/v1/calendar/sources`. */
export interface CalendarSourceResponse {
  status?: string;
  source: CalendarSource;
}

/** Antwort von `DELETE /api/v1/calendar/sources/{id}`. */
export interface CalendarSourceDeleteResponse {
  status?: string;
  deleted_id: string;
}

/** Antwort von `POST /api/v1/calendar/sources/{id}/sync`. */
export interface CalendarSourceSyncResponse {
  status?: string;
  source_id?: string;
  /** `null`, wenn der Sync fehlschlug (siehe `status`/`error`). */
  imported?: number | null;
  status_detail?: string;
  error?: string;
  [key: string]: unknown;
}

/**
 * Body für `POST /api/v1/calendar/sources` (`CalendarSourceUpsertRequest`).
 * `name` und `url` sind Pflicht; ohne `id` vergibt der Server eine neue.
 */
export interface CalendarSourcePayload {
  name: string;
  url: string;
  id?: string;
  provider?: string;
  username?: string;
  password?: string;
  access_token?: string;
  refresh_token?: string;
  expires_at?: string;
  two_way_sync?: boolean;
  color?: string;
  enabled?: boolean;
}

/** Ein Buchungstyp (`GET /api/v1/calendar/booking-types`). */
export interface CalendarBookingType {
  slug: string;
  title: string;
  duration_min?: number;
  buffer_before_min?: number;
  buffer_after_min?: number;
  max_per_day?: number;
  brand_name?: string;
  brand_color?: string;
  welcome_text?: string;
  team_members?: string | string[];
  price_eur?: number;
  questions?: string | string[];
  [key: string]: unknown;
}

/** Antwort von `GET /api/v1/calendar/booking-types`. */
export interface CalendarBookingTypesResponse {
  status?: string;
  types: CalendarBookingType[];
}

/** Antwort von `POST /api/v1/calendar/booking-types`. */
export interface CalendarBookingTypeResponse {
  status?: string;
  type: CalendarBookingType;
}

/** Antwort von `DELETE /api/v1/calendar/booking-types/{slug}`. */
export interface CalendarBookingTypeDeleteResponse {
  status?: string;
  deleted_slug: string;
}

/**
 * Body für `POST /api/v1/calendar/booking-types` (`BookingTypeUpsertRequest`).
 * Grenzen werden serverseitig geprüft (422) — hier nur clientseitige Vorprüfung.
 */
export interface CalendarBookingTypePayload {
  slug: string;
  title?: string;
  duration_min?: number;
  buffer_before_min?: number;
  buffer_after_min?: number;
  max_per_day?: number;
  brand_name?: string;
  brand_color?: string;
  welcome_text?: string;
  team_members?: string | string[];
  price_eur?: number;
  questions?: string | string[];
}

/** Body für `POST /api/v1/calendar/import-ics` (`IcsTextRequest`). */
export interface CalendarIcsImportPayload {
  ics_text: string;
}

/** Antwort von `POST /api/v1/calendar/import-ics`. */
export interface CalendarIcsImportResponse {
  status?: string;
  imported: number;
  events: CalendarEvent[];
}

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

/* ========================================================================== *
 * Chat / Master-Chat API contracts
 *
 * Verified against `archon/routers/chat.py` (router dependency
 * `forbid_viewer_writes`; `require_admin_or_503` on rename + upload).
 * ========================================================================== */

/** Ein Eintrag aus `GET /api/chat/sessions` (`{ sessions: [...] }`). */
export interface ChatSessionSummary {
  id: string;
  title?: string | null;
  display_name?: string | null;
  profile_name?: string | null;
  model?: string | null;
  source?: string | null;
  message_count?: number | null;
  estimated_cost_usd?: number | null;
  /** Unix-Sekunden. */
  started_at?: number | null;
  /** Unix-Sekunden. */
  last_activity_at?: number | null;
  started_at_formatted?: string | null;
  last_activity_at_formatted?: string | null;
  /** Serverseitig klassifiziert: quickchat | telegram | master | boardroom | task | agent */
  chat_type?: string | null;
}

export interface ChatSessionsResponse {
  sessions?: ChatSessionSummary[];
}

/** Eine gespeicherte Nachricht aus `GET /api/chat/sessions/{id}/messages`. */
export interface ChatStoredMessage {
  id?: number | string;
  role?: string | null;
  content?: string | null;
  /** Unix-Sekunden (Root-DB) oder ISO-String (Profil-DB). */
  timestamp?: number | string | null;
  token_count?: number | null;
  compacted?: number | null;
}

export interface ChatMessagesResponse {
  session_id?: string;
  messages?: ChatStoredMessage[];
}

/** `POST /api/chat/upload` — `path` wird in die Nachricht eingebettet. */
export interface ChatUploadResponse {
  status?: string;
  filename?: string;
  original_name?: string | null;
  path?: string;
  size?: number;
}

export interface ChatRenameResponse {
  status?: string;
  session_id?: string;
  title?: string;
}

/**
 * Body von `POST /api/chat/stream` — exakt `ChatStreamRequest`.
 * `message` ist Pflicht; `mode` ist "direct" (Default) oder "mission".
 */
export interface ChatStreamRequestBody {
  agent_id: string;
  message: string;
  session_id?: string | null;
  mode?: "direct" | "mission";
  model?: string | null;
  provider?: string | null;
  reasoning_level?: string | null;
  task_type?: string | null;
  token_budget?: number | null;
  cost_limit_eur?: number | null;
}
