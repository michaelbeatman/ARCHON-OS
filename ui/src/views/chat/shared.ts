/* Master-chat contract: endpoints, payloads, response shapes, constants.
 * No React, no fetching — see `useMasterChat.ts` for the transport.
 *
 * Response envelopes come from `@/lib/api` (the shared API module), so there
 * is exactly one declaration of every wire shape.
 */

import type { ChatError } from "@/components/chat";

/* -------------------------------------------------------------------------- *
 * Endpoints (consume only — never modify the backend)
 * -------------------------------------------------------------------------- */

export const CHAT_SESSIONS_API = "/api/chat/sessions";
export const CHAT_STREAM_API = "/api/chat/stream";
export const CHAT_UPLOAD_API = "/api/chat/upload";
export const CHAT_QUARANTINE_API = "/api/chat/quarantine";
export const CHAT_COMPACT_API = "/api/chat/compact-session";
export const HELP_ASK_API = "/api/help/ask";
export const HERMES_PROFILES_API = "/api/hermes/profiles?active_only=true";
export const MODELS_API = "/api/llm-providers/models";
export const PROVIDERS_API = "/api/llm-providers/available";
export const PRICES_API = "/api/llm-providers/prices";

export function chatContextApi(sessionId: string): string {
  return `/api/chat/context-status?session_id=${encodeURIComponent(sessionId)}`;
}

export function profileSoulModeApi(profileId: string): string {
  return `/api/hermes/profiles/${encodeURIComponent(profileId)}/soul-mode`;
}

export function chatMessagesApi(sessionId: string): string {
  return `/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`;
}

export function chatRenameApi(sessionId: string): string {
  return `/api/chat/sessions/${encodeURIComponent(sessionId)}`;
}

/* -------------------------------------------------------------------------- *
 * Timeouts
 * -------------------------------------------------------------------------- */

export const SESSIONS_READ_TIMEOUT_MS = 30_000;
export const MESSAGES_READ_TIMEOUT_MS = 30_000;
export const PROFILES_READ_TIMEOUT_MS = 20_000;
export const MODELS_READ_TIMEOUT_MS = 20_000;
export const RENAME_TIMEOUT_MS = 15_000;
/** Uploads stream the body server-side; keep a generous ceiling. */
export const UPLOAD_TIMEOUT_MS = 180_000;

/** Mirrors `ARCHON_MAX_CHAT_UPLOAD_BYTES` (25 MB) for early client feedback. */
export const DEFAULT_UPLOAD_LIMIT_BYTES = 25 * 1024 * 1024;

/* -------------------------------------------------------------------------- *
 * Request payloads — exactly `ChatStreamRequest` from `archon/routers/chat.py`
 * -------------------------------------------------------------------------- */

export type ChatMode = "direct" | "mission";

export interface ChatStreamPayload {
  agent_id: string;
  message: string;
  session_id?: string;
  mode: ChatMode;
  model?: string;
  provider?: string;
  reasoning_level?: string;
  task_type?: string;
  token_budget?: number;
  cost_limit_eur?: number;
}

/** `RenameSessionRequest` — single required field. */
export interface RenameSessionPayload {
  title: string;
}

/* -------------------------------------------------------------------------- *
 * Response shapes — re-exported from `@/lib/api` (single declaration)
 * -------------------------------------------------------------------------- */

export type {
  ChatMessagesResponse,
  ChatSessionSummary,
  ChatSessionsResponse,
  ChatStoredMessage,
  ChatUploadResponse,
  ChatRenameResponse,
} from "@/lib/api";

import type { ChatSessionSummary } from "@/lib/api";

/** Local alias kept short for the sidebar/thread props. */
export type ChatSessionItem = ChatSessionSummary;

/* -------------------------------------------------------------------------- *
 * View state
 * -------------------------------------------------------------------------- */

export type ChatDataKey = "sessions" | "messages" | "profiles" | "models";

export type SessionFilter = "all" | "master" | "telegram" | "quickchat" | "task" | "agent" | "boardroom";

export const SESSION_FILTERS: ReadonlyArray<{ id: SessionFilter; labelKey: string; fallback: string }> = [
  { id: "all", labelKey: "ui.chat.filter_all", fallback: "Alle" },
  { id: "master", labelKey: "view.master_chat.tab_agents", fallback: "Master" },
  { id: "agent", labelKey: "ui.chat.filter_agent", fallback: "Agenten" },
  { id: "telegram", labelKey: "ui.chat.filter_telegram", fallback: "Telegram" },
  { id: "quickchat", labelKey: "ui.chat.filter_quickchat", fallback: "Quick-Chat" },
];

/** Chip tone per server-classified `chat_type`. */
export function sessionTypeTone(
  type: string | null | undefined,
): "neutral" | "accent" | "info" | "warning" | "success" {
  switch ((type ?? "").toLowerCase()) {
    case "master":
      return "accent";
    case "telegram":
      return "info";
    case "quickchat":
      return "success";
    case "task":
      return "warning";
    case "boardroom":
      return "info";
    default:
      return "neutral";
  }
}

/** Readable session title with the same fallback chain the legacy UI uses. */
export function sessionTitle(session: ChatSessionItem, fallback: string): string {
  const candidates = [session.display_name, session.title];
  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

/** `timestamp` may be unix seconds, unix ms or an ISO string. */
export function toEpochMs(value: number | string | null | undefined): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    // Anything below ~1973 in ms terms is seconds.
    return value < 100_000_000_000 ? value * 1000 : value;
  }
  if (typeof value === "string" && value.trim()) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) return toEpochMs(numeric);
    const parsed = Date.parse(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export type MasterChatErrorState = Partial<Record<ChatDataKey, ChatError>>;
