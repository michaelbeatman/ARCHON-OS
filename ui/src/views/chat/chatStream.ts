import { ApiError } from "@/lib/api";
import {
  toChatError,
  type ChatAttachment,
  type ChatError,
  type ChatModelOption,
} from "@/components/chat";

import {
  CHAT_STREAM_API,
  type ChatMode,
  type ChatStreamPayload,
} from "./shared";
import { createLineBuffer, frameToSignal, parseDataLine, splitTransparency } from "./streamParser";

/**
 * Transport layer for `POST /api/chat/stream`.
 *
 * Wire format (verified against `archon/routers/chat.py` and both legacy
 * consumers `static/js/agent_profiles.js` / `static/js/prompt_studio.js`):
 *
 *   data: {"type":"delta","delta":"..."}\n\n
 *   data: {"type":"done","session_id":"...","tokens":123}\n\n
 *
 * One JSON object per `data:` line, blank line as separator. The reader below
 * splits on `\n` and keeps the trailing partial line in a buffer, exactly like
 * the legacy clients — never on `\n\n`, because a chunk boundary can land
 * anywhere inside a frame.
 *
 * `apiFetch` is deliberately not used here: it buffers the whole response.
 */

export interface TurnHandlers {
  /** Accumulated answer text (transparency footer already stripped). */
  onText: (text: string, meta?: { model?: string; provider?: string }) => void;
  onNotices: (notices: string[]) => void;
  onMarker: (marker: string) => void;
  onError: (error: ChatError) => void;
  /** Server-minted session id, present on the `done` frame. */
  onSessionId: (sessionId: string) => void;
  onDone: (tokens: number | undefined) => void;
}

export interface TurnResult {
  sawDone: boolean;
  receivedText: boolean;
}

export interface TurnInput {
  agentId: string;
  sessionId: string;
  /** `null` while the chat is new — the server then mints the id. */
  isNewSession: boolean;
  outbound: string;
  mode: ChatMode;
  modelId: string;
  provider?: string;
  reasoningLevel?: string;
  signal: AbortSignal;
  handlers: TurnHandlers;
}

/** Builds the request body, omitting fields the backend should default. */
export function buildStreamPayload(input: Pick<TurnInput, "agentId" | "sessionId" | "isNewSession" | "outbound" | "mode" | "modelId" | "provider" | "reasoningLevel">): ChatStreamPayload {
  return {
    agent_id: input.agentId,
    message: input.outbound,
    // A new chat must NOT send `session_id`: the backend derives its own id and
    // the turn would otherwise be stored under a session it never lists.
    ...(input.isNewSession ? {} : { session_id: input.sessionId }),
    mode: input.mode,
    ...(input.modelId ? { model: input.modelId } : {}),
    // Session-lokale Overrides wie im Live-Kern (MasterChatCore): Provider des
    // gewählten Profils bzw. expliziter Override, Reasoning-Level der UI.
    ...(input.provider ? { provider: input.provider } : {}),
    ...(input.reasoningLevel ? { reasoning_level: input.reasoningLevel } : {}),
  };
}

/** Appends the same `[Datei angehängt: …]` block the legacy clients send. */
export function withAttachmentNotice(text: string, attachments: ChatAttachment[]): string {
  const notice = attachments
    .map((file) => `\n[Datei angehängt: ${file.path || file.filename || file.name}]`)
    .join("");
  return `${text}${notice}`.trim();
}

/** Non-2xx on the stream endpoint means there is no body at all. */
async function toStreamError(response: Response): Promise<ChatError> {
  const contentType = response.headers.get("content-type") || "";
  const detail = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");
  return toChatError(
    new ApiError(`HTTP ${response.status}`, {
      status: response.status,
      url: CHAT_STREAM_API,
      detail,
    }),
  );
}

/**
 * Runs one streaming turn. Resolves when the body is exhausted; the caller owns
 * the `AbortController` and decides how an abort is presented (it is not an
 * error — `onError` is never called for it).
 */
export async function runStreamTurn(input: TurnInput): Promise<TurnResult> {
  const { handlers } = input;
  const response = await fetch(CHAT_STREAM_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(buildStreamPayload(input)),
    credentials: "include",
    signal: input.signal,
  });

  if (!response.ok) {
    throw await toStreamError(response);
  }
  if (!response.body) {
    throw { kind: "unavailable", status: 0, message: "Stream ohne Body empfangen." } as ChatError;
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  const lines = createLineBuffer();

  /** Accumulates across frames; handlers only ever see the full text. */
  let bufferText = "";
  let receivedText = false;
  let sawDone = false;
  const notices: string[] = [];

  const emitText = () => {
    const split = splitTransparency(bufferText);
    handlers.onText(split.body, split.model ? { model: split.model, provider: split.provider } : undefined);
  };

  const consume = (line: string) => {
    const frame = parseDataLine(line);
    const signal = frame ? frameToSignal(frame) : null;
    if (!signal) return;

    switch (signal.kind) {
      case "delta":
      case "chunk":
        bufferText += signal.text;
        receivedText = true;
        emitText();
        return;
      case "mission":
        bufferText = signal.content;
        receivedText = true;
        notices.push(
          signal.taskId ? `Mission ${signal.taskId} — Freigabe erforderlich` : "Mission erfasst",
        );
        emitText();
        handlers.onNotices([...notices]);
        return;
      case "compaction":
        handlers.onMarker(
          `${signal.marker}${typeof signal.savedPct === "number" ? ` · −${signal.savedPct}%` : ""}`,
        );
        return;
      case "host_state":
        notices.push(signal.marker);
        handlers.onNotices([...notices]);
        return;
      case "blocked":
        notices.push(`Eingabe blockiert (${signal.reason})`);
        handlers.onNotices([...notices]);
        return;
      case "error":
        // A provider failure ends the stream WITHOUT a following `done` frame.
        handlers.onError(signal.error);
        return;
      case "done": {
        sawDone = true;
        if (signal.sessionId) handlers.onSessionId(signal.sessionId);
        // Re-emit so the caller's last patch carries the final body *and* the
        // token count in one update instead of two racing snapshots.
        emitText();
        handlers.onNotices([...notices]);
        handlers.onDone(signal.tokens);
        return;
      }
      default:
        return;
    }
  };

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (const line of lines.push(decoder.decode(value, { stream: true }))) {
      consume(line);
    }
  }

  // Anything the server flushed without a trailing newline.
  for (const line of lines.flush()) {
    consume(line);
  }

  return { sawDone, receivedText };
}

/** `GET /api/models` returns a bare array of configured model ids. */
export function toModelOptions(raw: string[] | null | undefined): ChatModelOption[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((id): id is string => typeof id === "string").map((id) => ({ id }));
}
