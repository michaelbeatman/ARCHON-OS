import type { I18nParams } from "@/lib/i18n";
import { ApiError, type ApprovalRequestStatus } from "@/lib/api";

export const APPROVALS_API = "/api/operations/approvals";

/** Delegation is always read/written for the verified session actor. */
export const DELEGATION_USER_ID = "admin";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Delegation substitutes (options the legacy view offered)                   */
/* -------------------------------------------------------------------------- */

export interface SubstituteOption {
  id: string;
  name: string;
}

export const SUBSTITUTE_OPTIONS: ReadonlyArray<SubstituteOption> = [
  { id: "katharina", name: "Katharina Völk (QM)" },
  { id: "robert", name: "Robert (CEO)" },
  { id: "eva", name: "Eva (Operations)" },
];

/** Änderungen, die den Freigabeschutz verringern, werden nachgefragt. */
export function isCriticalPolicyChange(policyKey: string, newValue: string): boolean {
  const norm = newValue.trim().toLowerCase();
  if (policyKey === "email_require_approval" && norm === "false") return true;
  if (policyKey === "system_require_approval_keys" && norm === "false") return true;
  if (policyKey === "system_emergency_bypass" && norm === "true") return true;
  return false;
}

/* -------------------------------------------------------------------------- */
/* Request status presentation                                                */
/* -------------------------------------------------------------------------- */

export const PENDING_STATUSES = new Set<string>(["pending", "first_approved", "escalated", "escalated_blocked"]);
export function isPendingStatus(status: ApprovalRequestStatus | undefined): boolean {
  return PENDING_STATUSES.has(String(status ?? ""));
}

export function requestStatusLabel(status: ApprovalRequestStatus | undefined): string {
  switch (status) {
    case "approved":
      return "Freigegeben";
    case "auto_approved":
      return "Auto-Freigegeben";
    case "escalated":
      return "Eskaliert (>24h)";
    case "escalated_blocked":
      return "Überfällig, kein Stellvertreter";
    case "first_approved":
      return "1. Freigabe erteilt (4-Augen)";
    case "rejected":
      return "Abgelehnt";
    case "pending":
      return "Ausstehend";
    default:
      return String(status ?? "—");
  }
}

/* -------------------------------------------------------------------------- */
/* Error classification                                                       */
/* -------------------------------------------------------------------------- */

export type ApprovalErrorKind = "passkey" | "four_eyes" | "forbidden" | "session" | "generic";

export interface ApprovalError {
  kind: ApprovalErrorKind;
  message: string;
  status?: number;
  code?: string;
}

/**
 * The router returns 403 for three very different situations, and the operator
 * needs a different next step for each:
 *  - `approvals_proposal_four_eyes_violation` / creator==approver → second person
 *  - passkey / step-up requirement → authenticate again
 *  - 503 → no admin session (the RBAC guard answers 503, not 401)
 */
export function classifyError(err: unknown): ApprovalError {
  if (err instanceof ApiError) {
    const raw = `${err.message} ${typeof err.code === "string" ? err.code : ""}`.toLowerCase();
    if (raw.includes("passkey") || raw.includes("passwort") || raw.includes("step-up")) {
      return { kind: "passkey", message: err.message, status: err.status, code: err.code };
    }
    if (raw.includes("vier-augen") || raw.includes("four-eyes") || raw.includes("ersteller")) {
      return { kind: "four_eyes", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 403) {
      return { kind: "forbidden", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 503 || err.status === 401) {
      return { kind: "session", message: err.message, status: err.status, code: err.code };
    }
    return { kind: "generic", message: err.message, status: err.status, code: err.code };
  }
  if (err instanceof Error) return { kind: "generic", message: err.message };
  return { kind: "generic", message: String(err) };
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

export function formatAmount(amount?: number, currency?: string): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return `${n.toFixed(2)} ${currency || "EUR"}`;
}

export function shortHash(hash?: string | null, length = 10): string {
  if (!hash) return "—";
  return hash.length > length ? `${hash.slice(0, length)}…` : hash;
}

