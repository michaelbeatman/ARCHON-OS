import { ApiError } from "@/lib/api";

export interface ActionError {
  status: number;
  message: string;
  /** Machine-readable backend code, e.g. `brain_upload_too_large`. */
  code?: string;
  /** Present on HTTP 413: the byte ceiling the backend enforces. */
  maxBytes?: number;
}

/**
 * Normalises any thrown value into an `ActionError`.
 *
 * `ApiError.detail` is typed `unknown` on purpose — the library endpoints return
 * either a plain string or a `{ code, max_bytes, ... }` object, so both shapes
 * are unwrapped here instead of at every call site.
 */
export function describeError(error: unknown): ActionError {
  if (error instanceof ApiError) {
    const detail = error.detail;
    let message = error.message;
    let code = error.code;
    let maxBytes: number | undefined;

    if (typeof detail === "string" && detail.trim()) {
      message = detail;
    } else if (detail && typeof detail === "object") {
      const record = detail as Record<string, unknown>;
      if (typeof record.code === "string") code = record.code;
      if (typeof record.max_bytes === "number") maxBytes = record.max_bytes;
      if (typeof record.message === "string" && record.message.trim()) {
        message = record.message;
      } else if (typeof record.detail === "string" && record.detail.trim()) {
        message = record.detail;
      } else if (maxBytes !== undefined) {
        message = `Datei zu groß: das Limit liegt bei ${Math.round(maxBytes / (1024 * 1024))} MB.`;
      }
    }

    return { status: error.status, message, code, maxBytes };
  }

  if (error instanceof Error) {
    return { status: 0, message: error.message || "Unbekannter Fehler." };
  }
  return { status: 0, message: String(error) };
}

export function isAbort(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

/** Backend gates answer 503 for "admin session missing", not 401/403. */
export function isGateStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 503;
}

export function gateReason(status: number): string {
  if (status === 503) {
    return "Für diese Aktion ist eine Admin-Session nötig. Bitte im klassischen UI als Admin anmelden und die Seite neu laden.";
  }
  if (status === 403) {
    return "Der Pfad liegt außerhalb des erlaubten Vault-Bereichs, oder der Account hat nur Lesezugriff.";
  }
  return "Die Session ist abgelaufen. Bitte neu anmelden.";
}

/** Human label for the 413 case — kept in one place so every caller matches. */
export function payloadTooLargeReason(maxBytes: number | undefined): string {
  if (!maxBytes) return "Die Datei überschreitet die erlaubte Upload-Größe.";
  const mb = maxBytes / (1024 * 1024);
  return `Die Datei überschreitet das Upload-Limit von ${mb % 1 === 0 ? mb : mb.toFixed(1)} MB pro Datei.`;
}
