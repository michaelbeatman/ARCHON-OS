import { useCallback, useMemo, useState } from "react";
import { Archive, Lock, Plus } from "lucide-react";
import { Skeleton } from "@/components/ui";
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
import { isWipExceeded, wipFor } from "@/views/operations/format";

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

const VISIBLE_COLUMNS = COLUMNS.filter((c) => c.id !== "backlog");

const HEAD_ACTION =
  "cursor-pointer rounded-[6px] p-1 text-[var(--ds-text-muted)] opacity-0 transition hover:bg-[var(--ds-bg-surface)] hover:text-[var(--ds-text-primary)] focus-visible:opacity-100 group-hover/col:opacity-100";

/**
 * Board mit fünf Spalten. Der Server liefert neun Maschinen-Status,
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
  // Filtern/Sortieren/Gruppieren nur neu berechnen, wenn sich Aufgaben oder Filter ändern
  // (nicht bei jedem Drag-/Drop-Render).
  const grouped = useMemo(() => groupByColumn(sortTasks(filterTasks(tasks, filters), filters.sort)), [tasks, filters]);
  const columns = useMemo(
    () =>
      VISIBLE_COLUMNS.map((column) => {
        // Vorrat verlustfrei in „Zu erledigen“ zeigen
        const items = column.id === "todo" ? [...grouped.backlog, ...grouped.todo] : grouped[column.id];
        return {
          column,
          items,
          limit: wipFor(wip, column.id),
          exceeded: isWipExceeded(wip, column.id, items.length),
          label: t(column.labelKey, column.labelFallback),
        };
      }),
    [grouped, wip, t],
  );

  // Stabile Callbacks, damit React.memo auf KanbanCard beim Drag-State-Render greift.
  const handleCardOpen = useCallback((taskId: string) => onOpen(taskId), [onOpen]);
  const handleToggleSelect = useCallback((taskId: string) => onToggleSelect(taskId), [onToggleSelect]);
  const handleQuickApprove = useMemo(
    () => (onApprove ? (taskId: string) => onApprove(taskId) : undefined),
    [onApprove],
  );
  const handleQuickAccept = useCallback((taskId: string) => onMove(taskId, "done", "done"), [onMove]);
  const handleDragEnd = useCallback(() => {
    setDragId(null);
    setDropTarget(null);
  }, []);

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

  const drop = (event: React.DragEvent, column: (typeof VISIBLE_COLUMNS)[number]) => {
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
  };

  return (
    <div className="grid min-h-[calc(100vh-190px)] grid-cols-1 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {columns.map(({ column, items, limit, exceeded, label }) => {
        return (
          <section
            key={column.id}
            aria-label={label}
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
            onDrop={(event) => drop(event, column)}
            className={cn(
              "os-kanban-col group/col flex min-h-[16rem] flex-col gap-2 rounded-[12px] bg-[var(--ds-bg-subtle)] p-2.5 transition-colors",
              dropTarget === column.id && "ring-2 ring-[var(--ds-text-primary)]",
            )}
          >
            <header className="flex items-center gap-1 px-1 py-0.5">
              <h3 className="min-w-0 flex-1 truncate text-[13.5px] font-semibold text-[var(--ds-text-primary)]">{label}</h3>
              {column.id === "done" && items.length > 0 && onArchiveDone ? (
                <button
                  type="button"
                  onClick={() => onArchiveDone(items.map((i) => i.id))}
                  title="Alle erledigten Aufgaben archivieren"
                  aria-label="Alle erledigten Aufgaben archivieren"
                  className={HEAD_ACTION}
                >
                  <Archive className="h-3.5 w-3.5" />
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => onAddTask(column.id)}
                title={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                aria-label={t("ui.operations_kanban.add_task_here", "Aufgabe hier hinzufügen")}
                className={HEAD_ACTION}
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <span className={cn("text-[13px]", exceeded ? "font-semibold text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]")}>
                {limit > 0 ? `${items.length} von ${limit}` : items.length}
              </span>
            </header>

            {exceeded ? (
              <p className="flex items-center gap-1.5 px-1 text-xs font-medium text-[var(--ds-danger)]">
                <Lock className="h-3 w-3 shrink-0" />
                Mehr als erlaubt
              </p>
            ) : null}

            <div className="flex min-h-0 flex-1 flex-col gap-2">
              {items.map((task) => (
                <KanbanCard
                  key={task.id}
                  task={task}
                  column={column.id}
                  selected={selection.has(task.id)}
                  busy={busy || pending.has(task.id)}
                  t={t}
                  onOpen={handleCardOpen}
                  onToggleSelect={handleToggleSelect}
                  onQuickApprove={handleQuickApprove}
                  onQuickAccept={column.id === "review" ? handleQuickAccept : undefined}
                  onDragStart={setDragId}
                  onDragEnd={handleDragEnd}
                />
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
