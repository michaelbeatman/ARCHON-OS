import { useEffect, useState } from "react";
import { apiFetch, type AgentProfile } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { NewTaskModal } from "@/views/operations/NewTaskModal";
import { describeError } from "@/views/operations/errors";
import { COLUMNS, PROFILES_API, TASKS_API } from "@/views/operations/shared";

export interface NewTaskDialogProps {
  detail?: { args?: unknown[]; assignee?: string; project?: { id: string; title: string } } | null;
  onClose: () => void;
}

/**
 * Globaler Host-Wrapper für NewTaskModal, damit „Aufgabe erstellen“-Buttons
 * aus Inbox, Agentenkader-Operations-Tab und Org-Hierarchie überall funktionieren.
 */
export function NewTaskDialog({ detail, onClose }: NewTaskDialogProps) {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState<AgentProfile[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    apiFetch<AgentProfile[]>(`${PROFILES_API}?active_only=true`)
      .then((res) => {
        if (alive && Array.isArray(res)) setProfiles(res);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const args = detail?.args ?? [];
  const first = typeof args[0] === "string" ? args[0] : "";
  const second = typeof args[1] === "string" ? args[1] : "";
  const isColumn = COLUMNS.some((c) => c.id === first);
  const assignee =
    typeof detail?.assignee === "string" && detail.assignee
      ? detail.assignee
      : isColumn && second
        ? second
        : "";
  const initialTitle = isColumn ? "" : first;
  const initialBody = isColumn ? "" : second;

  const handleCreate = async (payload: Record<string, unknown>) => {
    setError(null);
    try {
      await apiFetch<{ task_id?: string }>(TASKS_API, { method: "POST", body: detail?.project ? { ...payload, project_id: detail.project.id } : payload });
    } catch (err) {
      setError(describeError(err)?.message ?? null);
      return false;
    }
    window.dispatchEvent(new CustomEvent("archon:ops-task-created"));
    onClose();
    return true;
  };

  return (
    <NewTaskModal
      open
      initialTitle={initialTitle}
      initialBody={initialBody}
      initialAssignee={assignee}
      projectTitle={detail?.project?.title}
      profiles={profiles}
      busy={false}
      error={error}
      // Das Prompt Studio öffnet im selben Host und würde diesen Dialog samt Text schließen.
      promptStudio={false}
      t={(k, fallback) => t(k, fallback ?? k)}
      onClose={onClose}
      onCreate={handleCreate}
    />
  );
}
