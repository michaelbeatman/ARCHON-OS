/**
 * Archiv-Banner im Aufgabenfenster: macht den Schreibschutz sichtbar und legt
 * ueber `POST /api/operations/kanban/tasks` eine Vollkopie in To-Do an
 * (Legacy `cloneArchivedKanbanTask`). Das Original bleibt unveraendert.
 */

import { useState } from "react";
import { CopyPlus, Lock } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch, type KanbanCreateTaskResponse, type KanbanTask } from "@/lib/api";
import { ACTION_TIMEOUT_MS, TASKS_API } from "@/views/operations/shared";
import { buildClonePayload, isArchivedStatus } from "@/views/operations/TaskDetailModel";

export interface TaskDetailArchiveProps {
  task: KanbanTask;
}

export function TaskDetailArchive({ task }: TaskDetailArchiveProps) {
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (!isArchivedStatus(task.status)) return null;

  const clone = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<KanbanCreateTaskResponse>(TASKS_API, {
        method: "POST",
        body: buildClonePayload(task as Record<string, unknown>),
        timeoutMs: ACTION_TIMEOUT_MS,
      });
      if (res?.status !== "success") {
        throw new Error(res?.message || "Kopie konnte nicht erstellt werden.");
      }
      setCreatedId(String(res.task_id ?? ""));
      window.dispatchEvent(new Event("archon:kanban-refresh"));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kopie konnte nicht erstellt werden.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[var(--ds-warning)] bg-[var(--ds-warning-soft)] px-4 py-3 text-xs">
      <div className="flex min-w-0 items-center gap-2 text-[var(--ds-text-primary)]">
        <Lock className="h-4 w-4 shrink-0" />
        <span>
          Archiviert (schreibgeschützt) — Das Original bleibt unverändert.
          {createdId ? ` Kopie ${createdId} in To-Do angelegt.` : ""}
        </span>
      </div>
      {createdId ? null : (
        <Button size="sm" variant="primary" disabled={busy} onClick={() => void clone()}>
          <CopyPlus className="h-3.5 w-3.5" />
          {busy ? "Wird kopiert …" : "Kopie nach To-Do anlegen"}
        </Button>
      )}
      {error ? (
        <p role="alert" className="w-full text-xs font-medium text-[var(--ds-danger)]">
          {error}
        </p>
      ) : null}
    </section>
  );
}
