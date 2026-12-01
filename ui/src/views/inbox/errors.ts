import { ApiError } from "@/lib/api";

/** Normalises ApiError + raw 500 JSON bodies into one message. */
export function describeError(error: unknown): { status: number; message: string } {
  if (error instanceof ApiError) {
    const detail = error.detail;
    const detailText = typeof detail === "string" && detail.trim() ? detail.trim() : "";
    return {
      status: error.status,
      message: detailText || error.message || `HTTP ${error.status}`,
    };
  }
  if (error instanceof Error) return { status: 0, message: error.message };
  return { status: 0, message: String(error) };
}

export function isAbort(error: unknown): boolean {
  return error instanceof Error && (error.name === "AbortError" || error.message.includes("abort"));
}

/** 401/403/503 all mean "the gate closed" for admin-only inbox endpoints. */
export function isGateStatus(status: number): boolean {
  return status === 401 || status === 403 || status === 503;
}
