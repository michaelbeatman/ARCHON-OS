/* Error classification for the workflows view.
 *
 * The status codes here are not interchangeable — the backend really answers
 * with four different ones, and each means something else to the operator:
 *
 *   401  no session at all (`usr_anonymous` fallback)               → log in
 *   403  `forbid_viewer_writes` at router level (operations_dag) or a
 *        viewer trying to write                                      → role
 *   404  template/run/event/checkpoint gone, or a *built-in* template
 *        being deleted (`delete_workflow_template` → "not found or
 *        built-in") — so 404 must not be phrased as "network problem"
 *   422  Pydantic rejected the payload (e.g. `title` min_length,
 *        `template_id` required, `max_runs` out of range)
 *   503  `require_admin_or_503`: no verified admin session. A permission
 *        wall, not a crash.
 */

import { ApiError } from "@/lib/api";

export type WfErrorKind =
  | "unauthenticated"
  | "forbidden"
  | "admin_required"
  | "not_found"
  | "validation"
  | "conflict"
  | "network"
  | "unknown";

export interface WfError {
  kind: WfErrorKind;
  status: number;
  message: string;
  /** Backend `detail.code` when it sent a structured error object. */
  code?: string;
  /** Raw field-level messages from a 422 body. */
  fields?: string[];
}

export function classifyStatus(status: number): WfErrorKind {
  if (status === 401) return "unauthenticated";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 422 || status === 400) return "validation";
  if (status === 503) return "admin_required";
  return "unknown";
}

/** Pydantic 422 bodies look like `{detail:[{loc,msg,type}]}`. */
function extractFieldErrors(detail: unknown): string[] {
  if (!Array.isArray(detail)) return [];
  const out: string[] = [];
  for (const entry of detail) {
    if (typeof entry !== "object" || entry === null) continue;
    const row = entry as { loc?: unknown; msg?: unknown };
    const loc = Array.isArray(row.loc) ? row.loc.filter((p) => p !== "body").join(".") : "";
    const msg = typeof row.msg === "string" ? row.msg : "";
    if (msg) out.push(loc ? `${loc}: ${msg}` : msg);
  }
  return out.slice(0, 6);
}

export function toWfError(err: unknown, fallback: string): WfError {
  if (err instanceof ApiError) {
    return {
      kind: classifyStatus(err.status),
      status: err.status,
      message: err.message || fallback,
      code: err.code,
      fields: extractFieldErrors(err.detail),
    };
  }
  return {
    kind: "network",
    status: 0,
    message: err instanceof Error ? err.message : fallback,
  };
}

const TITLES: Record<WfErrorKind, string> = {
  unauthenticated: "Nicht angemeldet (401)",
  forbidden: "Keine Berechtigung (403)",
  admin_required: "Admin-Session erforderlich (503)",
  not_found: "Nicht gefunden (404)",
  validation: "Eingabe abgelehnt (400/422)",
  conflict: "Zustandskonflikt (409)",
  network: "Verbindungsfehler",
  unknown: "Unerwarteter Fehler",
};

const HINTS: Record<WfErrorKind, string> = {
  unauthenticated: "Anmelden und die Ansicht neu laden.",
  forbidden:
    "Die Rolle „Viewer“ ist schreibgeschützt: Workflows starten und ändern ist Administratoren vorbehalten.",
  admin_required:
    "Alle Routen dieser Ansicht prüfen die Admin-Rolle serverseitig (require_admin_or_503). Mit einer Admin-Session neu laden.",
  not_found:
    "Der Datensatz existiert nicht mehr. Bei Vorlagen heißt 404 auch: eingebaute Templates lassen sich nicht löschen.",
  validation: "Der Server hat die Felder abgelehnt — die betroffenen Werte prüfen.",
  conflict:
    "Der Run ist nicht im erwarteten Zustand (z. B. nicht SUSPENDED) oder ein anderer Worker hält den Claim.",
  network: "Der Server ist nicht erreichbar oder die Anfrage wurde abgebrochen.",
  unknown: "",
};

export function errorTitle(kind: WfErrorKind): string {
  return TITLES[kind];
}

export function errorHint(kind: WfErrorKind): string {
  return HINTS[kind];
}

/**
 * Banner palette per kind. The permission walls (401/403/503) deliberately use
 * `warning`, not `danger`, so an RBAC block never reads like a broken backend.
 */
export type WfTone = "danger" | "warning" | "info" | "success";

const TONES: Record<WfErrorKind, WfTone> = {
  unauthenticated: "warning",
  forbidden: "warning",
  admin_required: "warning",
  not_found: "info",
  validation: "danger",
  conflict: "warning",
  network: "danger",
  unknown: "danger",
};

export function errorTone(kind: WfErrorKind): WfTone {
  return TONES[kind];
}
