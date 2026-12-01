import type { BadgeTone } from "@/components/ui";
import type {
  CeoInboxPriority,
  InboxChannel,
  InboxItem,
  InboxItemsResponse,
} from "@/lib/api";

/** `t(key, fallback?, params?)` signature shared by every panel. */
export type TFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

export type InboxTab = "items" | "ceo" | "watcher";

export const SUB_TABS: ReadonlyArray<{ id: InboxTab; fallback: string }> = [
  { id: "items", fallback: "Posteingang" },
  { id: "ceo", fallback: "CEO-Inbox" },
  { id: "watcher", fallback: "Watcher" },
];

/** Read / write timeouts. The scan walks a directory, so it gets more room. */
export const ITEMS_TIMEOUT_MS = 20_000;
export const ACTION_TIMEOUT_MS = 30_000;
export const SCAN_TIMEOUT_MS = 120_000;
export const SYNC_TIMEOUT_MS = 90_000;
export const FILE_TIMEOUT_MS = 20_000;

/** Defaults mirrored from `backend/inbox_watcher.get_inbox_config()`. */
export const WATCHER_DEFAULTS = {
  enabled: true,
  interval_seconds: 10,
  auto_assignee: "hermes-researcher",
} as const;
export const INTERVAL_MIN = 5;
export const INTERVAL_MAX = 3600;

export const PRIORITIES: ReadonlyArray<CeoInboxPriority> = ["P0", "P1", "P2"];

export const PRIORITY_TONES: Record<string, BadgeTone> = {
  P0: "danger",
  P1: "warning",
  P2: "info",
};

export const CHANNELS: ReadonlyArray<{ id: InboxChannel; fallback: string; tone: BadgeTone }> = [
  { id: "webhook", fallback: "Webhooks", tone: "info" },
  { id: "internal", fallback: "Intern", tone: "neutral" },
  { id: "email", fallback: "E-Mail", tone: "accent" },
  { id: "messenger", fallback: "Messenger", tone: "success" },
];

export const CHANNEL_TONES: Record<InboxChannel, BadgeTone> = {
  webhook: "info",
  internal: "neutral",
  email: "accent",
  messenger: "success",
};

/** Quick filters reproduce the legacy `inboxQuickFilterMode` toggle. */
export type QuickFilter = "all" | "marked";

/** Color markers stored in `localStorage` under the legacy key. */
export type MarkerColor = "red" | "orange" | "yellow" | "green" | "blue";

export const ANNOTATION_STORAGE_KEY = "archon_inbox_annotations";

export const MARKER_COLORS: ReadonlyArray<{ id: MarkerColor; fallback: string; dot: string }> = [
  { id: "red", fallback: "Prio 1 / Eskalation", dot: "bg-[var(--status-danger)]" },
  { id: "orange", fallback: "In Bearbeitung", dot: "bg-[var(--status-warning)]" },
  { id: "yellow", fallback: "Review / Wichtig", dot: "bg-[var(--status-info)]" },
  { id: "green", fallback: "Erledigt / Freigabe", dot: "bg-[var(--status-success)]" },
  { id: "blue", fallback: "Info / Referenz", dot: "bg-[var(--accent-primary)]" },
];

export const MARKER_DOT: Record<MarkerColor, string> = {
  red: "bg-[var(--status-danger)]",
  orange: "bg-[var(--status-warning)]",
  yellow: "bg-[var(--status-info)]",
  green: "bg-[var(--status-success)]",
  blue: "bg-[var(--accent-primary)]",
};

export const MARKER_BORDER: Record<MarkerColor, string> = {
  red: "border-l-[var(--status-danger)]",
  orange: "border-l-[var(--status-warning)]",
  yellow: "border-l-[var(--status-info)]",
  green: "border-l-[var(--status-success)]",
  blue: "border-l-[var(--accent-primary)]",
};

export interface InboxAnnotation {
  color?: MarkerColor;
  pinned?: boolean;
}

export type AnnotationMap = Record<string, InboxAnnotation>;

/**
 * Legacy `getItemKey()`. Stored annotations from the old UI keep working because
 * the key derivation is identical — including the `item.source || channel`
 * precedence (telegram rows carry `source: "telegram"` while living in the
 * `messenger` bucket).
 */
export function itemKey(item: InboxItem, channel: InboxChannel): string {
  if (item.id) return String(item.id);
  const title = (item.title ?? "").trim();
  const time = (item.time ?? item.timestamp ?? "").trim();
  return `${item.source || channel}__${title}__${time}`.replace(/\s+/g, "_");
}

/** De-duplicated per-channel lists — the backend sends each list twice. */
export interface ChannelBuckets {
  webhook: InboxItem[];
  internal: InboxItem[];
  email: InboxItem[];
  messenger: InboxItem[];
}

function sortByMtime(list: InboxItem[]): InboxItem[] {
  return [...list].sort((a, b) => (Number(b.mtime) || 0) - (Number(a.mtime) || 0));
}

/**
 * Tolerates the abbreviated fallback payload (`internal`/`emails`/`telegram`)
 * and the duplicated long keys. Missing channels become empty arrays.
 */
export function bucketItems(data: InboxItemsResponse | undefined): ChannelBuckets {
  if (!data) return { webhook: [], internal: [], email: [], messenger: [] };
  const pick = (...candidates: Array<InboxItem[] | undefined>): InboxItem[] => {
    for (const candidate of candidates) {
      if (Array.isArray(candidate) && candidate.length > 0) return candidate;
    }
    for (const candidate of candidates) {
      if (Array.isArray(candidate)) return candidate;
    }
    return [];
  };
  return {
    webhook: sortByMtime(pick(data.webhooks, data.webhook)),
    internal: sortByMtime(pick(data.internal, data.intern)),
    email: sortByMtime(pick(data.emails, data.email)),
    messenger: sortByMtime(pick(data.telegram, data.messenger)),
  };
}

export function totalCount(buckets: ChannelBuckets): number {
  return buckets.webhook.length + buckets.internal.length + buckets.email.length + buckets.messenger.length;
}

/**
 * Only absolute filesystem paths can be read by `/api/views/inbox/file`.
 * Pseudo-schemes (`watchdog://`, `paperclip://`, `webhook://`) and the
 * telegram session label must never trigger a fetch.
 */
const ABSOLUTE_PATH = /^(?:[A-Za-z]:[\\/]|\/|\\\\)/;

export function isPreviewablePath(path: string | undefined): boolean {
  if (!path) return false;
  const trimmed = path.trim();
  if (!trimmed) return false;
  if (trimmed.includes("://")) return false;
  return ABSOLUTE_PATH.test(trimmed);
}

/** Channels whose inline `content` is already the thing to read. */
export function hasInlineBody(item: InboxItem): boolean {
  return Boolean((item.content ?? "").trim() || (item.preview ?? "").trim());
}

export function matchesQuery(item: InboxItem, query: string): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  const haystack = [item.title, item.preview, item.content, item.sender, item.badge]
    .map((part) => (part ?? "").toLowerCase())
    .join("\n");
  if (needle.length > 1 && haystack.includes(needle)) return true;
  // Multi-term search: every whitespace-separated token must appear somewhere.
  const tokens = needle.split(/\s+/).filter(Boolean);
  if (tokens.length < 2) return false;
  return tokens.every((token) => haystack.includes(token));
}

export interface FilterOptions {
  query: string;
  quick: QuickFilter;
  marker: MarkerColor | null;
  annotations: AnnotationMap;
}

export function filterItems(
  items: InboxItem[],
  channel: InboxChannel,
  options: FilterOptions,
): InboxItem[] {
  return items.filter((item) => {
    const key = itemKey(item, channel);
    const annotation = options.annotations[key];

    if (options.quick === "marked" && !annotation?.pinned && !annotation?.color) return false;
    if (options.marker && annotation?.color !== options.marker) return false;
    return matchesQuery(item, options.query);
  });
}

/** Compact relative/absolute time label used in list rows. */
export function formatWhen(item: InboxItem): string {
  const raw = item.timestamp ?? item.time;
  if (raw && raw.trim()) return raw.trim();
  const mtime = Number(item.mtime) || 0;
  if (!mtime) return "—";
  const date = new Date(mtime > 1e12 ? mtime : mtime * 1000);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString();
}

export function itemTitle(item: InboxItem): string {
  return (item.title ?? "").trim() || (item.preview ?? "").trim().slice(0, 80) || "(ohne Titel)";
}

/** Best-effort body for the file/preview pane. */
export function itemBody(item: InboxItem): string {
  const content = (item.content ?? "").trim();
  if (content) return content;
  return (item.preview ?? "").trim();
}

/** Plain-text detection: pretty JSON and console logs stay in `<pre>`. */
export function looksStructured(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) return true;
  return trimmed.includes("\n  ") || trimmed.includes("\n\t");
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Stable pseudo-random accent so lists do not look uniform (no inline styles). */
export const CHANNEL_ICON_CLASS: Record<InboxChannel, string> = {
  webhook: "text-[var(--status-info)]",
  internal: "text-[var(--text-secondary)]",
  email: "text-[var(--accent-primary)]",
  messenger: "text-[var(--status-success)]",
};
