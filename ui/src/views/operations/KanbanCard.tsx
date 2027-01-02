import { memo, useMemo, useState } from "react";
import { Check, Workflow } from "lucide-react";
import { Button, Chip, Meter } from "@/components/ui";
import { cn } from "@/lib/cn";
import { ActionBadge, buttonLabel } from "@/views/foryou/actionKinds";
import { useForYou } from "@/views/foryou/ForYouContext";
import type { KanbanTask } from "@/lib/api";
import { AssigneeAvatar } from "@/views/operations/Feedback";
import {
  extractWorkflowTemplateFromText,
  saveExtractedWorkflowTemplate,
} from "@/views/operations/workflowDeliverable";
import {
  normalizePriority,
  priorityShort,
  type ColumnId,
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeLabel,
  formatDue,
  parseTimestamp,
  taskTags,
  taskTitle,
} from "@/views/operations/format";

const STALLED_AFTER_MINUTES = 30;

/** Minuten ohne Lebenszeichen, sobald eine laufende Aufgabe hängt. */
function stalledMinutes(task: KanbanTask): number | null {
  const last = parseTimestamp(task.last_event_at ?? task.started_at);
  if (last === null) return null;
  const minutes = Math.floor((Date.now() - last) / 60_000);
  return minutes >= STALLED_AFTER_MINUTES ? minutes : null;
}

export interface KanbanCardProps {
  task: KanbanTask;
  column: ColumnId;
  selected: boolean;
  busy: boolean;
  t: TFn;
  onOpen: (taskId: string) => void;
  onToggleSelect: (taskId: string) => void;
  onQuickApprove?: (taskId: string) => void;
  onQuickAccept?: (taskId: string) => void;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
}

function KanbanCardView({
  task,
  column,
  selected,
  busy,
  t,
  onOpen,
  onToggleSelect,
  onQuickApprove,
  onQuickAccept,
  onDragStart,
  onDragEnd,
}: KanbanCardProps) {
  const priority = normalizePriority(task.priority);
  const name = assigneeLabel(task, t);
  const [importingWf, setImportingWf] = useState(false);
  const extractedWf = useMemo(
    () =>
      column === "review"
        ? extractWorkflowTemplateFromText((task as Record<string, unknown>).result)
        : null,
    [column, task],
  );
  const tags = taskTags(task);
  const awaitingApproval = String(task.block_kind ?? "") === "approval";
  // Karten mit Entscheidung duerfen nie per Statuswechsel erledigt werden (Server: 409).
  const hasDecision = Boolean(task.decision);
  const openDecision = hasDecision && String(task.decision?.status ?? "offen").trim().toLowerCase() === "offen";
  const due = formatDue(task.due_date, column === "done");
  const subtasks = Number(task.subtask_count ?? 0);
  const subtasksDone = Number(task.subtask_done_count ?? 0);
  const stalled = column === "in_progress" ? stalledMinutes(task) : null;

  // Wartet die Karte auf den Menschen, führt sie in dasselbe Werkzeug wie „Freigaben“.
  const { items, open } = useForYou();
  const forYou = items?.find((entry) => entry.id === task.id);
  const openTask = () => (forYou ? open(forYou) : onOpen(task.id));

  const handleOpen = () => {
    if (window.getSelection()?.toString().trim()) return;
    openTask();
  };

  return (
    // Klickfläche für Maus/Touch; die primäre Aktion ist der echte Button um den Titel
    // (kein role="button" mehr um verschachtelte Buttons — gültiges ARIA, Tastatur inklusive).
    <article
      draggable={!busy && !hasDecision}
      onDragStart={(event) => {
        event.dataTransfer.setData("text/plain", task.id);
        event.dataTransfer.effectAllowed = "move";
        onDragStart(task.id);
      }}
      onDragEnd={onDragEnd}
      onClick={handleOpen}
      title={task.id}
      className={cn(
        "os-card group relative flex cursor-pointer flex-col gap-2 rounded-[10px] border bg-[var(--ds-bg-surface)] p-3 transition",
        selected ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)] hover:border-[var(--ds-border-strong)]",
        busy && "opacity-50",
      )}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            handleOpen();
          }}
          className="min-w-0 flex-1 cursor-pointer rounded-[4px] text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-text-primary)]"
        >
          <span className="block text-[13px] font-semibold leading-snug text-[var(--ds-text-primary)] line-clamp-3">{taskTitle(task)}</span>
        </button>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleSelect(task.id);
          }}
          aria-pressed={selected}
          aria-label={t("view.operations.action_select", "Auswählen")}
          className={cn(
            "grid h-4 w-4 shrink-0 cursor-pointer place-items-center rounded-[4px] border transition",
            selected
              ? "border-[var(--ds-text-primary)] bg-[var(--ds-text-primary)] text-[var(--ds-bg-surface)]"
              : "border-[var(--ds-border-strong)] text-transparent opacity-0 focus-visible:opacity-100 group-hover:opacity-100",
          )}
        >
          <Check className="h-3 w-3" aria-hidden />
        </button>
      </div>

      {subtasks > 0 ? (
        <div className="flex items-center gap-2 text-xs text-[var(--ds-text-muted)]">
          <Meter percent={(subtasksDone / subtasks) * 100} className="flex-1" />
          <span>
            {subtasksDone} von {subtasks}
          </span>
        </div>
      ) : null}

      {stalled !== null ? (
        <p className="text-xs font-medium text-[var(--ds-danger)]">Hängt seit {stalled < 120 ? `${stalled} Minuten` : `${Math.floor(stalled / 60)} Stunden`}</p>
      ) : null}
      {String(task.status ?? "").toLowerCase() === "failed" ? <p className="text-xs font-medium text-[var(--ds-danger)]">Fehlgeschlagen</p> : null}

      {forYou && !awaitingApproval && !openDecision ? (
        <div className="flex flex-wrap gap-1">
          {forYou.actions.map((action) => (
            <ActionBadge key={action} action={action} />
          ))}
        </div>
      ) : null}

      {awaitingApproval ? (
        <Button
          size="sm"
          variant="primary"
          disabled={busy}
          className="self-start"
          onClick={(event) => {
            event.stopPropagation();
            if (onQuickApprove) onQuickApprove(task.id);
            else openTask();
          }}
        >
          Freigeben und starten
        </Button>
      ) : openDecision ? (
        <Button
          size="sm"
          variant="primary"
          disabled={busy}
          className="self-start"
          onClick={(event) => {
            event.stopPropagation();
            openTask();
          }}
        >
          {forYou ? buttonLabel(forYou.actions) : "Prüfen und freigeben"}
        </Button>
      ) : column === "review" && onQuickAccept && !hasDecision ? (
        <Button
          size="sm"
          variant="secondary"
          disabled={busy || importingWf}
          className="self-start"
          onClick={async (event) => {
            event.stopPropagation();
            if (extractedWf) {
              setImportingWf(true);
              try {
                await saveExtractedWorkflowTemplate(extractedWf);
              } finally {
                setImportingWf(false);
              }
            }
            onQuickAccept(task.id);
          }}
        >
          {extractedWf ? <Workflow className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}
          {extractedWf ? (importingWf ? "Wird übernommen …" : "Als Workflow übernehmen") : "Abnehmen"}
        </Button>
      ) : null}

      <div className="flex min-w-0 items-center gap-1.5">
        <AssigneeAvatar name={name} avatar={task.assignee_avatar} />
        <span className="min-w-0 flex-1 truncate text-xs text-[var(--ds-text-muted)]">{name}</span>
        {tags[0] ? <Chip title={tags.join(", ")}>{tags[0]}</Chip> : null}
        {due.text ? <Chip tone={due.overdue ? "bad" : "neutral"}>{due.text}</Chip> : null}
        {priority > 0 ? <Chip tone={priority > 1 ? "bad" : "warn"}>{priorityShort(priority)}</Chip> : null}
      </div>
    </article>
  );
}

/** Karten sind teuer genug für memo: bei Drag-/Drop-Rendern des Boards bleiben sie stehen. */
export const KanbanCard = memo(KanbanCardView);
KanbanCard.displayName = "KanbanCard";
