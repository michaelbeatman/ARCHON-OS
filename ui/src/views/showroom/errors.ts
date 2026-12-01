import { ApiError } from "@/lib/api";

export interface ActionError {
  status: number;
  message: string;
}

/** Normalises ApiError (with FastAPI `detail`) into one readable message. */
export function describeError(error: unknown): ActionError {
  if (error instanceof ApiError) {
    const detail = error.detail;
    let text = "";
    if (typeof detail === "string" && detail.trim()) text = detail.trim();
    else if (detail && typeof detail === "object") {
      const nested = detail as { message?: unknown; detail?: unknown };
      if (typeof nested.message === "string") text = nested.message;
      else if (typeof nested.detail === "string") text = nested.detail;
    }
    return { status: error.status, message: text || error.message || `HTTP ${error.status}` };
  }
  if (error instanceof Error) return { status: 0, message: error.message };
  return { status: 0, message: String(error) };
}

export function isAbort(error: unknown): boolean {
  return (
    error instanceof Error && (error.name === "AbortError" || error.message.includes("abort"))
  );
}

/** 401/403/503 all mean the admin gate closed on a gated showroom endpoint. */
export function isGateStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 503;
}

/** Backend explanations for the closed-gate cases, mirrored 1:1. */
export function gateReason(status: number): string {
  if (status === 503) {
    return "Diese Aktion ist nur mit Admin-Session erlaubt — der Server antwortet ohne Admin-Rechte mit 503.";
  }
  if (status === 403) {
    return "Zugriff verweigert: Der Pfad liegt außerhalb der Vault-Wurzel, oder diese Session hat nur Viewer-Rechte.";
  }
  if (status === 401) return "Keine gültige Anmeldung (401). Bitte erneut einloggen.";
  return "";
}
