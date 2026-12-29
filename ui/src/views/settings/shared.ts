/* System Settings contract surface — endpoints, wire shapes, tab registry.
 *
 * Every type below was read out of the routers; nothing is guessed:
 *   archon/routers/core_settings.py   → /api/settings, /api/ticker
 *   archon/routers/auth.py            → /api/auth/*
 *   archon/routers/email_settings.py  → /api/v1/settings/smtp, /api/v1/inbox/emails/sync
 *   backend/passkey_hitl.py           → passkey config + registration options
 *   backend/post_task_pipeline.py     → get_smtp_config / save_smtp_config / send_smtp_email
 *   backend/email_service.py          → sync_imap_inbox
 *
 * No React and no fetching here — see the individual `use*.ts` hooks.
 */

import type { I18nParams } from "@/lib/i18n";
import { ApiError } from "@/lib/api";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- *
 * Endpoints (consume only — never modify the backend)
 * -------------------------------------------------------------------------- */

export const SETTINGS_API = "/api/settings";
export const TICKER_API = "/api/ticker";
export const TICKER_CLEAR_API = "/api/ticker/clear";

export const AUTH_STATUS_API = "/api/auth/status";
export const AUTH_TOGGLE_API = "/api/auth/toggle";
export const AUTH_ME_API = "/api/auth/me";
export const AUTH_USERS_API = "/api/auth/users";
export const AUTH_CHANGE_PASSWORD_API = "/api/auth/change-password";
export const PASSKEY_CONFIG_API = "/api/auth/passkey/config";
export const PASSKEY_MOBILE_ACCESS_API = "/api/auth/passkey/mobile-access";
export const PASSKEY_REGISTER_OPTIONS_API = "/api/auth/passkey/register/options";
export const PASSKEY_REGISTER_VERIFY_API = "/api/auth/passkey/register/verify";
export const PASSKEY_HITL_OPTIONS_API = "/api/auth/passkey/hitl/options";
export const PASSKEY_HITL_VERIFY_API = "/api/auth/passkey/hitl/verify";

export const SMTP_API = "/api/v1/settings/smtp";
export const SMTP_TEST_API = "/api/v1/settings/smtp/test";
export const EMAIL_SYNC_API = "/api/v1/inbox/emails/sync";

export function authUserApi(userId: string): string {
  return `${AUTH_USERS_API}/${encodeURIComponent(userId)}`;
}

export function authUserTelegramApi(userId: string): string {
  return `${authUserApi(userId)}/telegram`;
}

export function passkeyCredentialApi(credId: string, userId: string): string {
  return `${PASSKEY_CONFIG_API.replace("/config", "")}/credentials/${encodeURIComponent(credId)}?user_id=${encodeURIComponent(userId)}`;
}

/* -------------------------------------------------------------------------- *
 * Tab registry — S2 plugs in here
 * -------------------------------------------------------------------------- */

/** Tabs shipped in S1. */
export type S1TabId = "general" | "auth" | "smtp";

/**
 * Tab ids that S2 (LLM-Provider / Zero-Egress & Privacy / Backup & Update)
 * will add. Declared up-front so the navigation is already exhaustive: an
 * unknown id renders the explicit placeholder from `SettingsPlaceholder.tsx`
 * instead of falling back to `null` and blanking the pane.
 */
export type S2TabId = "llm" | "privacy" | "backup";

export type SettingsTabId = S1TabId | S2TabId;

export interface SettingsTabDef {
  id: SettingsTabId;
  labelKey: string;
  labelFallback: string;
  /** `false` marks a planned tab: it renders `SettingsPlaceholder` and gets an "S2" badge. */
  ready: boolean;
}

/**
 * EXTENSION POINT FOR S2.
 *
 * Adding a tab needs exactly three things:
 *   1. add the id to `S2TabId` (or `S1TabId`);
 *   2. flip `ready` to `true` here;
 *   3. add one entry to `TAB_VIEWS` in `SystemSettingsView.tsx`.
 * Nothing else in this view has to change — the nav, the badge counting and
 * the placeholder logic all derive from this array.
 */
export const SETTINGS_TABS: ReadonlyArray<SettingsTabDef> = [
  {
    id: "general",
    labelKey: "view.settings.tab_general",
    labelFallback: "Allgemein",
    ready: true,
  },
  {
    id: "auth",
    labelKey: "view.settings.tab_auth",
    labelFallback: "Auth & Passkey",
    ready: true,
  },
  {
    id: "smtp",
    labelKey: "view.settings.tab_smtp",
    labelFallback: "SMTP & E-Mail",
    ready: true,
  },
  {
    id: "llm",
    labelKey: "view.settings.tab_llm",
    labelFallback: "LLM-Provider",
    ready: true,
  },
  {
    id: "privacy",
    labelKey: "view.settings.tab_privacy",
    labelFallback: "Zero-Egress & Privacy",
    ready: true,
  },
  {
    id: "backup",
    labelKey: "view.settings.tab_backup",
    labelFallback: "Backup & Update",
    ready: true,
  },
];

/** The tab shown when the view mounts. */
export const DEFAULT_SETTINGS_TAB: SettingsTabId = "general";

/** `true` when the tab has a real view; `false` renders `SettingsPlaceholder`. */
export function isTabReady(tab: SettingsTabDef): boolean {
  return tab.ready;
}

/* -------------------------------------------------------------------------- *
 * Errors — three auth semantics must stay distinguishable
 * -------------------------------------------------------------------------- */

/**
 * - `unauthenticated` — 401, no session at all.
 * - `forbidden` — 403. Two sources: `forbid_viewer_writes` (viewer blocked) and
 *   the explicit role checks in `auth.py` (`curr.get("role") != "admin"`).
 * - `admin_required` — 503 from `require_admin_or_503` (SMTP + core settings).
 *   A 503 here is a permission wall, **not** a server crash.
 */
export type SettingsErrorKind =
  | "unauthenticated"
  | "forbidden"
  | "admin_required"
  | "not_found"
  | "bad_request"
  | "rate_limited"
  | "network"
  | "unknown";

export interface SettingsError {
  kind: SettingsErrorKind;
  message: string;
  status: number;
  code?: string;
}

export function classifyStatus(status: number): SettingsErrorKind {
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 503) return "admin_required";
  if (status === 404) return "not_found";
  if (status === 400 || status === 422) return "bad_request";
  if (status === 429) return "rate_limited";
  return "unknown";
}

export function toSettingsError(err: unknown, fallback: string): SettingsError {
  if (err instanceof ApiError) {
    return {
      kind: classifyStatus(err.status),
      message: err.message || fallback,
      status: err.status,
      code: err.code,
    };
  }
  return {
    kind: "network",
    message: err instanceof Error ? err.message : fallback,
    status: 0,
  };
}

/* -------------------------------------------------------------------------- *
 * Tab 1 — Allgemein (core_settings.py)
 * -------------------------------------------------------------------------- */

/**
 * `GET /api/settings` returns exactly these six keys. The nested blocks are
 * filled in with server-side defaults when `settings.json` has none, so the
 * client always sees a complete object for them.
 */
export interface ArchonSettings {
  gateway_url: string;
  workspace_dir: string;
  jev: Record<string, unknown>;
  memory: Record<string, unknown>;
  email_guard: Record<string, unknown>;
  validate: Record<string, unknown>;
}

export interface SettingsResponse extends Partial<ArchonSettings> {}

/**
 * `POST /api/settings` body.
 *
 * `TopLevelSettingsBody` wraps a legacy top-level payload into
 * `{"settings": {...}}` and rejects anything outside `settings` with 422. The
 * handler then does a **shallow** `current.update(settings_data)` — nested
 * blocks are replaced wholesale, never merged. Hence: always send whole nested
 * objects, and only the keys the user actually edited (unknown keys already on
 * disk survive because nothing overwrites them).
 */
export interface SettingsSavePayload {
  settings: Record<string, unknown>;
}

export interface TickerResponse {
  entries?: string[];
}

/** Which top-level keys the Allgemein tab is allowed to write. */
export const EDITABLE_SETTING_KEYS = ["gateway_url"] as const;

/* -------------------------------------------------------------------------- *
 * Tab 2 — Auth & Passkey (auth.py)
 * -------------------------------------------------------------------------- */

export type UserRole = "admin" | "operator" | "viewer";

export interface AuthUser {
  id: string;
  username?: string;
  display_name?: string;
  email?: string;
  role?: UserRole | string;
  is_active?: boolean;
  created_at?: string;
  last_login?: string | null;
  telegram_chat_id?: string;
  has_custom_bot_token?: boolean;
  permissions?: string[];
  is_fallback?: boolean;
  auth_enabled?: boolean;
}

export interface AuthStatusResponse {
  status?: string;
  auth_enabled?: boolean;
}

export interface AuthMeResponse {
  status?: string;
  user?: AuthUser;
  auth_enabled?: boolean;
}

export interface AuthUsersResponse {
  status?: string;
  users?: AuthUser[];
}

export interface AuthToggleResponse {
  status?: string;
  auth_enabled?: boolean;
  mode?: string;
  message?: string;
}

export interface AuthUserResponse {
  status?: string;
  user?: AuthUser;
}

export interface ChangePasswordResponse {
  status?: string;
  message?: string;
  relogin_required?: boolean;
}

export const ROLE_OPTIONS: ReadonlyArray<{ value: UserRole; labelKey: string; fallback: string }> = [
  { value: "admin", labelKey: "settings.users.role_admin", fallback: "Admin (Vollzugriff)" },
  { value: "operator", labelKey: "settings.users.role_operator", fallback: "Operator (Operativ)" },
  { value: "viewer", labelKey: "settings.users.role_viewer", fallback: "Viewer (Nur-Lesen)" },
];

/**
 * Mirrors `api_auth_change_password`: `len(new_pw) < 8` → 400. The legacy form
 * hint says "min. 6", the router enforces 8 — the router wins.
 */
export const PASSWORD_MIN_LENGTH = 8;

/** Mirrors `AuthCreateUserRequest.role` default. */
export const DEFAULT_NEW_USER_ROLE: UserRole = "operator";

/* ---- Passkey (WebAuthn) ---- */

export interface PasskeyCredential {
  id: string;
  label?: string;
  alg?: number;
  rp_id?: string | null;
  origin?: string | null;
  created_at?: string;
  last_used_at?: string;
}

export interface MobileAccessIdentity {
  rp_id: string;
  origin: string;
}

export interface MobileAccessStatus {
  status?: string;
  allowed_identities: MobileAccessIdentity[];
  auth_forced: boolean;
  auth_enabled: boolean;
  tailscale_installed: boolean;
  mobile_origins: string[];
  trusted_proxies: string[];
  env_origins_configured: boolean;
  env_snippet: string;
}

export interface MobileAccessPayload {
  mobile_origins: string[];
  trusted_proxies: string[];
}

/** `scope` is `"all"` (every HITL gate) or `"selected"` (the categories below). */
export type PasskeyScope = "all" | "selected";

/** `DEFAULT_CATEGORIES` keys in `backend/passkey_hitl.py`. */
export const PASSKEY_CATEGORIES: ReadonlyArray<{ id: string; labelKey: string; fallback: string }> = [
  { id: "payments", labelKey: "settings.users.passkey_cat_payments", fallback: "Zahlungen & Finanzen" },
  { id: "project_start", labelKey: "settings.users.passkey_cat_project", fallback: "Projektstart" },
  { id: "budget_overrun", labelKey: "settings.users.passkey_cat_budget", fallback: "Budget-Überschreitung" },
  { id: "destructive_actions", labelKey: "settings.users.passkey_cat_destructive", fallback: "System-Aktionen" },
];

export interface PasskeyConfig {
  status?: string;
  user_id?: string;
  enabled?: boolean;
  scope?: PasskeyScope | string;
  categories?: Record<string, boolean>;
  credentials?: PasskeyCredential[];
  has_credentials?: boolean;
}

export interface PasskeyConfigPayload {
  user_id: string;
  enabled: boolean;
  scope: PasskeyScope;
  categories: Record<string, boolean>;
}

/** `create_registration_options()` output — challenge and user.id are Base64URL. */
export interface PublicKeyCredentialDescriptorJson {
  id: string;
  type?: string;
  transports?: string[];
}

export interface RegistrationOptionsJson {
  challenge: string;
  rp: { name: string; id: string };
  user: { id: string; name: string; displayName: string };
  pubKeyCredParams: Array<{ type: string; alg: number }>;
  timeout?: number;
  attestation?: string;
  excludeCredentials?: PublicKeyCredentialDescriptorJson[];
  authenticatorSelection?: Record<string, unknown>;
}

export interface RegistrationOptionsResponse {
  status?: string;
  options?: RegistrationOptionsJson;
}

/** Body of `POST /api/auth/passkey/register/verify`. */
export interface RegistrationVerifyPayload {
  user_id: string;
  id: string;
  label: string;
  alg: number;
  clientDataJSON: string;
  publicKeySpki: string;
  authenticatorData?: string;
  attestationObject: string;
  passkey_proof_token?: string;
}

/* -------------------------------------------------------------------------- *
 * Tab 3 — SMTP & E-Mail (email_settings.py)
 * -------------------------------------------------------------------------- */

/** Exactly `SmtpConfigPayload` — `extra="ignore"`, every field optional. */
export interface SmtpConfig {
  enabled: boolean;
  auto_send: boolean;
  host: string;
  port: number;
  username: string;
  password: string;
  from_email: string;
  to_email: string;
  use_tls: boolean;
}

export interface SmtpGetResponse {
  status?: string;
  config?: Partial<SmtpConfig>;
}

/**
 * Sentinel returned by `api_get_smtp_settings` when a password is stored.
 * Posting it back makes the server keep the stored secret untouched — so the
 * UI must only ever send a *real* password when the user typed one.
 */
export const SMTP_PASSWORD_SENTINEL = "••••••••";

export const SMTP_DEFAULT_PORT = 587;

/** `send_smtp_email()` outcomes. Note: success is `"success"`, not `"sent"`. */
export type SmtpTestStatus = "success" | "skipped" | "error" | string;

export interface SmtpTestResponse {
  status?: SmtpTestStatus;
  message?: string;
}

/** `sync_imap_inbox(limit=30)` — router answers 500 with this body on failure. */
export interface EmailSyncResponse {
  status?: string;
  message?: string;
  synced?: number;
  failed_count?: number;
  quarantined_count?: number;
  errors?: string[];
  last_sync?: string;
}

/* -------------------------------------------------------------------------- *
 * Misc helpers
 * -------------------------------------------------------------------------- */

/** Removes the sentinel so a masked value can never be mistaken for a secret. */
export function clearSentinel(value: string): string {
  return value === SMTP_PASSWORD_SENTINEL ? "" : value;
}

/** `true` when a stored password exists and the field still shows the mask. */
export function isPasswordMasked(value: string): boolean {
  return value === SMTP_PASSWORD_SENTINEL;
}
