import { ApiError } from "@/lib/api";
import type { TFn } from "@/views/operations/shared";

/**
 * Fehler-Klassen des Kanban-Boards.
 *
 * Wichtig: Die Schreib-Routen sind admin-gated (`require_admin_or_503`), ein
 * Viewer bekommt also **503** — nicht 403. Das ist kein Ausfall, sondern eine
 * Berechtigungsaussage, und muss im UI anders aussehen als ein Server-Fehler.
 */
export type KanbanErrorKind =
  | "session"
  | "forbidden"
  | "not_approvable"
  | "decision_required"
  | "conflict"
  | "wip_exceeded"
  | "not_found"
  | "invalid"
  | "network"
  | "abort"
  | "unknown";

export interface KanbanError {
  kind: KanbanErrorKind;
  status: number;
  message: string;
  code?: string;
}

export function isAbort(error: unknown): boolean {
  if (error instanceof DOMException) return error.name === "AbortError";
  return error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError");
}

/** Zieht eine lesbare Meldung aus `detail`, das String oder Objekt sein darf. */
export function unpackDetail(detail: unknown): { message: string; code?: string } {
  if (typeof detail === "string" && detail.trim()) {
    return { message: detail.trim() };
  }
  if (detail && typeof detail === "object") {
    const record = detail as Record<string, unknown>;
    const code = typeof record.code === "string" ? record.code : undefined;
    // 409 vom Approve-Endpoint: {reason: "NOT_APPROVABLE", status, block_kind}
    const reason = typeof record.reason === "string" ? record.reason : undefined;
    const message =
      typeof record.message === "string"
        ? record.message
        : typeof record.detail === "string"
          ? record.detail
          : typeof record.reason === "string"
            ? record.reason
            : "";
    return { message: message.trim(), code: code ?? reason };
  }
  return { message: "" };
}

/**
 * `NOT_APPROVABLE` und `APPROVAL_RACE` kommen als 409 aus
 * `_approve_kanban_task_db` — sie sind kein Fehler des Clients, sondern eine
 * Zustandsaussage (der Task wartet nicht mehr auf Freigabe).
 */
function isApprovabilityCode(code?: string, message?: string): boolean {
  if (code === "NOT_APPROVABLE" || code === "APPROVAL_RACE") return true;
  const text = String(message ?? "");
  return /nicht.*freigebbar|not approvable|awaiting_approval|block_kind/i.test(text);
}

export function kindForStatus(status: number, code?: string, message?: string): KanbanErrorKind {
  if (status === 0) return "network";
  if (status === 409) {
    if (code === "decision_direct_patch_blocked") return "decision_required";
    return isApprovabilityCode(code, message) ? "not_approvable" : "conflict";
  }
  if (status === 503) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 400) return "invalid";
  if (status === 413 || status === 422) return "invalid";
  return "unknown";
}

/** Normalisiert alles Wurf-faehige auf `KanbanError` (oder `null` bei Abbruch). */
export function describeError(error: unknown): KanbanError | null {
  if (isAbort(error)) return null;
  if (error instanceof ApiError) {
    const { message, code } = unpackDetail(error.detail);
    const fallback = message || error.message || `HTTP ${error.status}`;
    return {
      kind: kindForStatus(error.status, code, fallback),
      status: error.status,
      message: fallback,
      code,
    };
  }
  const text = error instanceof Error ? error.message : String(error ?? "");
  return { kind: "unknown", status: 0, message: text || "Unbekannter Fehler" };
}

/** Headline plus Handlungshinweis — bewusst zwei Ebenen. */
export interface ErrorCopy {
  title: string;
  hint: string;
}

export function errorCopy(error: KanbanError, t: TFn): ErrorCopy {
  switch (error.kind) {
    case "session":
      return {
        title: t("view.operations.err_session", "Nur für Administratoren"),
        hint: t(
          "view.operations.err_session_hint",
          "Das Board ist lesbar, Änderungen brauchen eine Admin-Sitzung. Bitte neu anmelden.",
        ),
      };
    case "forbidden":
      return {
        title: t("view.operations.err_forbidden", "Aktion nicht erlaubt"),
        hint: t(
          "view.operations.err_forbidden_hint",
          "Diese Aktion ist für dein Konto gesperrt (RBAC oder Vier-Augen-Prinzip).",
        ),
      };
    case "not_approvable":
      return {
        title: t("view.operations.err_not_approvable", "Nicht freigebbar"),
        hint: t(
          "view.operations.err_not_approvable_hint",
          "Der Task wartet nicht mehr auf Autonomie-Freigabe. Bitte Board neu laden.",
        ),
      };
    case "decision_required":
      return {
        title: t("view.operations.err_decision", "Diese Karte braucht deine Entscheidung"),
        hint: t(
          "view.operations.err_decision_hint",
          "Öffne die Karte und klicke unten im Kasten auf „Freigeben“ oder „Ablehnen“. Verschieben reicht nicht.",
        ),
      };
    case "conflict":
      return {
        title: t("view.operations.err_conflict", "Im Moment nicht möglich"),
        hint: t("view.operations.err_conflict_hint", "Der Grund steht in der Meldung unten."),
      };
    case "wip_exceeded":
      return {
        title: t("view.operations.err_wip", "WIP-Limit überschritten"),
        hint: t("view.operations.err_wip_hint", "Erhöhe das Limit oder verschiebe zuerst eine Karte weiter."),
      };
    case "not_found":
      return {
        title: t("view.operations.err_not_found", "Nicht gefunden"),
        hint: t("view.operations.err_not_found_hint", "Der Task existiert nicht mehr oder wurde archiviert."),
      };
    case "invalid":
      return {
        title: t("view.operations.err_invalid", "Eingabe abgelehnt"),
        hint: t("view.operations.err_invalid_hint", "Bitte die Eingaben prüfen und erneut senden."),
      };
    case "network":
      return {
        title: t("view.operations.err_network", "Keine Verbindung"),
        hint: t("view.operations.err_network_hint", "Der Server ist nicht erreichbar. Bitte erneut versuchen."),
      };
    default:
      return {
        title: t("view.operations.err_unknown", "Unerwarteter Fehler"),
        hint: t("view.operations.err_unknown_hint", "Details siehe Meldung unten."),
      };
  }
}

/**
 * Status-Wechsel, die das Backend ablehnt, weil der Task aktuell nicht
 * genehmigt werden kann (`block_kind != 'approval'`).
 */
export function isNotApprovable(error: KanbanError): boolean {
  return error.kind === "not_approvable";
}
