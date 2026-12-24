import { Archive, X } from "lucide-react";
import { Badge, Button, EmptyState } from "@/components/ui";
import type { KanbanTask } from "@/lib/api";
import {
  columnForStatus,
  priorityShort,
  priorityTone,
  normalizePriority,
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeLabel,
  formatRelative,
  taskTitle,
  truncate,
} from "@/views/operations/format";

export interface ArchivePanelProps {
  open: boolean;
  tasks: readonly KanbanTask[];
  total: number;
  loading: boolean;
  t: TFn;
  onClose: () => void;
  onOpen: (taskId: string) => void;
}

/**
 * Archiv-Ansicht: flache Liste aus `?archived=true` (kein Board). Bewusst
 * schreibfrei — Reaktivieren ist kein Kanban-Endpoint und wird hier nicht
 * vorgetaeuscht.
 */
export function ArchivePanel({ open, tasks, total, loading, t, onClose, onOpen }: ArchivePanelProps) {
  if (!open) return null;

  return (
    <section className="flex flex-col gap-1.5 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-card)] p-2">
      <header className="flex items-center gap-1.5">
        <Archive className="w-3.5 h-3.5 text-[var(--text-muted)]" />
        <h3 className="min-w-0 flex-1 truncate text-xs font-bold text-[var(--text-primary)]">
          {t("view.operations.archive_title", "🗂 Archivierte Tasks")}
        </h3>
        <Badge tone="neutral" className="text-xs font-mono font-sans!">
          {total || tasks.length}
        </Badge>
        <Button variant="ghost" size="xs" onClick={onClose} title={t("view.operations.action_close", "Schließen ✕")}>
          <X className="w-3 h-3" />
        </Button>
      </header>

      {loading ? (
        <p className="px-1 py-2 text-xs text-[var(--text-muted)]">
          {t("ui.operations_kanban.archive_loading", "Lade Archiv…")}
        </p>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={<Archive className="w-5 h-5" />}
          title={t("view.operations.archive_empty", "Archiv ist leer")}
          description={t("view.operations.archive_empty_hint", "Archivierte Aufgaben erscheinen hier mit Zeitstempel.")}
        />
      ) : (
        <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto pr-0.5">
          {tasks.map((task) => {
            const priority = normalizePriority(task.priority);
            const column = columnForStatus(task.status);
            return (
              <li key={task.id}>
                <button
                  type="button"
                  onClick={() => onOpen(task.id)}
                  className="flex w-full items-center gap-1.5 rounded-[var(--radius-xs)] bg-[var(--surface-subtle)] px-1.5 py-1 text-left text-xs transition-colors hover:bg-[var(--surface-muted)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
                >
                  <Badge tone={priorityTone(priority)} className="text-xs font-mono font-sans!">
                    {priorityShort(priority)}
                  </Badge>
                  <span className="min-w-0 flex-1 truncate text-[var(--text-primary)]">
                    {truncate(taskTitle(task), 64)}
                  </span>
                  <span className="shrink-0 text-xs text-[var(--text-muted)]">
                    {truncate(assigneeLabel(task, t), 18)}
                  </span>
                  <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">{column}</span>
                  <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">
                    {formatRelative(task.completed_at ?? task.created_at)}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
