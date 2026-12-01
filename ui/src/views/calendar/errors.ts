/**
 * Fehler-Normalisierung des Operations-Kalenders.
 *
 * Die Kalender-Routen des Archon-Backends antworten mit einer eigenen
 * Statuscode-Semantik, die sich vom Kanban unterscheidet:
 *
 *   400 — Validierungsfehler aus der Domaenenschicht (`ValueError`), z. B.
 *         Ressourcen-Konflikt oder fehlender `ics_text`.
 *   403 — Schreibversuch eines Viewers (`forbid_viewer_writes` am Router).
 *   404 — Termin / Quelle / Buchungstyp nicht gefunden.
 *   422 — Pydantic-Ablehnung (Feldgrenzen, fehlende Pflichtfelder).
 *   502 — externer Sync fehlgeschlagen (Provider nicht erreichbar).
 *   503 — `require_admin_or_503`: Adminpflicht, NICHT "Server kaputt".
 *
 * 503 wird deshalb im UI als Hinweis (Warning), nicht als Fehler gezeigt.
 */

import { ApiError } from "@/lib/api";
import type { TFn } from "./shared";

export type CalendarErrorKind =
  | "session"
  | "forbidden"
  | "not_found"
  | "invalid"
  | "conflict"
  | "upstream"
  | "network"
  | "abort"
  | "unknown";

export interface CalendarError {
  kind: CalendarErrorKind;
  status: number;
  message: string;
  code?: string;
}

export function isAbort(error: unknown): boolean {
  if (error instanceof DOMException && error.name === "AbortError") return true;
  if (error instanceof Error && (error.name === "AbortError" || error.message === "Timeout")) return true;
  return false;
}

/**
 * Holt eine lesbare Meldung aus dem `detail`-Feld. Pydantic liefert bei 422
 * ein Array aus `{loc, msg, type}` — das wird zu "feld: meldung" verdichtet.
 */
export function unpackDetail(detail: unknown): string | undefined {
  if (typeof detail === "string" && detail.trim()) return detail.trim();

  if (Array.isArray(detail)) {
    const parts = detail
      .map((item) => {
        if (!item || typeof item !== "object") return undefined;
        const rec = item as { loc?: unknown; msg?: unknown };
        const msg = typeof rec.msg === "string" ? rec.msg : undefined;
        if (!msg) return undefined;
        const loc = Array.isArray(rec.loc) ? rec.loc.filter((x) => x !== "body").join(".") : "";
        return loc ? `${loc}: ${msg}` : msg;
      })
      .filter((part): part is string => Boolean(part));
    if (parts.length) return parts.join(" · ");
  }

  if (detail && typeof detail === "object") {
    const rec = detail as { message?: unknown; reason?: unknown };
    if (typeof rec.message === "string") return rec.message;
    if (typeof rec.reason === "string") return rec.reason;
  }
  return undefined;
}

export function kindForStatus(status: number): CalendarErrorKind {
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

export function toCalendarError(error: unknown): CalendarError {
  if (isAbort(error)) {
    return { kind: "abort", status: 0, message: "Abgebrochen" };
  }
  if (error instanceof ApiError) {
    const message =
      unpackDetail(error.detail) ?? (error.message || `HTTP ${error.status}`);
    return {
      kind: kindForStatus(error.status),
      status: error.status,
      message,
      code: error.code,
    };
  }
  if (error instanceof TypeError) {
    return { kind: "network", status: 0, message: error.message || "Netzwerk nicht erreichbar" };
  }
  if (error instanceof Error) {
    return { kind: "unknown", status: 0, message: error.message };
  }
  return { kind: "unknown", status: 0, message: String(error) };
}

/** Kurzer, handlungsleitender Titel je Fehlerart. */
export function errorTitle(error: CalendarError, t: TFn): string {
  switch (error.kind) {
    case "session":
      return t("view.calendar.err_admin_title", "Nur für Administratoren");
    case "forbidden":
      return t("view.calendar.err_forbidden_title", "Keine Berechtigung");
    case "not_found":
      return t("view.calendar.err_notfound_title", "Nicht gefunden");
    case "invalid":
      return t("view.calendar.err_invalid_title", "Eingabe ungültig");
    case "conflict":
      return t("view.calendar.err_conflict_title", "Konflikt");
    case "upstream":
      return t("view.calendar.err_upstream_title", "Externe Quelle antwortet nicht");
    case "network":
      return t("view.calendar.err_network_title", "Verbindung fehlgeschlagen");
    case "abort":
      return t("view.calendar.err_abort_title", "Abgebrochen");
    default:
      return t("view.calendar.err_unknown_title", "Unerwarteter Fehler");
  }
}

/**
 * Erklaerender Zusatz. Bei 503 ist die Ursache fast immer die fehlende
 * Adminrolle, nicht ein Serverausfall — das muss im Text stehen, sonst
 * sucht der Nutzer am falschen Ende.
 */
export function errorHint(error: CalendarError, t: TFn): string {
  switch (error.kind) {
    case "session":
      return t(
        "view.calendar.err_admin_hint",
        "Diese Aktion ist Administratoren vorbehalten. Lesen ist für alle Rollen möglich.",
      );
    case "forbidden":
      return t(
        "view.calendar.err_forbidden_hint",
        "Deine Rolle darf Termine lesen, aber nicht verändern.",
      );
    case "invalid":
      return t(
        "view.calendar.err_invalid_hint",
        "Prüfe Titel, Zeitraum und die Feldgrenzen (z. B. Dauer 15–240 Minuten).",
      );
    case "upstream":
      return t(
        "view.calendar.err_upstream_hint",
        "Der ICS-Feed oder OAuth-Anbieter war nicht erreichbar. Bestandsdaten bleiben erhalten.",
      );
    default:
      return "";
  }
}

/** 503/403 → Warning/Info, alles andere → Danger (Tonalitaet des Banners). */
export function errorTone(error: CalendarError): "danger" | "warning" | "info" {
  if (error.kind === "session") return "warning";
  if (error.kind === "forbidden") return "info";
  if (error.kind === "abort") return "info";
  return "danger";
}

export function isAdminGated(error: CalendarError | null): boolean {
  return error?.kind === "session";
}
