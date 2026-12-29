import { useMemo, useState } from "react";
import { Archive, FolderKanban, Lock, Plus } from "lucide-react";
import { Badge, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanTask } from "@/lib/api";
import { KanbanCard } from "@/views/operations/KanbanCard";
import {
  COLUMNS,
  filterTasks,
  groupByColumn,
  isWorkflowStep,
  sortTasks,
  type ColumnId,
  type KanbanFilters,
  type TFn,
} from "@/views/operations/shared";
import {
  isWipExceeded,
  wipFor,
} from "@/views/operations/format";

export interface KanbanBoardProps {
  tasks: readonly KanbanTask[];
  filters: KanbanFilters;
  wip: Record<string, number>;
  loading: boolean;
  busy: boolean;
  selection: ReadonlySet<string>;
  pending: ReadonlySet<string>;
  t: TFn;
  onOpen: (taskId: string) => void;
  onToggleSelect: (taskId: string) => void;
  onMove: (taskId: string, column: ColumnId, status: string) => void;
  onAddTask: (column: ColumnId) => void;
  onApprove?: (taskId: string) => void;
  onArchiveDone?: (taskIds: string[]) => void;
}

const LEGACY_COL_STYLES: Record<
  Exclude<ColumnId, "backlog">,
  {
    label: string;
    headerBg: string;
    headerText: string;
    borderColor: string;
    bodyBg: string;
    badgeText: string;
  }
> = {
  todo: {
    label: "TO-DO",
    headerBg: "var(--kanban-todo-header, #F3E8DE)",
    headerText: "var(--kanban-todo-text, #6b5d4f)",
    borderColor: "var(--kanban-todo-border, #F3E8DE)",
    bodyBg: "var(--kanban-todo-bg, rgba(243,232,222,0.10))",
    badgeText: "#6b5d4f",
  },
  in_progress: {
    label: "IN BEARBEITUNG",
    headerBg: "var(--kanban-in_progress-header, #EED65B)",
    headerText: "var(--kanban-in_progress-text, #6b5c10)",
    borderColor: "var(--kanban-in_progress-border, #EED65B)",
    bodyBg: "var(--kanban-in_progress-bg, rgba(238,214,91,0.10))",
    badgeText: "#6b5c10",
  },
  review: {
    label: "REVIEW & QA",
    headerBg: "var(--kanban-review-header, #7CA982)",
    headerText: "var(--kanban-review-text, #2f4a33)",
    borderColor: "var(--kanban-review-border, #7CA982)",
    bodyBg: "var(--kanban-review-bg, rgba(124,169,130,0.10))",
    badgeText: "#2f4a33",
  },
  blocked: {
    label: "WARTET AUF DICH",
    headerBg: "var(--kanban-blocked-header, #C15C53)",
    headerText: "var(--kanban-blocked-text, #ffffff)",
    borderColor: "var(--kanban-blocked-border, #C15C53)",
    bodyBg: "var(--kanban-blocked-bg, rgba(193,92,83,0.10))",
    badgeText: "#C15C53",
  },
  done: {
    label: "ERLEDIGT",
    headerBg: "var(--kanban-done-header, #4A6D88)",
    headerText: "var(--kanban-done-text, #ffffff)",
    borderColor: "var(--kanban-done-border, #4A6D88)",
    bodyBg: "var(--kanban-done-bg, rgba(74,109,136,0.10))",
    badgeText: "#4A6D88",
  },
};

const VISIBLE_COLUMNS = COLUMNS.filter((c) => c.id !== "backlog");

/**
 * Board mit 6 sichtbaren Spalten. Der Server liefert 9 Maschinen-Status —
 * die Zuordnung passiert in `groupByColumn()` (`shared.ts`).
 */
export function KanbanBoard({
  tasks,
  filters,
  wip,
  loading,
  busy,
  selection,
  pending,
  t,
  onOpen,
  onToggleSelect,
  onMove,
  onAddTask,
  onApprove,
  onArchiveDone,
}: KanbanBoardProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ColumnId | null>(null);
  const [activeProject, setActiveProject] = useState<string | null>(null);
  const [showSteps, setShowSteps] = useState(false);

  const projectSummaries = useMemo(() => {
    const map = new Map<string, { id: string; total: number; running: number; waiting: number; review: number; done: number }>();
    for (const tk of tasks) {
      const pid = String(tk.project_id ?? "").trim();
      if (!pid) continue;
      const st = String(tk.status ?? "").toLowerCase();
      const bk = String(tk.block_kind ?? "");
      const cur = map.get(pid) ?? { id: pid, total: 0, running: 0, waiting: 0, review: 0, done: 0 };
      cur.total += 1;
      if (st === "in_progress") cur.running += 1;
      else if (st === "blocked" || st === "failed" || bk === "approval") cur.waiting += 1;
      else if (st === "review") cur.review += 1;
      else if (st === "done") cur.done += 1;
      map.set(pid, cur);
    }
    return [...map.values()];
  }, [tasks]);

  const scopedTasks = activeProject
    ? tasks.filter((tk) => String(tk.project_id ?? "").trim() === activeProject)
    : showSteps
      ? tasks
      : tasks.filter((tk) => !isWorkflowStep(tk));
  const stepCount = tasks.filter(isWorkflowStep).length;
  const visible = sortTasks(filterTasks(scopedTasks, filters), filters.sort);
  const grouped = groupByColumn(visible);

  if (loading) {
    return (
      <div className="grid grid-cols-5 gap-3">
        {VISIBLE_COLUMNS.map((column) => (
          <div key={column.id} className="flex flex-col gap-2">
            <Skeleton className="h-9 w-full rounded-xl" />
            <Skeleton className="h-24 w-full rounded-xl" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {projectSummaries.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-1.5">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--ds-text-muted)] mr-1">
            <FolderKanban className="h-3.5 w-3.5" />
            Aktive Projekte
          </span>
          <button
            type="button"
            onClick={() => setActiveProject(null)}
            className={cn(
              "cursor-pointer rounded-full px-2.5 py-0.5 text-xs font-semibold transition",
              !activeProject
                ? "bg-[var(--ds-accent)] text-white"
                : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)]",
            )}
          >
            Alle ({showSteps ? tasks.length : tasks.length - stepCount})
          </button>
          {stepCount > 0 && (
            <label className="order-last ml-auto inline-flex cursor-pointer items-center gap-1.5 text-xs text-[var(--ds-text-secondary)]">
              <input type="checkbox" checked={showSteps} onChange={(event) => setShowSteps(event.target.checked)} />
              Technische Schritte zeigen ({stepCount})
            </label>
          )}
          {projectSummaries.map((proj) => {
            const isActive = activeProject === proj.id;
            const dotCls = proj.waiting > 0 ? "bg-rose-500" : proj.running > 0 ? "bg-amber-400 animate-pulse" : proj.done === proj.total ? "bg-emerald-500" : "bg-sky-500";
            return (
              <button
                key={proj.id}
                type="button"
                onClick={() => setActiveProject(isActive ? null : proj.id)}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition",
                  isActive
                    ? "border-[var(--ds-accent)] bg-[var(--ds-accent)]/10 text-[var(--ds-text-primary)] font-semibold"
                    : "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] hover:border-[var(--ds-accent)]",
                )}
              >
                <span className={cn("h-2 w-2 rounded-full shrink-0", dotCls)} />
                <span className="max-w-[180px] truncate font-mono font-sans! text-xs">{proj.id}</span>
                <span className="text-xs text-[var(--ds-text-muted)]">
                  {proj.done}/{proj.total}
                  {proj.waiting > 0 ? ` · ${proj.waiting} wartet` : proj.review > 0 ? ` · ${proj.review} Review` : proj.running > 0 ? " · läuft" : ""}
                </span>
              </button>
            );
          })}
        </div>
      )}
    <div className="grid min-h-[calc(100vh-230px)] grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {VISIBLE_COLUMNS.map((column) => {
        // Backlog-Tasks verlustfrei in TO-DO anzeigen (wie Legacy 5-Spalten-Board)
        const items =
          column.id === "todo" ? [...grouped.backlog, ...grouped.todo] : grouped[column.id];
        const limit = wipFor(wip, column.id);
        const exceeded = isWipExceeded(wip, column.id, items.length);
        const isTarget = dropTarget === column.id;
        const style = LEGACY_COL_STYLES[column.id as Exclude<ColumnId, "backlog">];

        return (
          <section
            key={column.id}
            aria-label={style.label}
            onDragOver={(event) => {
              if (!dragId) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "move";
              setDropTarget(column.id);
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
              setDropTarget((prev) => (prev === column.id ? null : prev));
            }}
            onDrop={(event) => {
              event.preventDefault();
              const taskId = event.dataTransfer.getData("text/plain") || dragId;
              setDropTarget(null);
              setDragId(null);
              if (!taskId) return;
              const task = tasks.find((entry) => entry.id === taskId);
              if (task && String(task.status ?? "").toLowerCase() === column.writeStatus) return;
              if (task?.decision) {
                onOpen(taskId);
                return;
              }
              onMove(taskId, column.id, column.writeStatus);
            }}
            style={{
              borderColor: style.borderColor,
              backgroundColor: style.bodyBg,
            }}
            className={cn(
              "os-kanban-col flex min-h-[24rem] flex-col overflow-hidden rounded-xl border shadow-[var(--ds-shadow-column)] transition-colors",
              isTarget && "ring-2 ring-[var(--ds-accent)]",
            )}
          >
            <header
              style={{
                background: style.headerBg,
                color: style.headerText,
              }}
              className="flex items-center justify-between gap-1.5 px-3 py-2"
            >
              <h3 className="flex min-w-0 items-center gap-2 text-xs font-bold uppercase tracking-wide">
                <span className="truncate">{style.label}</span>
                <span
                  style={{ backgroundColor: "#ffffff", color: style.badgeText }}
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 font-mono font-sans! text-xs font-bold"
                >
                  {items.length}
                </span>
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                {limit > 0 && (
                  <Badge tone={exceeded ? "danger" : "neutral"} className="text-xs font-mono font-sans!">
                    {t("view.operations.label_wip", "WIP")} {items.length}/{limit}
                  </Badge>
                )}
                {column.id === "done" && items.length > 0 && onArchiveDone && (
                  <button
                    type="button"
                    onClick={() => onArchiveDone(items.map((i) => i.id))}
                    title="Alle erledigten Aufgaben archivieren"
                    aria-label="Alle erledigten Aufgaben archivieren"
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-semibold opacity-90 transition hover:bg-black/15 hover:opacity-100 cursor-pointer"
                  >
                    <Archive className="w-3 h-3" />
                    <span>Archiv</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onAddTask(column.id)}
                  title={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                  aria-label={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                  className="rounded p-0.5 opacity-80 transition hover:bg-black/10 hover:opacity-100 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </header>

            <div className="flex flex-1 flex-col gap-2.5 p-2.5">

            {exceeded && (
              <p className="flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-xs font-semibold text-[var(--status-danger)]">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                {t("ui.operations_kanban.wip_limit_exceeded", "WIP-Limit überschritten!")}
              </p>
            )}

            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {items.length === 0 ? (
                <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] px-2 py-3 text-center text-xs text-[var(--text-muted)]">
                  {t(column.emptyKey, column.emptyFallback)}
                </p>
              ) : (
                items.map((task) => (
                  <KanbanCard
                    key={task.id}
                    task={task}
                    column={column.id}
                    selected={selection.has(task.id)}
                    busy={busy || pending.has(task.id)}
                    t={t}
                    onOpen={() => onOpen(task.id)}
                    onToggleSelect={() => onToggleSelect(task.id)}
                    onQuickApprove={onApprove ? () => onApprove(task.id) : undefined}
                    onQuickAccept={column.id === "review" ? () => onMove(task.id, "done", "done") : undefined}
                    onDragStart={setDragId}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropTarget(null);
                    }}
                  />
                ))
              )}
            </div>
            </div>
          </section>
        );
      })}
    </div>
    </div>
  );
}
