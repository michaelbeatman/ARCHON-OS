/** Rechte Spalte des Aufgabenfensters: wer, Stand, Priorität, Frist, Projekt, Schlagworte und Aktionen. */

import { useState } from "react";
import { Mic, Play, RefreshCw, ScanSearch, Send, X } from "lucide-react";
import { Button, Chip } from "@/components/ui";
import type { AgentProfile, KanbanTask } from "@/lib/api";
import { cn } from "@/lib/cn";
import { goTo } from "@/lib/navigate";
import { AssigneeAvatar } from "@/views/operations/Feedback";
import { assigneeLabel, taskTags } from "@/views/operations/format";
import { TASK_PRIORITIES } from "@/views/operations/newTaskModel";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { normalizePriority, taskProject, type TFn } from "@/views/operations/shared";

const STATUS_OPTIONS = [
  { value: "todo", label: "Zu erledigen" },
  { value: "in_progress", label: "In Arbeit" },
  { value: "review", label: "Prüfung" },
  { value: "blocked", label: "Wartet auf dich" },
  { value: "done", label: "Fertig" },
];

export function statusLabel(status: string): string {
  if (status === "failed") return "Fehlgeschlagen";
  return STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status;
}

export interface TaskPropertiesProps {
  task: KanbanTask;
  status: string;
  profiles: readonly AgentProfile[];
  busy: boolean;
  /** Freigabe-Aufgaben eines Workflows ändern ihren Stand nur über die Entscheidung. */
  locked: boolean;
  t: TFn;
  onEdit: (changes: Record<string, unknown>) => void;
  onMeta: (meta: { due?: string; clear_due?: boolean; tags?: string[] }) => void;
  onStatusChange: (status: string) => void;
  onRetry: () => void;
  onReview: () => void;
  onVoiceOver: () => void;
}

export function TaskProperties(props: TaskPropertiesProps) {
  const { task, status, profiles, busy, locked, t, onEdit, onMeta, onStatusChange } = props;
  const running = status === "in_progress";
  const frozen = busy || locked || running;
  const priority = normalizePriority(task.priority);
  const project = taskProject(task);
  const model = String(task.model_override ?? "").trim();
  const assignee = String(task.assignee ?? "");

  return (
    <div className="flex flex-col gap-3.5">
      <TaskField label="Wer macht es?" htmlFor="task-assignee" hint={running ? "Änderbar, sobald die Aufgabe nicht mehr läuft" : undefined}>
        <div className="flex items-center gap-2">
          <AssigneeAvatar name={assigneeLabel(task, t)} avatar={task.assignee_avatar} size="sm" />
          <select
            id="task-assignee"
            value={assignee}
            disabled={frozen}
            onChange={(e) => onEdit({ assignee: e.target.value })}
            className={cn(FIELD_CLASS, "cursor-pointer disabled:cursor-default")}
          >
            {!assignee ? <option value="">Archon entscheidet</option> : null}
            {assignee && !profiles.some((p) => p.id === assignee) ? <option value={assignee}>{assigneeLabel(task, t)}</option> : null}
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.person_name || p.name || p.id}
              </option>
            ))}
          </select>
        </div>
      </TaskField>

      <div className="grid grid-cols-2 gap-3">
        <TaskField label="Status" htmlFor="task-status">
          {locked ? (
            <div className={cn(FIELD_CLASS, "flex items-center")}>{statusLabel(status)}</div>
          ) : (
            <select
              id="task-status"
              value={STATUS_OPTIONS.some((o) => o.value === status) ? status : "todo"}
              disabled={busy}
              onChange={(e) => onStatusChange(e.target.value)}
              className={cn(FIELD_CLASS, "cursor-pointer")}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          )}
        </TaskField>
        <TaskField label="Modell">
          <div className={cn(FIELD_CLASS, "flex items-center")} title={model || "Archon wählt das Modell des Agenten"}>
            <span className="truncate">{model || "Automatisch"}</span>
          </div>
        </TaskField>
      </div>

      <TaskField label="Priorität">
        <div role="radiogroup" aria-label="Priorität" className="flex rounded-[10px] bg-[var(--ds-bg-subtle)] p-[3px]">
          {TASK_PRIORITIES.map((option) => {
            const active = priority === Number(option.id);
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={active}
                disabled={frozen}
                onClick={() => onEdit({ priority: Number(option.id) })}
                className={cn(
                  "flex-1 cursor-pointer rounded-[8px] py-1.5 text-[13px] disabled:cursor-default",
                  active
                    ? "bg-[var(--ds-bg-surface)] font-semibold shadow-[0_1px_3px_rgba(15,23,42,.15)]"
                    : "text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
                )}
              >
                {option.label}
              </button>
            );
          })}
        </div>
      </TaskField>

      <div className="grid grid-cols-2 gap-3">
        <TaskField label="Fällig" htmlFor="task-due">
          <input
            key={String(task.due_date ?? "")}
            id="task-due"
            type="date"
            defaultValue={String(task.due_date ?? "")}
            disabled={busy}
            onBlur={(e) => {
              const due = e.target.value;
              if (due !== String(task.due_date ?? "")) onMeta(due ? { due } : { clear_due: true });
            }}
            className={FIELD_CLASS}
          />
        </TaskField>
        <TaskField label="Projekt">
          {project ? (
            <button
              type="button"
              onClick={() => goTo("/app/operations?tab=projects")}
              title={project}
              className={cn(FIELD_CLASS, "cursor-pointer truncate text-left")}
            >
              {project}
            </button>
          ) : (
            <div className={cn(FIELD_CLASS, "flex items-center text-[var(--ds-text-muted)]!")}>Keins</div>
          )}
        </TaskField>
      </div>

      <TagField key={taskTags(task).join("|")} tags={taskTags(task)} busy={busy} onChange={(tags) => onMeta({ tags })} />

      {locked ? null : <TaskActions {...props} />}
    </div>
  );
}

function TagField({ tags, busy, onChange }: { tags: string[]; busy: boolean; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState("");
  const add = () => {
    const tag = text.trim().replace(/,$/, "");
    setText("");
    if (tag && !tags.includes(tag)) onChange([...tags, tag]);
  };
  return (
    <TaskField label="Schlagworte" htmlFor="task-tags">
      <div className={cn(FIELD_CLASS, "flex h-auto! min-h-[38px] flex-wrap items-center gap-1.5 py-1.5!")}>
        {tags.map((tag) => (
          <Chip key={tag}>
            {tag}
            <button
              type="button"
              disabled={busy}
              aria-label={`${tag} entfernen`}
              onClick={() => onChange(tags.filter((x) => x !== tag))}
              className="cursor-pointer text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
            >
              <X className="h-3 w-3" />
            </button>
          </Chip>
        ))}
        <input
          id="task-tags"
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Hinzufügen"
          style={{ outline: "none", boxShadow: "none" }}
          className="min-w-[80px] flex-1 bg-transparent text-[13px]"
        />
      </div>
    </TaskField>
  );
}

function TaskActions({ status, busy, onStatusChange, onRetry, onReview, onVoiceOver }: TaskPropertiesProps) {
  return (
    <div className="flex flex-wrap gap-2 pt-1">
      <Button size="sm" disabled={busy || status === "in_progress"} onClick={() => onStatusChange("in_progress")}>
        <Play className="h-3.5 w-3.5" />
        Starten
      </Button>
      <Button size="sm" disabled={busy} onClick={onRetry}>
        <RefreshCw className="h-3.5 w-3.5" />
        Wiederholen
      </Button>
      {status !== "review" ? (
        <Button size="sm" disabled={busy} onClick={() => onStatusChange("review")} title="In die Spalte Prüfung legen">
          <Send className="h-3.5 w-3.5" />
          Zur Prüfung
        </Button>
      ) : null}
      <Button size="sm" disabled={busy} onClick={onReview} title="Ein zweiter Agent prüft das Ergebnis unabhängig">
        <ScanSearch className="h-3.5 w-3.5" />
        Review
      </Button>
      <Button size="sm" disabled={busy} onClick={onVoiceOver}>
        <Mic className="h-3.5 w-3.5" />
        VoiceOver
      </Button>
    </div>
  );
}
