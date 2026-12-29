import type { KanbanTask } from "@/lib/api";
import type { ColumnId, TFn } from "@/views/operations/shared";

/* ------------------------------------------------------------------ *
 * WIP-Limits
 * ------------------------------------------------------------------ */

/** `0` (oder alles Unlesbare) bedeutet: Limit aufgehoben. */
export function normalizeWip(value: unknown): number {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
}

/** Liest die WIP-Limits defensiv aus der Meta-Antwort. */
export function readWipLimits(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== "object") return {};
  const source = raw as Record<string, unknown>;
  // Der Server legt die Limits unter `wip` ab; manche Staende flach.
  const nested = source.wip && typeof source.wip === "object" ? (source.wip as Record<string, unknown>) : source;
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(nested)) {
    const limit = normalizeWip(value);
    if (limit > 0) out[key] = limit;
  }
  return out;
}

export function wipFor(wip: Record<string, number>, column: ColumnId): number {
  return normalizeWip(wip[column]);
}

/** `true`, wenn die Spalte ihr Limit erreicht oder ueberschritten hat. */
export function isWipExceeded(wip: Record<string, number>, column: ColumnId, count: number): boolean {
  const limit = wipFor(wip, column);
  return limit > 0 && count > limit;
}

/** Nur echte, positive Limits senden (`0` = aufgehoben). */
export function sanitizeLimits(limits: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(limits)) {
    const limit = normalizeWip(value);
    if (limit > 0) out[key] = limit;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * Anzeige-Helfer
 * ------------------------------------------------------------------ */

export function truncate(value: string, max: number): string {
  const text = value.trim();
  if (text.length <= max) return text;
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Anzeigename des Agenten; faellt auf "Nicht zugewiesen" zurueck. */
export function assigneeLabel(task: KanbanTask, t: TFn): string {
  const name = String(task.assignee_person || task.assignee_name || "").trim();
  if (name) return name;
  const id = String(task.assignee ?? "").trim();
  if (id) return id;
  return t("ui.operations_kanban.unassigned", "Nicht zugewiesen");
}

export function assigneeId(task: KanbanTask): string {
  return String(task.assignee ?? "").trim();
}

export function taskTitle(task: KanbanTask): string {
  const title = String(task.title ?? "").trim();
  return title || String(task.id ?? "");
}

export function taskTags(task: KanbanTask): string[] {
  return Array.isArray(task.tags)
    ? task.tags.filter((tag): tag is string => typeof tag === "string" && !!tag.trim())
    : [];
}

/** Parst `2026-12-01 14:32:13` und ISO-Strings gleich behandelt. */
export function parseTimestamp(value: unknown): number | null {
  const raw = String(value ?? "").trim();
  if (!raw) return null;
  if (/^\d+(\.\d+)?$/.test(raw)) {
    const n = Number(raw);
    return n < 1e12 ? n * 1000 : n;
  }
  const ms = Date.parse(raw.includes("T") ? raw : raw.replace(" ", "T"));
  return Number.isFinite(ms) ? ms : null;
}

/** Relative Kurzzeit: `vor 3 h`, `vor 2 T`, sonst Datum. */
export function formatRelative(value: unknown, now = Date.now()): string {
  const raw = String(value ?? "").trim();
  if (!raw) return "—";
  const ms = parseTimestamp(raw);
  if (ms === null) return raw;
  const diffMin = Math.round((now - ms) / 60_000);
  if (diffMin < 1) return "jetzt";
  if (diffMin < 60) return `vor ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `vor ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  if (diffD < 30) return `vor ${diffD} T`;
  return new Date(ms).toLocaleDateString("de-DE");
}

/** Faelligkeit inkl. Ueberfaellig-Marker (nur fuer offene Tasks sinnvoll). */
export function formatDue(value: unknown, done: boolean): { text: string; overdue: boolean } {
  const raw = String(value ?? "").trim();
  if (!raw) return { text: "", overdue: false };
  const ms = parseTimestamp(raw);
  if (ms === null) return { text: raw, overdue: false };
  const text = new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
  return { text, overdue: !done && ms < Date.now() };
}

/** Initialen fuer den Avatar-Fallback. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

/**
 * Baut die Avatar-URL.
 * `assignee_avatar` ist entweder ein fertiger Pfad (`/static/...`) oder ein
 * Dateiname; `dicebear`-URLs werden nicht verwendet (Legacy-Verhalten).
 */
export function assigneeAvatarUrl(raw: unknown): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if (value.startsWith("http://") || value.startsWith("https://")) {
    return /dicebear/i.test(value) ? null : value;
  }
  if (value.startsWith("/")) return value;
  return `/static/avatars/${value}`;
}

/** Toggelt eine ID in einer Auswahl-Menge. */
export function toggleId(selection: ReadonlySet<string>, id: string): Set<string> {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Zeitpunkt in Worten: `11:52` heute, sonst `22. Dez., 11:52`. */
export function formatMoment(value: unknown, now = new Date()): string {
  const ms = parseTimestamp(value);
  if (!ms) return "";
  const date = new Date(ms);
  const time = date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === now.toDateString()) return time;
  return `${date.toLocaleDateString("de-DE", { day: "numeric", month: "short" })}, ${time}`;
}
