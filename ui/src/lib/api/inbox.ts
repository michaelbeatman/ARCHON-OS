/**
 * Inbox surfaces (`/api/inbox`, `/api/ceo-inbox`) incl. the watcher config.
 */


/* ------------------------------------------------------------------ */
/* Inbox / Triage                                                      */
/* ------------------------------------------------------------------ */

/** Channel ids used by the inbox view; matches the legacy column keys. */
export type InboxChannel = "webhook" | "internal" | "email" | "messenger";


/**
 * One triage row. Field availability depends on the channel:
 * `badge` exists for internal/telegram/webhook rows, `sender` not for internal.
 */
export interface InboxItem {
  id?: string;
  title?: string;
  preview?: string;
  content?: string;
  html?: string;
  sender?: string;
  timestamp?: string;
  time?: string;
  badge?: string;
  badge_color?: string;
  badge_bg?: string;
  mtime?: number;
  /**
   * NOT always a filesystem path: internal rows use `watchdog://alarm` /
   * `paperclip://task/<id>`, telegram rows use a human-readable session label
   * and webhook rows may use `webhook://...`. Only absolute paths can be
   * previewed through `GET /api/views/inbox/file`.
   */
  path?: string;
  source?: string;
  security_status?: string;
  security_flags?: string[];
}


/**
 * `GET /api/views/inbox/items` — every list is duplicated under a short and a
 * long key for legacy compatibility. The exception fallback in `views_core.py`
 * returns ONLY `internal`, `emails`, `telegram`, so all keys are optional.
 */
export interface InboxItemsResponse {
  webhooks?: InboxItem[];
  webhook?: InboxItem[];
  internal?: InboxItem[];
  intern?: InboxItem[];
  emails?: InboxItem[];
  email?: InboxItem[];
  telegram?: InboxItem[];
  messenger?: InboxItem[];
}


/** `GET /api/views/inbox/file?path=...` — admin-gated (503 without session). */
export interface InboxFileResponse {
  path?: string;
  filename?: string;
  content?: string;
}


/**
 * `POST /api/v1/inbox/emails/sync` — returns HTTP 500 *with a JSON body* on
 * failure instead of raising, so callers must inspect `status`/`message`.
 */
export interface InboxEmailSyncResponse {
  status?: string;
  message?: string;
  synced?: number;
  emails?: InboxItem[];
  [key: string]: unknown;
}


/** CEO-Inbox priority levels (`_PRIORITÄTEN` in `backend/ceo_inbox.py`). */
export type CeoInboxPriority = "P0" | "P1" | "P2";


/** Telegram acknowledgement block attached to every CEO-Inbox quittung. */
export interface CeoInboxTelegramAck {
  status?: string;
  execution_id?: string;
  trace_id?: string;
  channel?: string;
  chain_signature?: string;
}


/** One persisted CEO-Inbox message (the "Quittung"). */
export interface CeoInboxMessage {
  id?: string;
  source?: string;
  priority?: CeoInboxPriority | string;
  payload?: Record<string, unknown>;
  trace_id?: string;
  received_at?: string;
  zustaendig?: string;
  status?: string;
  canonical_chain?: unknown;
  delivery_state?: string;
  telegram_ack?: CeoInboxTelegramAck;
}


/** `GET /api/ceo-inbox/messages` — admin-gated (503 without session). */
export interface CeoInboxMessagesResponse {
  status?: string;
  messages?: CeoInboxMessage[];
  counts?: { P0?: number; P1?: number; P2?: number; total?: number };
}


/** `POST /api/ceo-inbox/submit` — admin-gated; ValueError → 422, RuntimeError → 503. */
export interface CeoInboxSubmitRequest {
  source: string;
  priority?: CeoInboxPriority | string;
  payload?: Record<string, unknown>;
  trace_id?: string;
}


export interface CeoInboxSubmitResponse {
  status?: string;
  quittung?: CeoInboxMessage;
}


/** `GET /api/inbox-watcher/config`. */
export interface InboxWatcherConfig {
  enabled?: boolean;
  watch_folder?: string;
  processed_folder?: string;
  interval_seconds?: number;
  auto_assignee?: string;
  [key: string]: unknown;
}


export interface InboxWatcherConfigResponse {
  status?: string;
  config?: InboxWatcherConfig;
  folder_exists?: boolean;
  file_count?: number;
}


/**
 * `POST /api/inbox-watcher/scan-now` — the router adds `internet_watchdog` on
 * success or `internet_watchdog_error` on failure.
 */
export interface InboxWatcherScanResponse {
  status?: string;
  message?: string;
  watch_folder?: string;
  scanned_files?: number;
  processed_count?: number;
  processed_items?: Array<{
    file?: string;
    task_id?: string;
    size?: number;
    processed_path?: string;
  }>;
  dedup_strategy?: string;
  internet_watchdog?: Record<string, unknown>;
  internet_watchdog_error?: string;
}
