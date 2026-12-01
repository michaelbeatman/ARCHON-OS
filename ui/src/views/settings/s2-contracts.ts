/* S2 contract surface — endpoints and wire shapes for tabs 4 and 5
 * (LLM-Provider, Zero-Egress & Privacy).
 *
 * Tab 6 (Backup & Update) lives in `s2-backup-tab-contracts.ts` and
 * `s2-backup-contracts.ts`: this file crossed the 450-line budget once all
 * three tabs shared it.
 *
 * Everything below was read out of the routers; nothing is guessed:
 *   archon/routers/llm_providers.py    → /api/llm-providers/*, /api/provider-keys/*
 *   backend/privacy_router.py          → get_overall_privacy_status / verify_zero_egress_config
 *                                        / save_privacy_config / check_local_llm_status
 *   archon/routers/security.py         → /api/security/egress-check, /api/security/egress-logs
 *   backend/egress_firewall.py         → check_url / get_logs row shape
 *   archon/routers/operations_org.py   → /api/operations/governance/zero-egress-audit
 *   backend/llm_egress_guard.py        → audit_zero_egress_posture
 *
 * Kept apart from `shared.ts` (S1) so neither file blows the size budget.
 * No React, no fetching.
 */

/* -------------------------------------------------------------------------- *
 * Tab 4 — LLM-Provider
 * -------------------------------------------------------------------------- */

export const LLM_PROVIDERS_API = "/api/llm-providers";
export const LLM_MODELS_API = "/api/llm-providers/models";
export const LLM_PRICES_API = "/api/llm-providers/prices";
export const LLM_SELECT_API = "/api/llm-providers/select";
export const LLM_SAVE_KEY_API = "/api/llm-providers/save-key";
export const LLM_TEST_CONNECTION_API = "/api/llm-providers/test-connection";
export const PROVIDER_KEYS_API = "/api/provider-keys";
export const OMNIROUTE_SCOPE_API = "/api/provider-keys/omniroute/scope";

export function providerKeyApi(provider: string): string {
  return `${PROVIDER_KEYS_API}/${encodeURIComponent(provider)}`;
}

/** `GET /api/llm-providers` — one entry per featured provider. */
export interface LlmProvider {
  id: string;
  name: string;
  is_active: boolean;
  has_key: boolean;
  configured: boolean;
  checked: boolean;
  /** e.g. `OPENROUTER_API_KEY_MISSING` — never a secret. */
  reason: string | null;
  key_env: string;
  /** `abcd...wxyz` or `••••••••`; empty when no key is stored. */
  key_masked: string;
  model_count: number;
  api: string | null;
  default_model: string | null;
}

/** `read_active_config()` — the selected provider/model/base_url. */
export interface ActiveProviderConfig {
  provider?: string;
  model?: string;
  base_url?: string;
}

export interface LlmProvidersResponse {
  status?: string;
  active_config?: ActiveProviderConfig;
  providers?: LlmProvider[];
  message?: string;
}

/**
 * `GET /api/llm-providers/models` returns **502** with `status:"degraded"` when
 * the list is only the hard-coded fallback (D12/MED). A degraded list must never
 * be rendered as live-verified.
 */
export interface LlmModelsResponse {
  status?: "ok" | "degraded" | "error" | string;
  provider?: string;
  models?: string[];
  provenance?: { source?: string; verified_at?: string | null; status?: string };
  message?: string;
}

/** `GET /api/llm-providers/prices` — also 502 when the price source fails. */
export interface LlmPricesResponse {
  status?: string;
  prices?: Record<string, unknown>;
  cache_age_seconds?: number;
  message?: string;
}

/** `GET /api/provider-keys` — masked overview, admin only (503 otherwise). */
export interface ProviderKeyEntry {
  provider: string;
  name: string;
  has_key: boolean;
  key_env: string | null;
  key_masked: string;
  source?: "none" | "process_env" | "env_file" | string;
  updated_at?: string | null;
  is_active?: boolean;
  /** OmniRoute only: routing scope + base URL (never the gateway key). */
  base_url?: string;
  scope?: string;
  available_scopes?: string[];
  model?: string | null;
}

export interface ProviderKeysResponse {
  status?: string;
  provider_keys?: ProviderKeyEntry[];
}

/** OmniRoute routing profiles → model aliases (`_OMNIROUTE_SCOPE_MODELS`). */
export const OMNIROUTE_SCOPES: ReadonlyArray<{ id: string; model: string }> = [
  { id: "free", model: "omniroute/free-forever" },
  { id: "best_free", model: "auto/best-free" },
  { id: "best_reasoning", model: "auto/best-reasoning" },
  { id: "best_coding", model: "auto/best-coding" },
  { id: "best_fast", model: "auto/best-fast" },
];

export const DEFAULT_OMNIROUTE_BASE_URL = "http://omniroute:20128/v1";
export const DEFAULT_LOCAL_LLM_URL = "http://127.0.0.1:11434/v1";

/** `POST /api/llm-providers/test-connection` → `{status, result}`. */
export interface ConnectionTestResult {
  available: boolean;
  latency_ms: number;
  models: string[];
  error: string | null;
  error_code?: string | null;
}

export interface ConnectionTestResponse {
  status?: string;
  result?: ConnectionTestResult;
  message?: string;
}

/* -------------------------------------------------------------------------- *
 * Tab 5 — Zero-Egress & Privacy
 * -------------------------------------------------------------------------- */

export const PRIVACY_STATUS_API = "/api/llm-providers/privacy-status";
export const PRIVACY_ROUTING_API = "/api/llm-providers/privacy-routing";
export const EGRESS_CHECK_API = "/api/security/egress-check";
export const EGRESS_LOGS_API = "/api/security/egress-logs";
export const ZERO_EGRESS_AUDIT_API = "/api/operations/governance/zero-egress-audit";

/** `DEFAULT_PRIVACY_CONFIG` in `backend/privacy_router.py` plus the toggles. */
export interface PrivacyConfig {
  zero_egress_strict: boolean;
  sensitive_local_routing: boolean;
  hard_block_on_local_offline: boolean;
  block_crm_erp_prefetch_on_cloud?: boolean;
  fallback_to_eu: boolean;
  local_llm_url: string;
  local_llm_model?: string;
  mistral_api_key?: string;
  mistral_model?: string;
  worker_isolation_network?: string;
  sensitive_categories?: string[];
}

/** `verify_zero_egress_config()` — the config-level findings. */
export interface ZeroEgressVerification {
  zero_egress_verified: boolean;
  zero_egress_strict: boolean;
  sensitive_local_routing: boolean;
  hard_block_on_local_offline: boolean;
  fallback_to_eu: boolean;
  local_endpoint_sanitized: string;
  local_target_host: string;
  /** `LOCAL_ON_PREM` | `INTERNAL_GATEWAY` | `EXTERNAL_CLOUD` */
  local_egress_zone: string;
  /** Human-readable findings; empty means the config is clean. */
  issues: string[];
}

export type TrafficLight = "green" | "amber" | "yellow" | "gray" | string;

/** `get_overall_privacy_status()` — drives the big mode indicator. */
export interface PrivacyStatusResponse {
  status?: string;
  config?: Partial<PrivacyConfig>;
  zero_egress_verification?: ZeroEgressVerification;
  local_llm?: {
    indicator?: TrafficLight;
    available?: boolean;
    latency_ms?: number;
    routing_enabled?: boolean;
    hard_block_on_local_offline?: boolean;
    zero_egress_strict?: boolean;
    url?: string;
    model?: string;
    tooltip?: string;
  };
  dsgvo?: {
    indicator?: TrafficLight;
    label?: string;
    active_provider?: string;
    mistral_configured?: boolean;
    tooltip?: string;
  };
  message?: string;
}

/**
 * Body of `POST /api/llm-providers/privacy-routing`.
 *
 * `PrivacyRoutingRequest` uses `extra="allow"`, and the merge in
 * `get_privacy_config()` is **strengthening-only**: a `false` from any source can
 * never weaken a `true` from another. The UI therefore only ever sends explicit
 * booleans, never an empty object (that would be a silent no-op).
 */
export interface PrivacyRoutingPayload {
  zero_egress_strict?: boolean;
  sensitive_local_routing?: boolean;
  hard_block_on_local_offline?: boolean;
  fallback_to_eu?: boolean;
  local_llm_url?: string;
}

/**
 * `POST /api/security/egress-check` → `check_url()`.
 *
 * Fail-closed by design: `allowed:false` + `blocked:true` is a *policy decision*,
 * and `bypassed:true` (firewall disabled) is also `allowed:false` — never render
 * a bypass as a pass.
 */
export interface EgressCheckResponse {
  allowed?: boolean;
  blocked?: boolean;
  bypassed?: boolean;
  agent_id?: string;
  target_url?: string;
  hostname?: string;
  explicit_opt_in?: boolean;
  reason?: string;
}

/** One row of `egress_firewall_logs`. */
export interface EgressLogEntry {
  id?: number;
  agent_id?: string;
  target_url?: string;
  hostname?: string;
  /** SQLite integer, not a boolean. */
  allowed?: number | boolean;
  reason?: string;
  created_at?: string;
  tenant_id?: string;
}

export interface EgressLogsResponse {
  status?: string;
  logs?: EgressLogEntry[];
}

/** `audit_zero_egress_posture()` — the full governance report. */
export interface NetworkIsolation {
  network_name: string;
  network_id?: string;
  exists: boolean;
  /** Docker `Internal: true` → no internet route. */
  internal_no_internet_route: boolean;
  driver?: string | null;
  attached_containers_count?: number;
  options?: Record<string, string>;
  error?: string;
}

export interface LocalEgressDispatch {
  action?: string;
  egress_zone?: string;
  provider?: string;
  model?: string;
  created_at?: string;
  target_endpoint?: string;
}

export interface ZeroEgressAuditResponse {
  status?: string;
  posture?: {
    zero_egress_strict: boolean;
    sensitive_local_routing: boolean;
    hard_block_on_local_offline: boolean;
    fallback_to_eu: boolean;
    sensitive_categories: string[];
    config_verification: ZeroEgressVerification;
    local_llm_status: {
      available?: boolean;
      latency_ms?: number;
      models?: string[];
      error?: string | null;
    };
    docker_worker_network: NetworkIsolation;
    docker_sandbox_network: NetworkIsolation;
    audit_chain: {
      valid: boolean;
      hmac_active: boolean;
      hmac_blocks: number;
      total_records: number;
      llm_dispatch_records: number;
      latest_hash: string;
    };
    scope: { company_id: string; filtered: boolean };
    recent_dispatch_zone_summary: {
      LOCAL_ON_PREM: number;
      INTERNAL_GATEWAY: number;
      EXTERNAL_CLOUD: number;
      BLOCKED: number;
    };
    recent_dispatches: LocalEgressDispatch[];
    /** Everything above true → the no-cloud-leak guarantee holds. */
    fail_closed_verified: boolean;
  };
  message?: string;
}
