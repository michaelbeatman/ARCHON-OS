import { useMemo, useState } from "react";
import { AlertOctagon, CheckCircle2, ChevronRight, CheckSquare, Clock, Folder, Workflow } from "lucide-react";
import { Badge } from "@/components/ui";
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
  priorityTone,
  type ColumnId,
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeLabel,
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
  onQuickApprove?: () => void;
  onQuickAccept?: () => void;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
}

function formatShortDateTime(raw: unknown): string {
  if (!raw) return "";
  const num = Number(raw);
  const d = Number.isFinite(num) && num > 1_000_000_000 ? new Date(num < 1e12 ? num * 1000 : num) : new Date(String(raw));
  if (Number.isNaN(d.getTime())) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}.${mm}. ${hh}:${min}`;
}

export function KanbanCard({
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
  const rec = task as Record<string, unknown>;
  const description = String(rec.description ?? rec.body ?? rec.prompt ?? "").trim();
  const projectLabel = String(rec.project_folder ?? rec.project_id ?? "").trim();
  const modelLabel = String(rec.model ?? rec.model_override ?? "").trim();
  const createdLabel = formatShortDateTime(task.created_at);

  // Wartet die Karte auf den Menschen, führt sie in dasselbe Werkzeug wie „Human Interaction“.
  const { items, open } = useForYou();
  const forYou = items?.find((entry) => entry.id === task.id);
  const openTask = () => (forYou ? open(forYou) : onOpen());

  const handleOpen = () => {
    if (window.getSelection()?.toString().trim()) return;
    openTask();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      draggable={!busy && !hasDecision}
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
        "os-card group relative flex cursor-pointer flex-col gap-2 rounded-xl border p-3 shadow-xs transition",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
        selected
          ? "border-[var(--ds-accent)] bg-[var(--accent-soft)]"
          : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] hover:border-[var(--ds-border-strong)] hover:shadow-sm",
        busy && "opacity-50",
      )}
    >
      {/* Titel + Auswahl-Checkbox rechts (wie Legacy) */}
      <div className="flex items-start justify-between gap-2">
        <p className="min-w-0 flex-1 text-xs font-bold leading-snug text-[var(--ds-text-primary)] line-clamp-2">
          {taskTitle(task)}
        </p>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onToggleSelect();
          }}
          aria-pressed={selected}
          aria-label={t("view.operations.action_select", "Auswählen")}
          className={cn(
            "shrink-0 rounded p-0.5 transition cursor-pointer",
            selected
              ? "text-[var(--ds-accent)]"
              : "text-[var(--ds-text-muted)] opacity-40 group-hover:opacity-100 hover:text-[var(--ds-text-primary)]",
          )}
        >
          <CheckSquare className={cn("w-3.5 h-3.5", selected && "fill-current")} />
        </button>
      </div>

      {/* Meta-Zeile: ID + Datum + Priorität */}
      <div className="flex flex-wrap items-center gap-1.5 text-xs font-mono font-sans!">
        <span className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 text-[var(--ds-text-muted)]">
          {truncate(task.id, 18)}
        </span>
        {createdLabel && (
          <span className="inline-flex items-center gap-1 rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 text-[var(--ds-text-muted)]">
            <Clock className="h-2.5 w-2.5" />
            {createdLabel}
          </span>
        )}
        <Badge tone={priorityTone(priority)} className="text-xs font-mono font-sans!">
          {priorityShort(priority)}
        </Badge>
      </div>

      {modelLabel && (
        <div>
          <span className="inline-block max-w-full truncate rounded border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-text-secondary)]">
            {truncate(modelLabel, 26)}
          </span>
        </div>
      )}

      {/* Beschreibungsvorschau */}
      {description && (
        <p className="text-xs leading-snug text-[var(--ds-text-secondary)] line-clamp-3">
          {description}
        </p>
      )}

      {/* Projekt-Ordner-Badge */}
      {projectLabel && (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-[var(--ds-bg-subtle)] px-2 py-1 font-mono font-sans! text-xs text-[var(--ds-text-secondary)]">
          <Folder className="h-3 w-3 shrink-0 text-[var(--ds-warning)]" />
          <span className="truncate">{projectLabel}</span>
        </div>
      )}

      {forYou && (
        <div className="flex flex-wrap gap-1">
          {forYou.actions.map((action) => (
            <ActionBadge key={action} action={action} />
          ))}
        </div>
      )}

      {/* Orangefarbener 1-Klick-Freigabe-Button bei ausstehendem HITL */}
      {awaitingApproval && (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            if (onQuickApprove) onQuickApprove();
            else onOpen();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-600 disabled:opacity-50"
        >
          <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
          <span>Freigeben &amp; starten</span>
        </button>
      )}

      {/* Entscheidungen werden im geöffneten Fenster geprüft und freigegeben */}
      {openDecision && !awaitingApproval && (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            openTask();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-600 disabled:opacity-50"
        >
          <AlertOctagon className="h-3.5 w-3.5 shrink-0" />
          <span>{forYou ? buttonLabel(forYou.actions) : "Prüfen und freigeben"}</span>
        </button>
      )}

      {/* Grüner 1-Klick-Abnehmen-Button in Review & QA (bei Workflow-JSON inkl. automatischem Import) */}
      {column === "review" && onQuickAccept && !awaitingApproval && !hasDecision && (
        <button
          type="button"
          disabled={busy || importingWf}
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
            onQuickAccept();
          }}
          className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2.5 py-1 text-xs font-semibold text-[var(--ds-success)] transition hover:bg-[var(--ds-bg-subtle)] dark:text-[var(--ds-success)] disabled:opacity-50"
        >
          {extractedWf ? (
            <>
              <Workflow className="h-3.5 w-3.5 shrink-0" />
              <span>{importingWf ? "Übernehme Workflow…" : "Als Workflow übernehmen & abnehmen"}</span>
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              <span>Abnehmen → Erledigt</span>
            </>
          )}
        </button>
      )}

      {/* Footer: Avatar + Agent + Tags + Pfeil */}
      <div className="mt-0.5 flex items-center justify-between gap-1.5 border-t border-[var(--ds-border)]/60 pt-2">
        <span className="flex min-w-0 items-center gap-1.5">
          <AssigneeAvatar name={name} avatar={task.assignee_avatar} />
          <span className="truncate text-xs font-medium text-[var(--ds-text-secondary)]">
            {truncate(name, 22)}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1">
          {tags.slice(0, 1).map((tag) => (
            <span
              key={tag}
              className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-accent)]"
            >
              #{truncate(tag, 12)}
            </span>
          ))}
          <ChevronRight className="h-3.5 w-3.5 text-[var(--ds-text-muted)]" />
        </span>
      </div>
    </div>
  );
}
