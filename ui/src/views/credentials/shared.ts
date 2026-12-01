import type { I18nParams } from "@/lib/i18n";
import type { BadgeTone } from "@/components/ui";
import { ApiError, type ApiKeyScope, type ProviderKeyEntry } from "@/lib/api";

/** Both routers mount without a prefix (`APIRouter()` + absolute paths). */
export const KEYS_API = "/api/operations/keys";
export const PROVIDER_KEYS_API = "/api/provider-keys";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Sections                                                                   */
/* -------------------------------------------------------------------------- */

export type CredentialsSection = "keys" | "providers";

export interface SectionDef {
  id: CredentialsSection;
  labelKey: string;
  labelFallback: string;
  titleKey: string;
  titleFallback: string;
}

export const SECTIONS: ReadonlyArray<SectionDef> = [
  {
    id: "keys",
    labelKey: "view.api_credentials.tab_keys",
    labelFallback: "Archon-Tokens",
    titleKey: "view.api_credentials.keys_title",
    titleFallback: "Eingehende Archon-Tokens",
  },
  {
    id: "providers",
    labelKey: "view.api_credentials.tab_providers",
    labelFallback: "Provider-Keys",
    titleKey: "view.api_credentials.providers_title",
    titleFallback: "Ausgehende Provider-Keys",
  },
];

/* -------------------------------------------------------------------------- */
/* Scopes                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Mirror of `VALID_SCOPES` in `backend/api_key_manager.py`. The live catalogue
 * still comes from `/keys/scopes`; this only drives badge colours and the
 * fallback list while the catalogue request is in flight.
 */
export const SCOPE_ORDER: ReadonlyArray<ApiKeyScope> = [
  "read_only",
  "kanban_rw",
  "agent_execute",
  "admin_full",
];

const SCOPE_TONES: Record<string, BadgeTone> = {
  read_only: "info",
  kanban_rw: "warning",
  agent_execute: "success",
  admin_full: "danger",
};

export function scopeTone(scope: string): BadgeTone {
  return SCOPE_TONES[scope] ?? "neutral";
}

/** Default selection in the create form — matches the legacy `collectedScopes()` fallback. */
export const DEFAULT_SCOPES: ReadonlyArray<string> = ["read_only"];

/** Rate-limit defaults from `ApiKeyCreateRequest`; 0 renders as "∞". */
export const DEFAULT_RPM = 60;
export const DEFAULT_RPD = 5000;

/** `ApiKeyCreateRequest` bounds — checked client-side to avoid a 422 round-trip. */
export const NAME_MAX_LENGTH = 120;
export const RPM_MAX = 100_000;
export const RPD_MAX = 10_000_000;

/* -------------------------------------------------------------------------- */
/* Providers                                                                  */
/* -------------------------------------------------------------------------- */

/** `_MANAGED_PROVIDER_KEYS` catalogue order — only used for the icon/colour hint. */
const PROVIDER_ACCENTS: Record<string, string> = {
  openrouter: "accent",
  google: "info",
  omniroute: "warning",
  groq: "success",
  openai: "neutral",
};

export function providerTone(provider: string): BadgeTone {
  return (PROVIDER_ACCENTS[provider] ?? "neutral") as BadgeTone;
}

/** OmniRoute is the only provider with a routing profile on top of the key. */
export function isOmniRoute(entry: ProviderKeyEntry): boolean {
  return entry.provider === "omniroute";
}

/* -------------------------------------------------------------------------- */
/* Errors                                                                     */
/* -------------------------------------------------------------------------- */

export type CredentialsErrorKind = "forbidden" | "session" | "not_found" | "bad_request" | "generic";

export interface CredentialsError {
  kind: CredentialsErrorKind;
  message: string;
  status?: number;
  code?: string;
}

/**
 * Three auth semantics have to stay distinguishable:
 * - **503 / 401** — `require_admin_or_503` found no verified admin session.
 * - **403** — a viewer was blocked by `forbid_viewer_writes`.
 * - **404** — the key id is gone (already revoked or deleted).
 */
export function classifyError(err: unknown): CredentialsError {
  if (err instanceof ApiError) {
    if (err.status === 403) {
      return { kind: "forbidden", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 503 || err.status === 401) {
      return { kind: "session", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 404) {
      return { kind: "not_found", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 400 || err.status === 422) {
      return { kind: "bad_request", message: err.message, status: err.status, code: err.code };
    }
    return { kind: "generic", message: err.message, status: err.status, code: err.code };
  }
  if (err instanceof Error) return { kind: "generic", message: err.message };
  return { kind: "generic", message: String(err) };
}

/** Actionable hint per error kind, so a 503 never reads like a server crash. */
export function errorHint(kind: CredentialsErrorKind, t: TFn): string {
  switch (kind) {
    case "forbidden":
      return t(
        "view.api_credentials.err_hint_forbidden",
        "Fehlende Berechtigung: Key-Verwaltung erfordert eine Admin-Session (Viewer sind gesperrt).",
      );
    case "session":
      return t(
        "view.api_credentials.err_hint_session",
        "Keine verifizierte Admin-Session — bitte anmelden und die Ansicht neu laden.",
      );
    case "not_found":
      return t(
        "view.api_credentials.err_hint_not_found",
        "Der Key existiert nicht mehr oder wurde bereits widerrufen — Liste neu laden.",
      );
    case "bad_request":
      return t(
        "view.api_credentials.err_hint_bad_request",
        "Die Eingaben wurden vom Server abgelehnt — Name, Scopes und Rate-Limits prüfen.",
      );
    default:
      return "";
  }
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

/** ISO → `dd.mm.yyyy, hh:mm`; anything unparsable falls back to the raw string. */
export function formatTimestamp(value: string | null | undefined, neverLabel: string): string {
  if (!value) return neverLabel;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

/** `0` means "no limit" on both rate-limit fields. */
export function formatRateLimit(value: number | undefined, unit: string): string {
  if (!value) return "∞";
  return `${value.toLocaleString()} / ${unit}`;
}

/** Shortens `key_3f2a91bc8d0e4a17` for table cells without losing identity. */
export function shortKeyId(keyId: string): string {
  return keyId.length > 18 ? `${keyId.slice(0, 12)}…${keyId.slice(-4)}` : keyId;
}

/** `mask_secret` output already contains bullets; anything else must not be shown. */
export function isMasked(value: string | undefined | null): boolean {
  return typeof value === "string" && value.length > 0;
}

/* -------------------------------------------------------------------------- */
/* Create-form validation                                                     */
/* -------------------------------------------------------------------------- */

export interface CreateDraft {
  name: string;
  scopes: string[];
  rpm: string;
  rpd: string;
}

export const EMPTY_CREATE_DRAFT: CreateDraft = {
  name: "",
  scopes: [...DEFAULT_SCOPES],
  rpm: String(DEFAULT_RPM),
  rpd: String(DEFAULT_RPD),
};

export type CreateDraftProblem = "name" | "scopes" | "rpm" | "rpd" | null;

/**
 * Mirrors the server-side `ApiKeyCreateRequest` constraints:
 * `name` 1..120, at least one valid scope, rpm 0..100000, rpd 0..10000000.
 * An empty rate limit is treated as 0 ("∞"), exactly like the legacy form.
 */
export function validateCreateDraft(draft: CreateDraft): CreateDraftProblem {
  if (!draft.name.trim() || draft.name.trim().length > NAME_MAX_LENGTH) return "name";
  if (draft.scopes.length === 0) return "scopes";
  const rpm = Number.parseInt(draft.rpm.trim() || "0", 10);
  if (!Number.isFinite(rpm) || rpm < 0 || rpm > RPM_MAX) return "rpm";
  const rpd = Number.parseInt(draft.rpd.trim() || "0", 10);
  if (!Number.isFinite(rpd) || rpd < 0 || rpd > RPD_MAX) return "rpd";
  return null;
}

/** Builds the request body from a validated draft. */
export function buildCreatePayload(draft: CreateDraft): {
  name: string;
  scopes: string[];
  rate_limit_rpm: number;
  rate_limit_rpd: number;
} {
  return {
    name: draft.name.trim(),
    scopes: draft.scopes,
    rate_limit_rpm: Number.parseInt(draft.rpm.trim() || "0", 10),
    rate_limit_rpd: Number.parseInt(draft.rpd.trim() || "0", 10),
  };
}

/* -------------------------------------------------------------------------- */
/* Clipboard                                                                  */
/* -------------------------------------------------------------------------- */

/**
 * Copies text without ever touching `localStorage`, `console` or React state.
 * Returns `false` when the browser denies clipboard access, so the caller can
 * fall back to "select manually".
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
