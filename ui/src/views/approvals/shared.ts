import type { I18nParams } from "@/lib/i18n";
import type { BadgeTone } from "@/components/ui";
import { ApiError, type ApprovalRequestStatus } from "@/lib/api";

export const APPROVALS_API = "/api/operations/approvals";

/** Delegation is always read/written for the verified session actor. */
export const DELEGATION_USER_ID = "admin";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Domain tabs (mirrors `currentApprovalsTab` in the legacy controller)       */
/* -------------------------------------------------------------------------- */

export type ApprovalDomainTab = "finance" | "email" | "system";

export interface DomainTabDef {
  id: ApprovalDomainTab;
  /** `domain` column value used to filter `/policies`. */
  domain: string;
  labelKey: string;
  labelFallback: string;
  titleKey: string;
  titleFallback: string;
  cardTitleKey: string;
  cardTitleFallback: string;
  cardDescKey: string;
  cardDescFallback: string;
  statusKey: string;
  statusFallback: string;
}

export const DOMAIN_TABS: ReadonlyArray<DomainTabDef> = [
  {
    id: "finance",
    domain: "finance",
    labelKey: "view.approval_policies.tab_finance",
    labelFallback: "Finanzen",
    titleKey: "view.approval_policies.tab_finance_title",
    titleFallback: "Finanzen & Belegschwellen",
    cardTitleKey: "view.approval_policies.finance_card_title",
    cardTitleFallback: "Finanz-Schwellenwerte & Freigabestufen",
    cardDescKey: "view.approval_policies.finance_card_desc",
    cardDescFallback: "Betragsgrenzen für Eingangsbelege, Ausgangsrechnungen und Überweisungen",
    statusKey: "view.approval_policies.gobd_active",
    statusFallback: "GoBD Aktiv",
  },
  {
    id: "email",
    domain: "email",
    labelKey: "view.approval_policies.tab_email",
    labelFallback: "E-Mail",
    titleKey: "view.approval_policies.tab_email_title",
    titleFallback: "Kommunikation & E-Mails",
    cardTitleKey: "view.approval_policies.email_card_title",
    cardTitleFallback: "E-Mail-Freigaben & Versandrichtlinien",
    cardDescKey: "view.approval_policies.email_card_desc",
    cardDescFallback: "Steuerung der KI-Antwortentwürfe und Whitelists",
    statusKey: "view.approval_policies.queue_active",
    statusFallback: "Queue Aktiv",
  },
  {
    id: "system",
    domain: "system",
    labelKey: "view.approval_policies.tab_system",
    labelFallback: "System & IT",
    titleKey: "view.approval_policies.tab_system_title",
    titleFallback: "System, API-Keys & Deployments",
    cardTitleKey: "view.approval_policies.system_card_title",
    cardTitleFallback: "System- & Sicherheits-Policies",
    cardDescKey: "view.approval_policies.system_card_desc",
    cardDescFallback: "Freigaberegeln für API-Keys, Scopes & Notfall-Overrides",
    statusKey: "view.approval_policies.rbac_safe",
    statusFallback: "RBAC Safe",
  },
];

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

/* -------------------------------------------------------------------------- */
/* Policy presentation                                                        */
/* -------------------------------------------------------------------------- */

/**
 * Field labels/descriptions the locale ships for the finance, email and system
 * cards. Anything not listed falls back to the row's own `label`/`description`
 * from the database, so newly seeded policies stay visible.
 */
interface PolicyCopy {
  labelKey?: string;
  labelFallback?: string;
  descKey?: string;
  descFallback?: string;
}

const POLICY_COPY: Record<string, PolicyCopy> = {
  finance_auto_approval_max: {
    labelKey: "view.approval_policies.finance_auto_label",
    labelFallback: "Auto-Freigabe Höchstgrenze (EUR)",
    descKey: "view.approval_policies.finance_auto_desc",
    descFallback: "Beträge unter dieser Schwelle werden ohne manuelle Prüfung direkt verbucht.",
  },
  finance_four_eyes_min: {
    labelKey: "view.approval_policies.finance_four_eyes_label",
    labelFallback: "4-Augen-Prüfung Mindestbetrag (EUR)",
    descKey: "view.approval_policies.finance_four_eyes_desc",
    descFallback:
      "Ab diesem Betrag sind zwei unabhängige Freigaben (z. B. Initiator + Controller) zwingend erforderlich.",
  },
  finance_timeout_hours: {
    labelKey: "view.approval_policies.finance_timeout_label",
    labelFallback: "Eskalationsfrist ohne Rückmeldung (Stunden)",
    descKey: "view.approval_policies.finance_timeout_desc",
    descFallback:
      "Nach dieser Frist eskaliert der Eintrag mit Alarm-Push an den Admin oder die definierte Urlaubsvertretung.",
  },
  email_require_approval: {
    labelKey: "view.approval_policies.email_require_label",
    labelFallback: "Freigabepflicht für externe E-Mail-Entwürfe",
    descKey: "view.approval_policies.email_require_desc",
    descFallback: "Verlangt manuelle 1-Klick-Freigabe in der Inbox vor dem SMTP-Versand.",
  },
  email_timeout_hours: {
    labelKey: "view.approval_policies.email_timeout_label",
    labelFallback: "E-Mail-Eskalationsfrist (Stunden)",
    descKey: "view.approval_policies.email_timeout_desc",
    descFallback: "Frist bis zur Erinnerung für unbeantwortete E-Mails.",
  },
  email_whitelist_domains: {
    labelKey: "view.approval_policies.email_whitelist_label",
    labelFallback: "Whitelist für internen Direktversand",
    descKey: "view.approval_policies.email_whitelist_desc",
    descFallback: "Kommagetrennte Liste vertrauenswürdiger Domains.",
  },
  system_require_approval_keys: {
    labelKey: "view.approval_policies.system_keys_label",
    labelFallback: "Bestätigung für neue API-Keys mit Schreibrechten",
    descKey: "view.approval_policies.system_keys_desc",
    descFallback: "Verhindert die ungeprüfte Ausgabe von Administrator- und Kanban-Write Tokens.",
  },
  system_emergency_bypass: {
    labelKey: "view.approval_policies.bypass_label",
    labelFallback: "Notfall-Bypass (Emergency Override)",
    descKey: "view.approval_policies.bypass_desc",
    descFallback: "Nur bei Totalausfall externer Validatoren aktivieren. Löst sofortigen Audit-Alarm aus.",
  },
};

export function policyLabel(policyKey: string, fallback: string | null | undefined, t: TFn): string {
  const copy = POLICY_COPY[policyKey];
  if (copy?.labelKey) return t(copy.labelKey, copy.labelFallback ?? policyKey);
  return fallback || policyKey;
}

export function policyDescription(
  policyKey: string,
  fallback: string | null | undefined,
  t: TFn,
): string {
  const copy = POLICY_COPY[policyKey];
  if (copy?.descKey) return t(copy.descKey, copy.descFallback ?? "");
  return fallback || "";
}

export type PolicyKind = "amount" | "hours" | "boolean" | "text";

export function policyKind(policyKey: string, value: string | undefined): PolicyKind {
  const v = String(value ?? "").trim().toLowerCase();
  if (v === "true" || v === "false") return "boolean";
  if (policyKey.endsWith("_hours") || policyKey.includes("timeout")) return "hours";
  if (policyKey.includes("_max") || policyKey.includes("_min")) return "amount";
  return "text";
}

/** Mirrors the legacy `val-*` display: `49.99 €`, `24 h`, otherwise raw. */
export function formatPolicyValue(policyKey: string, value: string | undefined): string {
  const raw = String(value ?? "");
  if (!raw) return "—";
  const kind = policyKind(policyKey, raw);
  if (kind === "amount") {
    const n = Number(raw);
    return Number.isFinite(n) ? `${n.toFixed(2)} €` : raw;
  }
  if (kind === "hours") return `${raw} h`;
  if (kind === "boolean") return raw === "true" ? "true" : "false";
  return raw;
}

/**
 * Guardrails that the legacy controller wrapped in a `confirm()`. Changing these
 * weakens a security rail, so the new view asks for an explicit acknowledgement.
 */
export function isCriticalPolicyChange(policyKey: string, newValue: string): boolean {
  const norm = newValue.trim().toLowerCase();
  if (policyKey === "email_require_approval" && norm === "false") return true;
  if (policyKey === "system_require_approval_keys" && norm === "false") return true;
  if (policyKey === "system_emergency_bypass" && norm === "true") return true;
  return false;
}

/**
 * Booleans get a 2-option select instead of a text field. The locale ships the
 * operator-facing wording per policy, so each row is described in domain terms.
 */
export interface BooleanChoiceCopy {
  trueKey: string;
  trueFallback: string;
  falseKey: string;
  falseFallback: string;
}

const BOOLEAN_CHOICES: Record<string, BooleanChoiceCopy> = {
  email_require_approval: {
    trueKey: "view.approval_policies.opt_enabled_check_all",
    trueFallback: "Aktiviert (Alle externen Mails prüfen)",
    falseKey: "view.approval_policies.opt_disabled_auto",
    falseFallback: "Deaktiviert (Auto-Versand)",
  },
  system_require_approval_keys: {
    trueKey: "view.approval_policies.opt_require_confirm",
    trueFallback: "Zwingende Bestätigung erforderlich",
    falseKey: "view.approval_policies.opt_allow_direct",
    falseFallback: "Direkte Erstellung erlauben",
  },
  system_emergency_bypass: {
    trueKey: "view.approval_policies.opt_bypass_active",
    trueFallback: "Notfall-Bypass (Aktiviert - Achtung!)",
    falseKey: "view.approval_policies.opt_normal_operation",
    falseFallback: "Normalbetrieb (Bypass Inaktiv)",
  },
};

export const DEFAULT_BOOLEAN_CHOICES: BooleanChoiceCopy = {
  trueKey: "view.approval_policies.opt_bool_true",
  trueFallback: "Aktiviert (true)",
  falseKey: "view.approval_policies.opt_bool_false",
  falseFallback: "Deaktiviert (false)",
};

export function booleanChoices(policyKey: string): BooleanChoiceCopy {
  return BOOLEAN_CHOICES[policyKey] ?? DEFAULT_BOOLEAN_CHOICES;
}

/* -------------------------------------------------------------------------- */
/* Request status presentation                                                */
/* -------------------------------------------------------------------------- */

export const PENDING_STATUSES = new Set<string>(["pending", "first_approved", "escalated", "escalated_blocked"]);
export function isPendingStatus(status: ApprovalRequestStatus | undefined): boolean {
  return PENDING_STATUSES.has(String(status ?? ""));
}

export function requestStatusTone(status: ApprovalRequestStatus | undefined): BadgeTone {
  switch (status) {
    case "approved":
    case "auto_approved":
      return "success";
    case "escalated":
    case "escalated_blocked":
      return "danger";
    case "first_approved":
      return "warning";
    case "rejected":
      return "neutral";
    case "pending":
      return "info";
    default:
      return "neutral";
  }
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

/** Short actionable hint shown next to an error banner. */
export function errorHint(kind: ApprovalErrorKind, t: TFn): string {
  switch (kind) {
    case "passkey":
      return t(
        "view.approval_policies.err_hint_passkey",
        "Passkey-Bestätigung erforderlich: bitte erneut anmelden und die Freigabe wiederholen.",
      );
    case "four_eyes":
      return t(
        "view.approval_policies.err_hint_four_eyes",
        "Vier-Augen-Prinzip: Ersteller und Genehmiger müssen verschiedene Personen sein.",
      );
    case "forbidden":
      return t(
        "view.approval_policies.err_hint_forbidden",
        "Fehlende Berechtigung: Freigaben erfordern eine verifizierte Admin-Session.",
      );
    case "session":
      return t(
        "view.approval_policies.err_hint_session",
        "Sitzung abgelaufen oder nicht verifiziert — bitte neu anmelden.",
      );
    default:
      return "";
  }
}

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

export function formatAmount(amount?: number, currency?: string): string {
  const n = Number(amount ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return `${n.toFixed(2)} ${currency || "EUR"}`;
}

export function formatClock(iso?: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso).slice(11, 19) || "—";
  return date.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function shortHash(hash?: string | null, length = 10): string {
  if (!hash) return "—";
  return hash.length > length ? `${hash.slice(0, length)}…` : hash;
}

/** `1. Freigabe` already granted? Controls the four-eyes hint in the table. */
export function needsSecondApproval(status: ApprovalRequestStatus | undefined): boolean {
  return status === "first_approved";
}
