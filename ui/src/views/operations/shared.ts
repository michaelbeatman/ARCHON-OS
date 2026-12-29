import type { KanbanTask } from "@/lib/api";
import { parseTimestamp } from "@/views/operations/format";

/** Uebersetzer-Signatur von `useI18n().t`. */
export type TFn = (key: string, fallback?: string, params?: Record<string, string | number>) => string;

/* ------------------------------------------------------------------ *
 * Endpunkte — exakt wie in `backend/operations_api.py` (Prefix `/api/operations`).
 * ------------------------------------------------------------------ */

export const KANBAN_API = "/api/operations/kanban";
export const TASKS_API = `${KANBAN_API}/tasks`;
export const META_API = `${KANBAN_API}/meta`;
export const STATS_API = `${KANBAN_API}/stats`;
export const BULK_API = `${KANBAN_API}/bulk`;
export const GANTT_API = `${KANBAN_API}/gantt`;
export const GRAPH_API = `${KANBAN_API}/graph`;
export const PROFILES_API = "/api/hermes/profiles";

export const BOARD_TIMEOUT_MS = 30_000;
export const DETAIL_TIMEOUT_MS = 20_000;
export const ACTION_TIMEOUT_MS = 30_000;
/** Das 4-Augen-Review ruft ein Modell — deutlich laenger als ein CRUD-Call. */
export const REVIEW_TIMEOUT_MS = 180_000;

/* ------------------------------------------------------------------ *
 * Spalten-Modell
 *
 * Der Server gruppiert nach 9 Maschinen-Status (`triage`, `todo`, `ready`,
 * `in_progress`, `review`, `done`, `blocked`, `scheduled`, `failed`), die
 * Spec verlangt 6 sichtbare Spalten. `COLUMN_GROUPS` bildet das ab — die
 * verlustfreie Variante aus `static/js/operations_kanban.js`
 * (`OPS_COLUMN_GROUPS`, inkl. Audit-Fix 23.11.2026: `queued`/`awaiting_gate`
 * waren zuvor in keiner Spalte und damit unsichtbar).
 * ------------------------------------------------------------------ */

export type ColumnId = "backlog" | "todo" | "in_progress" | "review" | "blocked" | "done";

export const COLUMN_ORDER: readonly ColumnId[] = [
  "backlog",
  "todo",
  "in_progress",
  "blocked",
  "review",
  "done",
] as const;

/**
 * Server-Status → sichtbare Spalte.
 *
 * `backlog` fasst alles zusammen, was noch nicht freigegeben ist (Triage,
 * geplant, Warteschlange, Gate). `blocked` nimmt auch `failed`/`cancelled`/
 * `paused` auf, damit kein Task unsichtbar wird.
 */
export const COLUMN_GROUPS: Record<ColumnId, readonly string[]> = {
  backlog: ["backlog", "triage", "scheduled", "queued", "awaiting_gate"],
  todo: ["todo", "ready"],
  in_progress: ["in_progress"],
  review: ["review"],
  blocked: ["blocked", "failed", "cancelled", "paused"],
  done: ["done"],
};

/** Spalte, in die ein Task ohne erkennbaren Status faellt. */
export const FALLBACK_COLUMN: ColumnId = "todo";

export interface ColumnMeta {
  id: ColumnId;
  /** Katalog-Key des Spaltenkopfs. */
  labelKey: string;
  labelFallback: string;
  /** Katalog-Key fuer den Leerzustand. */
  emptyKey: string;
  emptyFallback: string;
  /** Token-Namen fuer den farbigen Kopfstreifen. */
  tone: "neutral" | "info" | "accent" | "warning" | "danger" | "success";
  /** Status, den ein Drop in diese Spalte setzt. */
  writeStatus: string;
}

export const COLUMNS: readonly ColumnMeta[] = [
  {
    id: "backlog",
    labelKey: "view.operations.opt_col_backlog",
    labelFallback: "Backlog",
    emptyKey: "view.operations.empty_col_backlog",
    emptyFallback: "Kein Vorrat",
    tone: "neutral",
    writeStatus: "todo",
  },
  {
    id: "todo",
    labelKey: "view.operations.opt_col_todo",
    labelFallback: "Zu erledigen",
    emptyKey: "view.operations.empty_col_todo",
    emptyFallback: "Nichts zu tun",
    tone: "info",
    writeStatus: "todo",
  },
  {
    id: "in_progress",
    labelKey: "view.operations.opt_col_in_progress",
    labelFallback: "In Arbeit",
    emptyKey: "view.operations.empty_col_in_progress",
    emptyFallback: "Niemand arbeitet gerade",
    tone: "accent",
    writeStatus: "in_progress",
  },
  {
    id: "blocked",
    labelKey: "view.operations.opt_col_blocked",
    labelFallback: "Wartet auf dich",
    emptyKey: "view.operations.empty_col_blocked",
    emptyFallback: "Keine Freigabe offen",
    tone: "danger",
    writeStatus: "blocked",
  },
  {
    id: "review",
    labelKey: "view.operations.opt_col_review",
    labelFallback: "Prüfung",
    emptyKey: "view.operations.empty_col_review",
    emptyFallback: "Kein Review offen",
    tone: "warning",
    writeStatus: "review",
  },
  {
    id: "done",
    labelKey: "view.operations.opt_col_done",
    labelFallback: "Fertig",
    emptyKey: "view.operations.empty_col_done",
    emptyFallback: "Noch nichts erledigt",
    tone: "success",
    writeStatus: "done",
  },
] as const;

const COLUMN_BY_ID: Record<string, ColumnMeta> = Object.fromEntries(
  COLUMNS.map((column) => [column.id, column]),
);

/** `COLUMNS[0]` ist immer `backlog` — als Startwert fuer unbekannte IDs. */
const FIRST_COLUMN: ColumnMeta = COLUMNS[0] ?? {
  id: "todo",
  labelKey: "view.operations.opt_col_todo",
  labelFallback: "To-Do",
  emptyKey: "view.operations.empty_col_todo",
  emptyFallback: "Nichts zu tun",
  tone: "info",
  writeStatus: "todo",
};

export function columnMeta(id: ColumnId): ColumnMeta {
  return COLUMN_BY_ID[id] ?? COLUMN_BY_ID.todo ?? FIRST_COLUMN;
}

/** Ordnet einen Server-Status seiner sichtbaren Spalte zu. */
export function columnForStatus(status: unknown): ColumnId {
  const raw = String(status ?? "").trim().toLowerCase();
  if (!raw) return FALLBACK_COLUMN;
  for (const id of COLUMN_ORDER) {
    if (COLUMN_GROUPS[id].includes(raw)) return id;
  }
  return FALLBACK_COLUMN;
}

/* ------------------------------------------------------------------ *
 * Status-Abzeichen
 * ------------------------------------------------------------------ */

export interface StatusBadgeMeta {
  key: string;
  fallback: string;
  tone: "neutral" | "success" | "warning" | "danger" | "info" | "accent";
}

/**
 * Status-Abzeichen je Maschinen-Status (`KanbanTask.status`, lowercase).
 *
 * Zwei Ebenen, bewusst in einer Map:
 * - Die kanonischen Kanban-Statuswerte des Backends (`todo`, `in_progress`,
 *   `review`, `done`, `blocked`) — sie tragen die Spaltenfarbe auch dann,
 *   wenn die Karte ausserhalb ihres Boards gerendert wird (Gantt, Suche).
 * - Unter-Marker innerhalb einer Spalte (`ready`, `triage`, `scheduled`, ...),
 *   die sich visuell von der Spalte unterscheiden muessen.
 */
export const STATUS_BADGES: Record<string, StatusBadgeMeta> = {
  todo: { key: "view.operations.status_todo", fallback: "To-Do", tone: "info" },
  in_progress: { key: "view.operations.status_in_progress", fallback: "In Arbeit", tone: "accent" },
  review: { key: "view.operations.status_review", fallback: "Review", tone: "warning" },
  done: { key: "view.operations.status_done", fallback: "Erledigt", tone: "success" },
  blocked: { key: "view.operations.status_blocked", fallback: "Blockiert", tone: "danger" },
  ready: { key: "ui.operations_kanban.ready_lightning", fallback: "⚡ bereit", tone: "info" },
  triage: { key: "view.operations.status_triage", fallback: "Triage", tone: "neutral" },
  scheduled: { key: "view.operations.status_scheduled", fallback: "Geplant", tone: "warning" },
  queued: { key: "view.operations.status_queued", fallback: "Warteschlange", tone: "neutral" },
  awaiting_gate: { key: "view.operations.status_awaiting_gate", fallback: "Gate", tone: "accent" },
  cancelled: { key: "view.operations.status_cancelled", fallback: "Abgebrochen", tone: "danger" },
  paused: { key: "view.operations.status_paused", fallback: "Pausiert", tone: "warning" },
  failed: { key: "view.operations.status_failed", fallback: "Fehlgeschlagen", tone: "danger" },
  backlog: { key: "view.operations.opt_col_backlog", fallback: "Backlog", tone: "neutral" },
};

/** Priorität wie in „Neue Aufgabe“: 0 normal, 1 hoch, 2 und mehr dringend. */
export function normalizePriority(value: unknown): number {
  const n = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(n)) return 0;
  return Math.min(2, Math.max(0, Math.trunc(n)));
}

const PRIORITY_NAMES = ["Normal", "Hoch", "Dringend"] as const;

export const PRIORITY_OPTIONS: readonly { id: string; label: string }[] = PRIORITY_NAMES.map((label, id) => ({
  id: String(id),
  label,
}));

export function priorityTone(priority: number): StatusBadgeMeta["tone"] {
  return priority >= 2 ? "danger" : priority === 1 ? "warning" : "neutral";
}

export function priorityShort(priority: number): string {
  return PRIORITY_NAMES[priority] ?? PRIORITY_NAMES[0];
}

/* ------------------------------------------------------------------ *
 * Filter & Sortierung
 * ------------------------------------------------------------------ */

export type SortMode = "prio" | "newest" | "title";

export const SORT_OPTIONS: readonly { id: SortMode; labelKey: string; fallback: string }[] = [
  { id: "prio", labelKey: "view.operations.opt_sort_prio", fallback: "Nach Priorität" },
  { id: "newest", labelKey: "view.operations.opt_sort_newest", fallback: "Neueste zuerst" },
  { id: "title", labelKey: "view.operations.opt_sort_title", fallback: "Titel (A–Z)" },
] as const;

export interface KanbanFilters {
  query: string;
  assignee: string;
  priority: string;
  sort: SortMode;
  /** Nur Aufgaben dieses Projekts oder Laufs. */
  project: string;
  /** Technische Schritte eines Workflows mitzeigen. */
  steps: boolean;
}

export const EMPTY_FILTERS: KanbanFilters = {
  query: "",
  assignee: "",
  priority: "",
  sort: "prio",
  project: "",
  steps: false,
};

/** Sucht in Titel, Body, ID und Tags — dieselben Felder wie das Legacy-Panel. */
export function matchesQuery(task: KanbanTask, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    task.title ?? "",
    task.body ?? "",
    task.id ?? "",
    task.assignee_name ?? "",
    task.assignee ?? "",
    ...(Array.isArray(task.tags) ? task.tags : []),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

export function taskProject(task: KanbanTask): string {
  return String(task.project_id ?? "").trim();
}

export function filterTasks(tasks: readonly KanbanTask[], filters: KanbanFilters): KanbanTask[] {
  const assignee = filters.assignee.trim();
  const priority = filters.priority.trim();
  return tasks.filter((task) => {
    if (filters.project ? taskProject(task) !== filters.project : !filters.steps && isWorkflowStep(task)) return false;
    if (!matchesQuery(task, filters.query)) return false;
    if (assignee) {
      const id = String(task.assignee ?? "").trim();
      if (id !== assignee) return false;
    }
    if (priority) {
      if (normalizePriority(task.priority) !== Number.parseInt(priority, 10)) return false;
    }
    return true;
  });
}

function createdAtMs(task: KanbanTask): number {
  return parseTimestamp(task.created_at) ?? 0;
}

export function sortTasks(tasks: readonly KanbanTask[], mode: SortMode): KanbanTask[] {
  const copy = [...tasks];
  if (mode === "title") {
    copy.sort((a, b) => {
      const ta = (a.title ?? a.id ?? "").toLowerCase();
      const tb = (b.title ?? b.id ?? "").toLowerCase();
      return ta.localeCompare(tb, "de");
    });
    return copy;
  }
  if (mode === "newest") {
    copy.sort((a, b) => createdAtMs(b) - createdAtMs(a));
    return copy;
  }
  copy.sort((a, b) => {
    const pa = normalizePriority(a.priority);
    const pb = normalizePriority(b.priority);
    if (pa !== pb) return pb - pa;
    return createdAtMs(b) - createdAtMs(a);
  });
  return copy;
}

/** Offene Entscheidungen warten auf den Menschen und stehen deshalb in „Wartet auf dich“. */
function columnForTask(task: KanbanTask): ColumnId {
  const decision = task.decision ? String(task.decision.status ?? "offen").trim().toLowerCase() : "";
  return decision === "offen" ? "blocked" : columnForStatus(task.status);
}

/** Verteilt Tasks auf die 6 sichtbaren Spalten (bereits gefiltert + sortiert). */
export function groupByColumn(tasks: readonly KanbanTask[]): Record<ColumnId, KanbanTask[]> {
  const buckets = {
    backlog: [] as KanbanTask[],
    todo: [] as KanbanTask[],
    in_progress: [] as KanbanTask[],
    review: [] as KanbanTask[],
    blocked: [] as KanbanTask[],
    done: [] as KanbanTask[],
  };
  for (const task of tasks) {
    buckets[columnForTask(task)].push(task);
  }
  return buckets;
}

/** Zaehlt Tasks je Spalte ohne Sortierung (fuer Spaltenkoepfe). */
export function countByColumn(tasks: readonly KanbanTask[]): Record<ColumnId, number> {
  const counts = { backlog: 0, todo: 0, in_progress: 0, review: 0, blocked: 0, done: 0 };
  for (const task of tasks) {
    counts[columnForTask(task)] += 1;
  }
  return counts;
}

/**
 * Technische Schrittkarte eines Workflow-Laufs. Sie spiegelt nur den Ablauf und
 * wird in der Standardansicht ausgeblendet. Fehlgeschlagene Schritte bleiben sichtbar.
 */
export function isWorkflowStep(task: KanbanTask): boolean {
  const runId = String(task.project_id ?? "").trim();
  if (task.created_by !== "Workflow-Studio" || !runId || runId === task.id || task.decision) return false;
  const blockKind = String(task.block_kind ?? "");
  const status = String(task.status ?? "").toLowerCase();
  return status !== "failed" && !(status === "blocked" && blockKind && blockKind !== "hitl_gate");
}
