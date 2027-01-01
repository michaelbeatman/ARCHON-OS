/* SSE decoding for `POST /api/chat/stream` — pure functions, no React.
 *
 * Verified against `archon/routers/chat.py` (`api_chat_stream`). Every frame is
 * emitted as exactly one line:
 *
 *     "data: " + json.dumps(frame, ensure_ascii=False) + "\n\n"
 *
 * so the wire format is line-delimited, not event/multi-line `data:` blocks.
 * That is also what both legacy consumers do
 * (`static/js/agent_profiles.js:2156`, `static/js/prompt_studio.js:1459`):
 * split on "\n", keep the trailing partial line in a buffer, strip the
 * "data: " prefix, `JSON.parse` the rest.
 *
 * Frame types (all carry an optional `correlation_id`):
 *
 * | type              | fields                                                        |
 * |-------------------|---------------------------------------------------------------|
 * | `delta`           | `delta` — text fragment, append verbatim                      |
 * | `done`            | `session_id`, `tokens`, optional `subagents_count`            |
 * | `error`           | `error` — provider/Zero-Egress/sanitizer message; NO `done`   |
 * | `blocked`         | `reason`, `status` — emitted before the blocking `chunk`       |
 * | `chunk`           | `content` — whole message (guard, calendar command, mission)   |
 * | `mission_created` | `task_id`, `task`, `content` — approval confirmation          |
 * | `compaction_marker`| `marker`, `original_tokens`, `compacted_tokens`, `saved_pct` |
 * | `host_state`      | `marker`, `version`, `status`                                 |
 */

import { kindForStreamError, type ChatError } from "@/components/chat";

/** Raw frame shape as decoded from JSON. All fields optional by design. */
export interface StreamFrame {
  type?: string;
  correlation_id?: string;

  // delta / chunk
  delta?: string;
  content?: string;

  // done
  session_id?: string;
  tokens?: number;
  subagents_count?: number;

  // error
  error?: string;

  // blocked
  reason?: string;
  status?: string;

  // mission_created
  task_id?: string;
  task?: unknown;

  // compaction_marker
  marker?: string;
  original_tokens?: number;
  compacted_tokens?: number;
  saved_tokens?: number;
  saved_pct?: number;
  compacted_messages?: number;
  kept_recent?: number;
  model?: string | null;
  max_context_tokens?: number | null;

  // host_state
  version?: number;
}

/** What the caller observes while consuming the stream. */
export type StreamSignal =
  | { kind: "delta"; text: string; correlationId?: string }
  | { kind: "chunk"; text: string; correlationId?: string }
  | { kind: "done"; sessionId?: string; tokens?: number; subagents?: number }
  | { kind: "error"; error: ChatError; text: string }
  | { kind: "blocked"; reason: string }
  | { kind: "mission"; taskId?: string; content: string }
  | { kind: "compaction"; marker: string; savedPct?: number }
  | { kind: "host_state"; marker: string; status?: string };

/** Incremental line splitter: keeps the unterminated tail in `rest`. */
export interface LineBuffer {
  push(chunk: string): string[];
  flush(): string[];
}

export function createLineBuffer(): LineBuffer {
  let rest = "";
  return {
    push(chunk: string): string[] {
      rest += chunk;
      // \r\n is tolerated: SSE producers on Windows proxies may rewrite \n.
      const parts = rest.split(/\r?\n/);
      rest = parts.pop() ?? "";
      return parts;
    },
    flush(): string[] {
      const tail = rest;
      rest = "";
      return tail ? [tail] : [];
    },
  };
}

/**
 * Extracts the JSON payload of one SSE line.
 * Returns `null` for blank lines, comments and the `[DONE]` sentinel.
 */
export function parseDataLine(line: string): StreamFrame | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith(":")) return null;
  if (!trimmed.startsWith("data:")) return null;

  const payload = trimmed.slice(5).trim();
  if (!payload || payload === "[DONE]") return null;

  try {
    const parsed: unknown = JSON.parse(payload);
    if (!parsed || typeof parsed !== "object") return null;
    return parsed as StreamFrame;
  } catch {
    // A truncated frame (proxy cut mid-chunk) is dropped rather than shown raw.
    return null;
  }
}

/** Maps one frame to a signal, or `null` when it carries nothing actionable. */
export function frameToSignal(frame: StreamFrame): StreamSignal | null {
  const correlationId = typeof frame.correlation_id === "string" ? frame.correlation_id : undefined;

  switch (frame.type) {
    case "delta": {
      const text = typeof frame.delta === "string" ? frame.delta : "";
      return text ? { kind: "delta", text, correlationId } : null;
    }
    case "chunk": {
      const text = typeof frame.content === "string" ? frame.content : "";
      return text ? { kind: "chunk", text, correlationId } : null;
    }
    case "done": {
      return {
        kind: "done",
        sessionId: typeof frame.session_id === "string" ? frame.session_id : undefined,
        tokens: typeof frame.tokens === "number" ? frame.tokens : undefined,
        subagents: typeof frame.subagents_count === "number" ? frame.subagents_count : undefined,
      };
    }
    case "error": {
      const text = typeof frame.error === "string" ? frame.error : "";
      if (!text) return null;
      const error: ChatError = {
        kind: kindForStreamError(text),
        status: 0,
        message: text.trim(),
      };
      return { kind: "error", error, text };
    }
    case "blocked": {
      return {
        kind: "blocked",
        reason: typeof frame.reason === "string" ? frame.reason : "blocked",
      };
    }
    case "mission_created": {
      return {
        kind: "mission",
        taskId: typeof frame.task_id === "string" ? frame.task_id : undefined,
        content:
          typeof frame.content === "string"
            ? frame.content
            : "Mission erfasst — Freigabe im Approval Gate erforderlich.",
      };
    }
    case "compaction_marker": {
      const marker = typeof frame.marker === "string" ? frame.marker : "";
      if (!marker) return null;
      return {
        kind: "compaction",
        marker,
        savedPct: typeof frame.saved_pct === "number" ? frame.saved_pct : undefined,
      };
    }
    case "host_state": {
      const marker = typeof frame.marker === "string" ? frame.marker : "";
      if (!marker) return null;
      return {
        kind: "host_state",
        marker,
        status: typeof frame.status === "string" ? frame.status : undefined,
      };
    }
    default:
      // Unknown frame types are ignored: the stream stays forward-compatible.
      return null;
  }
}

/**
 * The transparency footer the backend appends *inside* the delta stream
 * (`*- 🧠 Antwort generiert von …*`). It is model/cost metadata, not answer
 * text, so the view lifts it out of the bubble body into a badge.
 */
const TRANSPARENCY_RE = /\n\n\*- 🧠 Antwort generiert von `@?([^`]+)` via `([^`]+)`[^*]*\*/;

export function splitTransparency(text: string): {
  body: string;
  model?: string;
  /** Agent, der geantwortet hat. */
  agentId?: string;
} {
  const match = TRANSPARENCY_RE.exec(text);
  if (!match) return { body: text };
  return {
    body: text.slice(0, match.index).trimEnd(),
    model: match[2]?.trim(),
    agentId: match[1]?.trim(),
  };
}
