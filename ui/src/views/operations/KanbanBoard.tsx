import { useState } from "react";
import { Lock, Plus } from "lucide-react";
import { Badge, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanTask } from "@/lib/api";
import { KanbanCard } from "@/views/operations/KanbanCard";
import {
  COLUMNS,
  filterTasks,
  groupByColumn,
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
}

const HEADER_TONE: Record<string, string> = {
  neutral: "border-t-[var(--border-strong)]",
  info: "border-t-[var(--status-info)]",
  accent: "border-t-[var(--accent-primary)]",
  warning: "border-t-[var(--status-warning)]",
  danger: "border-t-[var(--status-danger)]",
  success: "border-t-[var(--status-success)]",
};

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
}: KanbanBoardProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<ColumnId | null>(null);

  const visible = sortTasks(filterTasks(tasks, filters), filters.sort);
  const grouped = groupByColumn(visible);

  if (loading) {
    return (
      <div className="grid grid-cols-6 gap-2">
        {COLUMNS.map((column) => (
          <div key={column.id} className="flex flex-col gap-2">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="grid min-h-0 grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
      {COLUMNS.map((column) => {
        const items = grouped[column.id];
        const limit = wipFor(wip, column.id);
        const exceeded = isWipExceeded(wip, column.id, items.length);
        const isTarget = dropTarget === column.id;

        return (
          <section
            key={column.id}
            aria-label={t(column.labelKey, column.labelFallback)}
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
              onMove(taskId, column.id, column.writeStatus);
            }}
            className={cn(
              "flex min-h-[16rem] flex-col gap-2 rounded-[var(--radius-md)] border border-t-2 p-2 transition-colors",
              "border-[var(--border-subtle)] bg-[var(--surface-subtle)]",
              HEADER_TONE[column.tone] ?? HEADER_TONE.neutral,
              isTarget && "border-[var(--accent-primary)] bg-[var(--accent-soft)]",
            )}
          >
            <header className="flex items-center justify-between gap-1">
              <h3 className="flex min-w-0 items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-[var(--text-secondary)]">
                <span className="truncate">{t(column.labelKey, column.labelFallback)}</span>
                <span className="font-mono text-[9.5px] font-normal text-[var(--text-muted)]">
                  {items.length}
                </span>
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                {limit > 0 && (
                  <Badge tone={exceeded ? "danger" : "neutral"} className="text-[9px] font-mono">
                    {t("view.operations.label_wip", "WIP")} {items.length}/{limit}
                  </Badge>
                )}
                <button
                  type="button"
                  onClick={() => onAddTask(column.id)}
                  title={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                  aria-label={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                  className="rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                >
                  <Plus className="w-3 h-3" />
                </button>
              </div>
            </header>

            {exceeded && (
              <p className="flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--status-danger)]">
                <Lock className="w-2.5 h-2.5 shrink-0" />
                {t("ui.operations_kanban.wip_limit_exceeded", "WIP-Limit überschritten!")}
              </p>
            )}

            <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto pr-0.5">
              {items.length === 0 ? (
                <p className="rounded-[var(--radius-sm)] border border-dashed border-[var(--border-subtle)] px-2 py-3 text-center text-[9.5px] text-[var(--text-muted)]">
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
                    onDragStart={setDragId}
                    onDragEnd={() => {
                      setDragId(null);
                      setDropTarget(null);
                    }}
                  />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
