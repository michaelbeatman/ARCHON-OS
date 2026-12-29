/**
 * Core HTTP transport: error model, timeout bridge and the two fetch wrappers.
 * Every domain module in `ui/src/lib/api/` is a pure type layer -- the actual calls go
 * through `apiFetch` / `apiFetchBlob` from here.
 */

import { ensureTraceparent } from "../trace";

export interface ApiErrorDetail {
  code?: string;
  detail?: unknown;
  params?: Record<string, unknown>;
}


export class ApiError extends Error {
  readonly status: number;
  readonly url: string;
  readonly code?: string;
  readonly detail?: unknown;

  constructor(
    message: string,
    options: { status: number; url: string; code?: string; detail?: unknown },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.url = options.url;
    this.code = options.code;
    this.detail = options.detail;
  }
}


export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
}


function extractErrorInfo(payload: unknown, fallbackMessage: string): {
  message: string;
  code?: string;
  detail?: unknown;
} {
  if (typeof payload === "string" && payload.trim()) {
    return { message: payload.trim(), detail: payload };
  }
  if (payload && typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const detail = obj.detail ?? obj.error ?? obj.message;
    if (typeof detail === "string" && detail.trim()) {
      return {
        message: detail.trim(),
        code: typeof obj.code === "string" ? obj.code : undefined,
        detail,
      };
    }
    if (detail && typeof detail === "object") {
      const nested = detail as ApiErrorDetail;
      const msg =
        typeof nested.detail === "string"
          ? nested.detail
          : typeof nested.code === "string"
            ? nested.code
            : fallbackMessage;
      return {
        message: msg,
        code: typeof nested.code === "string" ? nested.code : undefined,
        detail,
      };
    }
  }
  return { message: fallbackMessage, detail: payload };
}


async function parseErrorResponse(res: Response, url: string): Promise<ApiError> {
  const fallback = `HTTP ${res.status} ${res.statusText || "Request failed"}`.trim();
  const contentType = res.headers.get("content-type") || "";
  let payload: unknown = null;
  try {
    if (contentType.includes("application/json")) {
      payload = await res.json();
    } else {
      const txt = await res.text();
      payload = txt.slice(0, 400);
    }
  } catch {
    payload = null;
  }
  const info = extractErrorInfo(payload, fallback);
  return new ApiError(info.message, {
    status: res.status,
    url,
    code: info.code,
    detail: info.detail,
  });
}


function createAbortSignal(
  externalSignal?: AbortSignal,
  timeoutMs?: number,
): { signal?: AbortSignal; cleanup: () => void } {
  if (!timeoutMs && !externalSignal) {
    return { signal: undefined, cleanup: () => {} };
  }
  if (!timeoutMs) {
    return { signal: externalSignal, cleanup: () => {} };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(new DOMException("Timeout", "AbortError")), timeoutMs);

  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      window.clearTimeout(timer);
      externalSignal?.removeEventListener("abort", onExternalAbort);
    },
  };
}


/**
 * Many callers pass `JSON.stringify(...)`. Without a header the browser labels
 * that text/plain, and the server rejects it with "Input should be a valid dictionary".
 */
function markJsonText(body: unknown, headers: Headers): void {
  if (typeof body === "string" && /^\s*[[{]/.test(body) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
}


export async function apiFetch<T>(url: string, options: ApiRequestOptions = {}): Promise<T> {
  const { body, headers, signal: externalSignal, timeoutMs, ...rest } = options;
  const { signal, cleanup } = createAbortSignal(externalSignal, timeoutMs);

  const finalHeaders = ensureTraceparent(new Headers(headers));
  let finalBody: BodyInit | undefined;

  if (body !== undefined && body !== null) {
    if (body instanceof FormData || body instanceof Blob || typeof body === "string") {
      finalBody = body;
      markJsonText(body, finalHeaders);
    } else {
      if (!finalHeaders.has("Content-Type")) {
        finalHeaders.set("Content-Type", "application/json");
      }
      finalBody = JSON.stringify(body);
    }
  }

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body: finalBody,
      credentials: "include",
      signal,
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, url);
    }

    if (res.status === 204) {
      return undefined as T;
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      return (await res.json()) as T;
    }
    return (await res.text()) as unknown as T;
  } finally {
    cleanup();
  }
}


export async function apiFetchBlob(url: string, options: ApiRequestOptions = {}): Promise<Blob> {
  const { body, headers, signal: externalSignal, timeoutMs, ...rest } = options;
  const { signal, cleanup } = createAbortSignal(externalSignal, timeoutMs);

  const finalHeaders = ensureTraceparent(new Headers(headers));
  let finalBody: BodyInit | undefined;
  if (body !== undefined && body !== null) {
    if (body instanceof FormData || body instanceof Blob || typeof body === "string") {
      finalBody = body;
      markJsonText(body, finalHeaders);
    } else {
      if (!finalHeaders.has("Content-Type")) {
        finalHeaders.set("Content-Type", "application/json");
      }
      finalBody = JSON.stringify(body);
    }
  }

  try {
    const res = await fetch(url, {
      ...rest,
      headers: finalHeaders,
      body: finalBody,
      credentials: "include",
      signal,
    });

    if (!res.ok) {
      throw await parseErrorResponse(res, url);
    }
    return await res.blob();
  } finally {
    cleanup();
  }
}
