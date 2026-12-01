/* Chat error normalisation — maps transport facts to one renderable shape. */

import { ApiError } from "@/lib/api";

export type ChatErrorKind =
  | "session" // 401 — not signed in
  | "forbidden" // 403 — viewer role, router-level write guard
  | "admin" // 503 — admin role missing (`require_admin_or_503`)
  | "too_large" // 413 — upload over ARCHON_MAX_CHAT_UPLOAD_BYTES
  | "rate_limit" // 429
  | "invalid" // 400 / 422 — e.g. `chat_title_empty`, `chat_message_empty`
  | "egress" // SSE error: "[Zero-Egress Hard-Block] …"
  | "sanitizer" // SSE: "[PROMPT-INJECTION-GUARD] …"
  | "provider" // SSE error from the upstream LLM
  | "network" // fetch threw before headers
  | "abort" // caller aborted
  | "unavailable" // 502 / 504
  | "unknown";

export interface ChatError {
  kind: ChatErrorKind;
  status: number;
  /** Best-effort message. Never a raw stack or secret. */
  message: string;
  /** Server-supplied code (`chat_title_empty`, …) when present. */
  code?: string;
}

/** `true` when the caller aborted — callers must not render these as errors. */
export function isAbort(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object" && error !== null) {
    const name = (error as { name?: string }).name;
    if (name === "AbortError") return true;
    const kind = (error as { kind?: string }).kind;
    if (kind === "abort") return true;
  }
  return false;
}

/**
 * Flattens a FastAPI `detail` payload. Pydantic 422 bodies arrive as an array
 * of `{loc, msg, type}`; the chat router uses `{code, params}` objects.
 */
export function unpackDetail(detail: unknown): { message?: string; code?: string } {
  if (typeof detail === "string") {
    const trimmed = detail.trim();
    return trimmed ? { message: trimmed } : {};
  }
  if (Array.isArray(detail)) {
    const parts: string[] = [];
    for (const entry of detail) {
      if (!entry || typeof entry !== "object") continue;
      const row = entry as { loc?: unknown; msg?: unknown };
      const field = Array.isArray(row.loc) ? row.loc.slice(-1)[0] : undefined;
      const msg = typeof row.msg === "string" ? row.msg : "";
      if (!msg) continue;
      parts.push(field ? `${String(field)}: ${msg}` : msg);
    }
    return parts.length ? { message: parts.join(" · ") } : {};
  }
  if (detail && typeof detail === "object") {
    const obj = detail as { code?: unknown; params?: unknown; message?: unknown; error?: unknown };
    const code = typeof obj.code === "string" ? obj.code : undefined;
    const raw = typeof obj.message === "string" ? obj.message : typeof obj.error === "string" ? obj.error : "";
    return { message: raw.trim() || undefined, code };
  }
  return {};
}

function kindForStatus(status: number): ChatErrorKind {
  if (status === 0) return "network";
  if (status === 401) return "session";
  if (status === 403) return "forbidden";
  if (status === 404) return "unknown";
  if (status === 413) return "too_large";
  if (status === 429) return "rate_limit";
  if (status === 400 || status === 422) return "invalid";
  if (status === 502 || status === 504) return "unavailable";
  // `require_admin_or_503()` answers 503 when the admin role is missing. It is
  // *not* a 403: the request was rejected for lack of privilege, not for role.
  if (status === 503) return "admin";
  return "unknown";
}

/** Classifies an SSE `error` frame by its leading marker. */
export function kindForStreamError(text: string): ChatErrorKind {
  const head = text.trimStart().toLowerCase();
  if (head.includes("zero-egress") || head.includes("zero_egress") || head.includes("egress")) return "egress";
  if (head.includes("prompt-injection") || head.includes("injection-guard") || head.includes("sanitizer")) {
    return "sanitizer";
  }
  if (head.includes("token guard") || head.includes("budget")) return "rate_limit";
  return "provider";
}

/** Normalises anything thrown by the transport into a `ChatError`. */
export function toChatError(error: unknown): ChatError {
  if (error instanceof ApiError) {
    const unpacked = unpackDetail(error.detail);
    return {
      kind: kindForStatus(error.status),
      status: error.status,
      message: unpacked.message || error.message,
      code: unpacked.code || error.code,
    };
  }
  if (isAbort(error)) {
    return { kind: "abort", status: 0, message: "aborted" };
  }
  if (error && typeof error === "object") {
    const direct = error as Partial<ChatError>;
    if (typeof direct.kind === "string") {
      return {
        kind: direct.kind,
        status: typeof direct.status === "number" ? direct.status : 0,
        message: typeof direct.message === "string" ? direct.message : "unbekannt",
        code: direct.code,
      };
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? "");
  return {
    kind: /failed to fetch|networkerror|load failed/i.test(message) ? "network" : "unknown",
    status: 0,
    message: message.trim() || "Unbekannter Fehler",
  };
}

/* -------------------------------------------------------------------------- *
 * Presentation mapping
 * -------------------------------------------------------------------------- */

export type ChatBannerTone = "danger" | "warning" | "info";

/** Tone per kind: admin/permission gaps are *not* red — they are not bugs. */
export function errorTone(kind: ChatErrorKind): ChatBannerTone {
  if (kind === "abort") return "info";
  if (kind === "admin" || kind === "forbidden" || kind === "session") return "warning";
  if (kind === "rate_limit" || kind === "unavailable" || kind === "network") return "warning";
  return "danger";
}

/** Short headline, independent of the concrete HTTP message. */
export function errorTitle(kind: ChatErrorKind): string {
  switch (kind) {
    case "session":
      return "Sitzung abgelaufen";
    case "forbidden":
      return "Schreibzugriff gesperrt";
    case "admin":
      return "Admin-Rechte erforderlich";
    case "too_large":
      return "Datei zu groß";
    case "rate_limit":
      return "Limit erreicht";
    case "invalid":
      return "Eingabe ungültig";
    case "egress":
      return "Zero-Egress-Block";
    case "sanitizer":
      return "Eingabe blockiert";
    case "provider":
      return "Provider-Fehler";
    case "network":
      return "Keine Verbindung";
    case "unavailable":
      return "Dienst nicht erreichbar";
    case "abort":
      return "Abgebrochen";
    default:
      return "Fehler";
  }
}

/** Actionable second line. Explains *why* it happened, not just that it did. */
export function errorHint(error: ChatError): string {
  switch (error.kind) {
    case "session":
      return "Bitte neu anmelden — Uploads und Session-Änderungen brauchen eine gültige Sitzung.";
    case "forbidden":
      return "Der Betrachter-Modus erlaubt keine Schreibzugriffe. Lesen und Streamen funktioniert weiterhin.";
    case "admin":
      return "Für Umbenennen und Datei-Upload wird die Admin-Rolle benötigt. Chatten ist ohne sie möglich.";
    case "too_large":
      return "Das Upload-Limit liegt standardmäßig bei 25 MB (ARCHON_MAX_CHAT_UPLOAD_BYTES).";
    case "rate_limit":
      return "Bitte kurz warten und erneut senden.";
    case "invalid":
      return error.code === "chat_title_empty"
        ? "Der Titel darf nicht leer sein."
        : error.code === "chat_message_empty"
          ? "Die Nachricht darf nicht leer sein."
          : "Bitte die Eingabe prüfen.";
    case "egress":
      return "Zero-Egress-Routing hat den Cloud-Aufruf blockiert. Lokales Modell wählen (Ollama/OmniRoute) — die Daten verlassen das System nicht.";
    case "sanitizer":
      return "Der Dual-LLM-Guard hat die Eingabe als Prompt-Injection eingestuft.";
    case "provider":
      return "Der Sprachmodell-Anbieter hat keinen gültigen Stream geliefert.";
    case "network":
      return "Netzwerk oder Proxy nicht erreichbar — Verbindung prüfen.";
    case "unavailable":
      return "Das Backend antwortet nicht rechtzeitig. Bitte erneut versuchen.";
    default:
      return "";
  }
}
