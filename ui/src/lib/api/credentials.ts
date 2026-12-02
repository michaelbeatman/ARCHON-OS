/**
 * API keys, provider keys and OmniRoute scopes (`/api/keys`, `/api/providers`).
 */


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
