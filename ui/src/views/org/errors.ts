/**
 * Fehler-Normalisierung für die Operations-Übersicht.
 *
 * Wichtig für diese View: `require_admin_or_503()` antwortet mit **503**, wenn
 * die Admin-Rolle fehlt — nicht mit 403. Nur `forbid_viewer_writes` (Router-
 * Dependency) liefert 403. Beide Fälle sind Berechtigungs-, keine Systemfehler
 * und werden deshalb als Warnung bzw. Hinweis gerendert.
 */

import { ApiError } from "@/lib/api";
import type { TFn } from "./shared";

export type OrgErrorKind =
  | "session"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "upstream"
  | "network"
  | "abort"
  | "unknown";

export interface OrgError {
  kind: OrgErrorKind;
  status: number;
  message: string;
  code?: string;
}

/** Abort-Fehler dürfen nie als Nutzerfehler angezeigt werden. */
export function isAbort(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (typeof error === "object" && error !== null && (error as { name?: string }).name === "AbortError")
  );
}

/**
 * Pydantic-422-Antworten tragen ein Array aus `{loc, msg, type}`; eigene
 * `HTTPException`s tragen `{code, params}` oder einen reinen String. Beides
 * wird zu einer lesbaren Zeile zusammengezogen.
 */
export function unpackDetail(detail: unknown): { message: string; code?: string } {
  if (!detail) return { message: "" };
  if (typeof detail === "string") return { message: detail };

  if (Array.isArray(detail)) {
    const parts: string[] = [];
    for (const entry of detail) {
      if (typeof entry === "string") {
        parts.push(entry);
        continue;
      }
      if (typeof entry !== "object" || entry === null) continue;
      const item = entry as { loc?: unknown; msg?: unknown };
      const loc = Array.isArray(item.loc) ? item.loc.filter((p) => p !== "body").join(".") : "";
      const msg = typeof item.msg === "string" ? item.msg : "";
      if (loc && msg) parts.push(`${loc}: ${msg}`);
      else if (msg) parts.push(msg);
    }
    return { message: parts.join(" · ") };
  }

  if (typeof detail === "object") {
    const obj = detail as { code?: unknown; message?: unknown; reason?: unknown; params?: unknown };
    const code = typeof obj.code === "string" ? obj.code : undefined;
    const reason =
      typeof obj.reason === "string"
        ? obj.reason
        : typeof obj.message === "string"
          ? obj.message
          : "";
    if (reason) return { message: reason, code };
    if (code) return { message: code, code };
    try {
      return { message: JSON.stringify(obj), code };
    } catch {
      return { message: "", code };
    }
  }

  return { message: String(detail) };
}

/** HTTP-Status → Fehlerklasse. 503 ist hier ein Berechtigungsproblem. */
export function kindForStatus(status: number): OrgErrorKind {
  if (status === 0) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 503) return "session";
  if (status === 502 || status === 504) return "upstream";
  if (status === 400 || status === 413 || status === 422) return "invalid";
  return "unknown";
}

export function toOrgError(error: unknown): OrgError {
  if (isAbort(error)) {
    return { kind: "abort", status: 0, message: "" };
  }

  if (error instanceof ApiError) {
    const { message, code } = unpackDetail(error.detail);
    return {
      kind: kindForStatus(error.status),
      status: error.status,
      message: message || error.message,
      code: error.code ?? code,
    };
  }

  if (error instanceof Error) {
    return { kind: "network", status: 0, message: error.message };
  }

  return { kind: "unknown", status: 0, message: String(error ?? "") };
}

/** Kurzer Titel je Fehlerklasse; 503 wird ausdrücklich als Rechteproblem benannt. */
export function errorTitle(error: OrgError, t: TFn): string {
  switch (error.kind) {
    case "session":
      return error.status === 503
        ? t("ui.org.error_admin_required", "Admin-Rechte erforderlich")
        : t("ui.org.error_session", "Sitzung abgelaufen");
    case "forbidden":
      return t("ui.org.error_forbidden", "Nur-Lese-Zugriff");
    case "not_found":
      return t("ui.org.error_not_found", "Nicht gefunden");
    case "invalid":
      return t("ui.org.error_invalid", "Ungültige Eingabe");
    case "conflict":
      return t("ui.org.error_conflict", "Regelkonflikt");
    case "upstream":
      return t("ui.org.error_upstream", "Backend nicht erreichbar");
    case "network":
      return t("ui.org.error_network", "Netzwerkfehler");
    default:
      return t("ui.org.error_unknown", "Unerwarteter Fehler");
  }
}

/** Handlungshinweis — nennt bei 503 den konkreten Admin-Kontext. */
export function errorHint(error: OrgError, t: TFn): string | undefined {
  switch (error.kind) {
    case "session":
      return error.status === 503
        ? t(
            "ui.org.error_admin_hint",
            "Diese Aktion ist Admin-Sache (Organigramm, Budgets, Concurrency). Bitte mit einer Admin-Rolle anmelden.",
          )
        : t("ui.org.error_session_hint", "Bitte neu anmelden und die Ansicht erneut laden.");
    case "forbidden":
      return t(
        "ui.org.error_forbidden_hint",
        "Der Betrachter-Modus erlaubt keine Schreibzugriffe — die Ansicht bleibt lesbar.",
      );
    case "not_found":
      return t("ui.org.error_not_found_hint", "Der Datensatz existiert nicht mehr. Bitte aktualisieren.");
    case "invalid":
      return t("ui.org.error_invalid_hint", "Bitte die markierten Werte prüfen und erneut senden.");
    case "conflict":
      return t("ui.org.error_conflict_hint", "Der Server hat die Änderung abgelehnt (siehe Meldung).");
    case "upstream":
      return t("ui.org.error_upstream_hint", "Bitte in einigen Sekunden erneut versuchen.");
    case "network":
      return t("ui.org.error_network_hint", "Verbindung prüfen und erneut laden.");
    default:
      return undefined;
  }
}

/** Banner-Farbe: Berechtigungsfälle sind Hinweise, keine roten Fehler. */
export function errorTone(error: OrgError): "danger" | "warning" | "info" {
  if (error.kind === "session") return "warning";
  if (error.kind === "forbidden") return "info";
  if (error.kind === "abort") return "info";
  return "danger";
}

/** Admin-Gate-Fälle, die ein `GateBanner` statt eines Fehlerbanners verdienen. */
export function isAdminGated(error: OrgError | null | undefined): boolean {
  if (!error) return false;
  return error.kind === "session" || error.kind === "forbidden";
}

/** Verkettet Fehlermeldungen mehrerer paralleler Reads zu einer Zeile. */
export function mergeErrorMessages(errors: ReadonlyArray<OrgError>): string {
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const error of errors) {
    if (!error.message) continue;
    if (seen.has(error.message)) continue;
    seen.add(error.message);
    parts.push(error.message);
  }
  return parts.join(" · ");
}
