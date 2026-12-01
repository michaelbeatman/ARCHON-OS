import { AlertOctagon, CalendarClock, CheckSquare, MessageSquare, Zap } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanTask } from "@/lib/api";
import { AssigneeAvatar } from "@/views/operations/Feedback";
import {
  STATUS_BADGES,
  normalizePriority,
  priorityLabel,
  priorityShort,
  priorityTone,
  type ColumnId,
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeId,
  assigneeLabel,
  formatDue,
  formatRelative,
  taskTags,
  taskTitle,
  truncate,
} from "@/views/operations/format";

export interface KanbanCardProps {
  task: KanbanTask;
  column: ColumnId;
  selected: boolean;
  busy: boolean;
  t: TFn;
  onOpen: () => void;
  onToggleSelect: () => void;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
}

/**
 * Aufgabenkarte. Ziehbar (HTML5 DnD) und per Klick zu oeffnen; die
 * Auswahl-Checkbox ist ein eigenes `<button>` — kein verschachtelter Button.
 */
export function KanbanCard({
  task,
  column,
  selected,
  busy,
  t,
  onOpen,
  onToggleSelect,
  onDragStart,
  onDragEnd,
}: KanbanCardProps) {
  const priority = normalizePriority(task.priority);
  const statusBadge = STATUS_BADGES[String(task.status ?? "").trim().toLowerCase()];
  const name = assigneeLabel(task, t);
  const tags = taskTags(task);
  const due = formatDue(task.due_date, column === "done");
  const awaitingApproval = String(task.block_kind ?? "") === "approval";
  const review = task.quality_review;
  const reviewStatus = String(review?.status ?? "").trim();

  const handleOpen = () => {
    // Textselektion nicht als Klick missdeuten (Modellnamen/IDs kopierbar).
    if (window.getSelection()?.toString().trim()) return;
    onOpen();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      draggable={!busy}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", task.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(task.id);
      }}
      onDragEnd={onDragEnd}
      onClick={handleOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      className={cn(
        "group relative flex cursor-pointer flex-col gap-1.5 rounded-[var(--radius-sm)] border p-2 transition-colors",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
        selected
          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]",
        busy && "opacity-50",
      )}
    >
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleSelect();
          }}
          aria-pressed={selected}
          aria-label={t("view.operations.action_select", "Auswählen")}
          title={t("ui.operations_kanban.mark_task_hint", "Aufgabe markieren (Strg+Klick)")}
          className={cn(
            "mt-px shrink-0 rounded-[var(--radius-xs)] p-0.5 transition-colors cursor-pointer",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
            selected
              ? "text-[var(--accent-primary)]"
              : "text-[var(--text-muted)] opacity-0 group-hover:opacity-100 hover:text-[var(--text-primary)]",
          )}
        >
          <CheckSquare className={cn("w-3 h-3", selected && "fill-current")} />
        </button>

        <p className="min-w-0 flex-1 text-[11.5px] font-semibold leading-tight text-[var(--text-primary)]">
          {truncate(taskTitle(task), 96)}
        </p>
      </div>

      {awaitingApproval && (
        <p className="flex items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[9.5px] font-semibold text-[var(--status-warning)]">
          <AlertOctagon className="w-2.5 h-2.5 shrink-0" />
          {t("view.operations.card_awaiting_approval", "Wartet auf Freigabe")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <Badge tone={priorityTone(priority)} className="text-[9px] font-mono">
          {priorityShort(priority)}
        </Badge>
        {statusBadge && (
          <Badge tone={statusBadge.tone} className="text-[9px]">
            {t(statusBadge.key, statusBadge.fallback)}
          </Badge>
        )}
        {reviewStatus && (
          <Badge tone={reviewStatus === "approved" ? "success" : "warning"} className="text-[9px]">
            {reviewStatus === "approved"
              ? t("view.operations.card_review_ok", "QA ✓")
              : t("view.operations.card_review_changes", "QA ↺")}
          </Badge>
        )}
      </div>

      {tags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="rounded-[var(--radius-xs)] bg-[var(--surface-muted)] px-1 py-px text-[9px] text-[var(--text-secondary)]"
            >
              #{truncate(tag, 16)}
            </span>
          ))}
          {tags.length > 3 && (
            <span className="text-[9px] text-[var(--text-muted)]">+{tags.length - 3}</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-1.5">
        <span className="flex min-w-0 items-center gap-1">
          <AssigneeAvatar name={name} avatar={task.assignee_avatar} />
          <span className="truncate text-[9.5px] text-[var(--text-secondary)]">{truncate(name, 20)}</span>
        </span>

        <span className="flex shrink-0 items-center gap-1.5 text-[9px] text-[var(--text-muted)]">
          {due.text && (
            <span className={cn("flex items-center gap-0.5", due.overdue && "text-[var(--status-danger)] font-semibold")}>
              <CalendarClock className="w-2.5 h-2.5" />
              {due.text}
            </span>
          )}
          {typeof task.tokens === "number" && task.tokens > 0 && (
            <span className="flex items-center gap-0.5" title={t("view.operations.card_tokens", "Verbrauchte Tokens")}>
              <Zap className="w-2.5 h-2.5" />
              {task.tokens > 999 ? `${Math.round(task.tokens / 1000)}k` : task.tokens}
            </span>
          )}
          <span className="flex items-center gap-0.5" title={priorityLabel(priority).fallback}>
            <MessageSquare className="w-2.5 h-2.5" />
            {formatRelative(task.created_at)}
          </span>
        </span>
      </div>

      {!assigneeId(task) && (
        <p className="text-[9px] italic text-[var(--text-muted)]">
          {t("view.operations.card_unassigned", "Kein Agent zugewiesen")}
        </p>
      )}
    </div>
  );
}
