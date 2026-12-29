import { useEffect, useState } from "react";
import { apiFetch, type AgentProfile } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { NewTaskModal } from "@/views/operations/NewTaskModal";
import { COLUMNS, TASKS_API, type ColumnId } from "@/views/operations/shared";

export interface NewTaskDialogProps {
  detail?: { args?: unknown[]; assignee?: string } | null;
  onClose: () => void;
}

/**
 * Globaler Host-Wrapper für NewTaskModal, damit „Aufgabe erstellen“-Buttons
 * aus Inbox, Agentenkader-Operations-Tab und Org-Hierarchie überall funktionieren.
 */
export function NewTaskDialog({ detail, onClose }: NewTaskDialogProps) {
  const { t } = useI18n();
  const [profiles, setProfiles] = useState<AgentProfile[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch<{ profiles?: AgentProfile[] }>("/api/hermes/profiles?include_inactive=0")
      .then((res) => {
        if (alive && Array.isArray(res?.profiles)) setProfiles(res.profiles);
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
  const initialColumn: ColumnId = isColumn ? (first as ColumnId) : "todo";
  const assignee =
    typeof detail?.assignee === "string" && detail.assignee
      ? detail.assignee
      : isColumn && second
        ? second
        : "";
  const initialTitle = isColumn ? "" : first;
  const initialBody = isColumn ? "" : second;

  const handleCreate = (payload: Record<string, unknown>) => {
    setBusy(true);
    apiFetch<{ task_id?: string }>(TASKS_API, {
      method: "POST",
      body: payload,
    })
      .then(() => {
        window.dispatchEvent(new CustomEvent("archon:ops-task-created"));
        onClose();
      })
      .catch((err) => {
        // eslint-disable-next-line no-console
        console.error("[NewTaskDialog] Task konnte nicht erstellt werden:", err);
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <NewTaskModal
      open
      initialColumn={initialColumn}
      initialTitle={initialTitle}
      initialBody={initialBody}
      initialAssignee={assignee}
      profiles={profiles}
      busy={busy}
      t={(k, fallback) => t(k, fallback ?? k)}
      onClose={onClose}
      onCreate={handleCreate}
    />
  );
}
