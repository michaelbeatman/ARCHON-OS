import { useEffect, useState } from "react";
import { CheckCheck, RefreshCw, ShieldCheck, Send, Sparkles, Trash2, X } from "lucide-react";
import { Badge, Button, Drawer, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { KanbanTask, KanbanTaskDetailResponse } from "@/lib/api";
import { AssigneeAvatar } from "@/views/operations/Feedback";
import {
  CommentList,
  DescriptionBlock,
  DetailSection,
  EventList,
  QualityReviewBlock,
  StatusPicker,
} from "@/views/operations/TaskDetailParts";
import {
  columnForStatus,
  normalizePriority,
  priorityLabel,
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeLabel,
  formatRelative,
  taskTags,
  taskTitle,
  truncate,
} from "@/views/operations/format";

export interface TaskDetailDrawerProps {
  taskId: string | null;
  detail: KanbanTaskDetailResponse | null;
  loading: boolean;
  busy: boolean;
  t: TFn;
  onClose: () => void;
  onStatusChange: (status: string) => void;
  onComment: (body: string) => void;
  onQualityReview: () => void;
  onApprove: (taskId: string) => void;
  onHitl: (taskId: string, action: "retry" | "abort") => void;
  onArchive: (taskId: string) => void;
}

/**
 * Detail-Drawer zu einer Karte.
 *
 * Der Freigabe-Button erscheint nur, wenn der Task wirklich auf die
 * Autonomie-Genehmigung wartet (`block_kind === "approval"` +
 * Status `awaiting_approval`/`blocked`) — sonst antwortet der Server mit 409
 * `NOT_APPROVABLE` und der Knopf waere eine Falle.
 */
export function TaskDetailDrawer({
  taskId,
  detail,
  loading,
  busy,
  t,
  onClose,
  onStatusChange,
  onComment,
  onQualityReview,
  onApprove,
  onHitl,
  onArchive,
}: TaskDetailDrawerProps) {
  const [comment, setComment] = useState("");

  useEffect(() => {
    if (!taskId) setComment("");
  }, [taskId]);

  if (!taskId) return null;

  const task: KanbanTask | undefined = detail?.task;
  const status = String(task?.status ?? "").trim();
  const blockKind = String(task?.block_kind ?? "").trim();
  const approvable = Boolean(task) && blockKind === "approval" && (status === "awaiting_approval" || status === "blocked");
  const canHitl = Boolean(task) && (status === "blocked" || status === "failed");
  const comments = Array.isArray(detail?.comments) ? detail.comments : [];
  const events = Array.isArray(detail?.events) ? detail.events : [];
  const subtasks = Array.isArray(detail?.subtasks) ? detail.subtasks : [];
  const tags = task ? taskTags(task) : [];
  const priority = normalizePriority(task?.priority);
  const column = columnForStatus(status);

  return (
    <Drawer
      open={Boolean(taskId)}
      onClose={onClose}
      widthClassName="w-full max-w-[34rem]"
      title={
        <>
            <p className="font-mono text-[9px] uppercase tracking-wide text-[var(--ds-text-muted)]">
              {t("ui.operations_kanban.task", "Aufgabe")} {taskId}
            </p>
            <span className="mt-0.5 block break-words text-[13px] font-bold leading-tight text-[var(--ds-text-primary)] select-text">
              {task ? taskTitle(task) : taskId}
            </span>
            {task && (
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Badge tone={column === "blocked" ? "danger" : column === "done" ? "success" : "neutral"} className="text-[9px]">
                  {t("view.operations.label_column", "Spalte")}: {column}
                </Badge>
                <Badge tone="neutral" className="text-[9px] font-mono">
                  {priorityLabel(priority).fallback}
                </Badge>
                {typeof task.tokens === "number" && task.tokens > 0 && (
                  <Badge tone="info" className="text-[9px] font-mono">
                    {task.tokens} tok
                  </Badge>
                )}
                <span className="flex items-center gap-1 text-[9.5px] text-[var(--ds-text-muted)]">
                  <AssigneeAvatar name={assigneeLabel(task, t)} avatar={task.assignee_avatar} />
                  {truncate(assigneeLabel(task, t), 24)}
                </span>
              </div>
            )}
        </>
      }
      headerActions={
        <>
            <button
              type="button"
              onClick={onQualityReview}
              disabled={busy || loading}
              title={t("view.operations.action_quality_review", "4-Augen-Review starten")}
              aria-label={t("view.operations.action_quality_review", "4-Augen-Review starten")}
              className="rounded-[var(--radius-xs)] p-1 text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-accent)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
            >
              <Sparkles className={cn("w-3.5 h-3.5", busy && "animate-pulse")} />
            </button>
            <button
              type="button"
              onClick={() => onArchive(taskId)}
              disabled={busy}
              title={t("view.operations.title_archive_selected", "Ausgewählte Aufgaben archivieren")}
              aria-label={t("view.operations.action_archive_selected", "Archivieren")}
              className="rounded-[var(--radius-xs)] p-1 text-[var(--ds-text-muted)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-danger)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
          {loading && !task ? (
            <>
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-10 w-full" />
            </>
          ) : !task ? (
            <p className="text-[11px] text-[var(--text-muted)]">
              {t("ui.operations_kanban.task_load_failed", "Task konnte nicht geladen werden")}
            </p>
          ) : (
            <>
              <DetailSection title={t("view.operations.label_status", "Status")}>
                <StatusPicker current={status} busy={busy} t={t} onChange={onStatusChange} />
              </DetailSection>

              {approvable && (
                <div className="flex flex-wrap items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2">
                  <p className="min-w-0 flex-1 text-[10.5px] text-[var(--status-warning)]">
                    {t("view.operations.hitl_pending", "Wartet auf Autonomie-Freigabe.")}
                  </p>
                  <Button variant="success" size="xs" disabled={busy} onClick={() => onApprove(taskId)}>
                    <ShieldCheck className="w-3 h-3" />
                    {t("view.operations.action_approve", "Freigeben")}
                  </Button>
                </div>
              )}

              {canHitl && (
                <DetailSection title={t("view.operations.label_hitl", "HITL-Auflösung")}>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button variant="secondary" size="xs" disabled={busy} onClick={() => onHitl(taskId, "retry")}>
                      <RefreshCw className="w-3 h-3" />
                      {t("view.operations.action_retry", "Erneut starten")}
                    </Button>
                    <Button variant="danger" size="xs" disabled={busy} onClick={() => onHitl(taskId, "abort")}>
                      <X className="w-3 h-3" />
                      {t("view.operations.action_abort", "Abbrechen")}
                    </Button>
                    <span className="text-[9.5px] text-[var(--text-muted)]">
                      {t(
                        "view.operations.hitl_hint",
                        "Ein Override verlangt Passkey, echtes Proof-Kommando und Cross-Modell-Call.",
                      )}
                    </span>
                  </div>
                </DetailSection>
              )}

              <DetailSection title={t("view.operations.field_body", "Beschreibung")}>
                <DescriptionBlock task={task} t={t} />
              </DetailSection>

              {tags.length > 0 && (
                <DetailSection title={t("view.operations.label_tags", "Tags")}>
                  <div className="flex flex-wrap gap-1">
                    {tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-[var(--radius-xs)] bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)] select-text"
                      >
                        #{tag}
                      </span>
                    ))}
                  </div>
                </DetailSection>
              )}

              <DetailSection title={t("view.operations.label_quality", "Qualitäts-Review")}>
                <QualityReviewBlock review={task.quality_review} t={t} />
              </DetailSection>

              <DetailSection
                title={`${t("view.operations.label_comments", "Kommentare")} (${comments.length})`}
              >
                <CommentList comments={comments} t={t} />
                <form
                  className="mt-1.5 flex items-end gap-1.5"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const body = comment.trim();
                    if (!body) return;
                    onComment(body);
                    setComment("");
                  }}
                >
                  <textarea
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    rows={2}
                    placeholder={t("view.operations.ph_comment", "Kommentar schreiben…")}
                    className={cn(
                      "min-h-[2.2rem] w-full resize-y rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-card)] px-2 py-1",
                      "text-[11px] leading-snug text-[var(--text-primary)] select-text",
                      "placeholder:text-[var(--text-muted)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
                    )}
                  />
                  <Button type="submit" variant="primary" size="xs" disabled={busy || !comment.trim()}>
                    <Send className="w-3 h-3" />
                  </Button>
                </form>
              </DetailSection>

              {subtasks.length > 0 && (
                <DetailSection title={`${t("view.operations.subtasks_tab", "Teilaufgaben")} (${subtasks.length})`}>
                  <ul className="flex flex-col gap-1">
                    {subtasks.map((sub) => (
                      <li
                        key={sub.id}
                        className="flex items-center gap-1.5 rounded-[var(--radius-xs)] bg-[var(--surface-subtle)] px-1.5 py-1 text-[10px]"
                      >
                        <CheckCheck className="w-2.5 h-2.5 shrink-0 text-[var(--text-muted)]" />
                        <span className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">{taskTitle(sub)}</span>
                        <span className="shrink-0 font-mono text-[9px] text-[var(--text-muted)]">{sub.status ?? "—"}</span>
                      </li>
                    ))}
                  </ul>
                </DetailSection>
              )}

              <DetailSection title={t("view.operations.label_events", "Events")}>
                <EventList events={events} t={t} />
              </DetailSection>

              <p className="pb-1 text-[9px] text-[var(--text-muted)]">
                {t("ui.operations_kanban.created_at", "Erstellt am")}: {formatRelative(task.created_at)}
              </p>
            </>
          )}
      </div>
    </Drawer>
  );
}
