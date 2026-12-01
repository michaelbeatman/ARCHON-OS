import { ApiError } from "@/lib/api";
import type { TFn } from "@/views/research/shared";

export type ResearchErrorKind =
  | "forbidden"
  | "session"
  | "not_found"
  | "bad_request"
  | "network"
  | "server";

export interface ResearchError {
  kind: ResearchErrorKind;
  message: string;
  status?: number;
  /** Machine code from the router, e.g. `research_query_empty`. */
  code?: string;
}

/** Reads the `{code, params}` detail shape the research router raises. */
function extractCode(error: ApiError): string | undefined {
  const detail = error.detail;
  if (detail && typeof detail === "object" && "code" in detail) {
    const code = (detail as { code?: unknown }).code;
    if (typeof code === "string" && code) return code;
  }
  return undefined;
}

export function classifyError(error: unknown): ResearchError {
  if (error instanceof ApiError) {
    const status = error.status;
    const code = extractCode(error);
    const kind: ResearchErrorKind =
      status === 403
        ? "forbidden"
        : status === 503 || status === 401
          ? "session"
          : status === 404
            ? "not_found"
            : status === 400 || status === 422
              ? "bad_request"
              : "server";
    return { kind, status, code, message: error.message || `HTTP ${status}` };
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return { kind: "network", message: "timeout" };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { kind: "network", message };
}

export function errorHint(kind: ResearchErrorKind, t: TFn): string {
  switch (kind) {
    case "forbidden":
      return t(
        "ui.research_lab.err_forbidden_hint",
        "Der Betrachter-Modus darf keine Recherche starten. Dafür wird eine Operator- oder Admin-Session benötigt.",
      );
    case "session":
      return t(
        "ui.research_lab.err_session_hint",
        "Keine gültige Admin-Session — bitte neu anmelden.",
      );
    case "not_found":
      return t(
        "ui.research_lab.err_not_found_hint",
        "Das Dossier liegt nicht mehr im Workspace-Archiv (research/).",
      );
    case "bad_request":
      return t(
        "ui.research_lab.err_bad_request_hint",
        "Die Anfrage wurde vom Server abgelehnt. Prüfe Forschungsfrage, Profil und Engine-Auswahl.",
      );
    case "network":
      return t(
        "ui.research_lab.err_network_hint",
        "Keine Verbindung zum Backend. Läuft der Archon-Kern?",
      );
    default:
      return t(
        "ui.research_lab.err_server_hint",
        "Der Recherche-Lauf ist serverseitig fehlgeschlagen. Details stehen in den Logs.",
      );
  }
}
