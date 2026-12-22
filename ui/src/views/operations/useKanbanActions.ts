import { useCallback } from "react";
import {
  apiFetch,
  type KanbanBulkResponse,
  type KanbanCreateTaskResponse,
  type KanbanMetaResponse,
  type KanbanQualityReviewResponse,
  type KanbanStatusUpdateResponse,
} from "@/lib/api";
import {
  ACTION_TIMEOUT_MS,
  BULK_API,
  KANBAN_API,
  META_API,
  REVIEW_TIMEOUT_MS,
  TASKS_API,
  type ColumnId,
} from "@/views/operations/shared";
import { sanitizeLimits } from "@/views/operations/format";
import type { BulkOutcome } from "@/views/operations/useKanban";

/**
 * Alle Schreibwege des Boards an einer Stelle — getrennt vom Ladepfad,
 * damit `useKanban()` lesbar bleibt und jede Aktion dieselbe `run()`-Huelle
 * (busy, Fehler, Reload) benutzt.
 */
export interface KanbanActionsHost {
  detailId: string | null;
  /** Setzt busy, faengt Fehler, laedt Board + Detail neu. */
  run: <T>(
    request: () => Promise<T>,
    options?: { message?: string; reloadBoard?: boolean; refreshDetail?: boolean },
  ) => Promise<boolean>;
  setNotice: (message: string | null) => void;
  setBulk: (outcome: BulkOutcome | null) => void;
  markPending: (taskId: string, active: boolean) => void;
}

export function useKanbanActions(host: KanbanActionsHost) {
  const { detailId, run, setNotice, setBulk, markPending } = host;

  const moveTask = useCallback(
    async (taskId: string, column: ColumnId, status: string) => {
      markPending(taskId, true);
      const ok = await run(
        () =>
          apiFetch<KanbanStatusUpdateResponse>(`${TASKS_API}/${encodeURIComponent(taskId)}/status`, {
            method: "PATCH",
            body: { status, source: "kanban-ui" },
            timeoutMs: ACTION_TIMEOUT_MS,
          }),
        { refreshDetail: true },
      );
      markPending(taskId, false);
      // `column` ist nur fuer die optimistische Vorschau relevant; der Server
      // kennt den Maschinen-Status, nicht die sichtbare Spalte.
      void column;
      return ok;
    },
    [markPending, run],
  );

  const createTask = useCallback(
    (payload: Record<string, unknown>) =>
      run(
        async () => {
          const res = await apiFetch<KanbanCreateTaskResponse>(TASKS_API, {
            method: "POST",
            body: payload,
            timeoutMs: ACTION_TIMEOUT_MS,
          });
          if (res?.task_id) setNotice(`Task ${res.task_id} angelegt.`);
        },
        { refreshDetail: false },
      ),
    [run, setNotice],
  );

  const addComment = useCallback(
    (body: string) =>
      run(
        async () => {
          if (!detailId) throw new Error("Kein Task geöffnet.");
          // Der Autor bleibt beim Operator-Label: der Server liest den Actor
          // aus der Session, der Body traegt nur den Text.
          await apiFetch(`${TASKS_API}/${encodeURIComponent(detailId)}/comments`, {
            method: "POST",
            body: { author: "Master Architect", body },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
        },
        { reloadBoard: false, refreshDetail: true },
      ),
    [detailId, run],
  );

  /**
   * 4-Augen-Review starten. Der Body darf nur noch `comment` tragen —
   * `force_verdict` wurde mit H-14-2/F022 entfernt (`operations_review.py:40`),
   * ein Override laeuft ueber `/quality-review/override`.
   */
  const runQualityReview = useCallback(
    () =>
      run(
        async () => {
          if (!detailId) throw new Error("Kein Task geöffnet.");
          const res = await apiFetch<KanbanQualityReviewResponse>(
            `${TASKS_API}/${encodeURIComponent(detailId)}/quality-review`,
            { method: "POST", body: {}, timeoutMs: REVIEW_TIMEOUT_MS },
          );
          const verdict = res?.quality_review?.status ?? "";
          setNotice(verdict ? `Review: ${verdict}` : "Review abgeschlossen.");
        },
        { refreshDetail: true },
      ),
    [detailId, run, setNotice],
  );

  const approveTask = useCallback(
    (taskId: string) =>
      run(
        () =>
          apiFetch(`${TASKS_API}/${encodeURIComponent(taskId)}/approve`, {
            method: "POST",
            timeoutMs: ACTION_TIMEOUT_MS,
          }),
        { refreshDetail: true },
      ),
    [run],
  );

  const decideTask = useCallback(
    (taskId: string, decision: "approve" | "reject") =>
      run(
        async () => {
          const res = await apiFetch<{ status?: string; ergebnis?: string }>("/api/decisions/decide", {
            method: "POST",
            body: { task_id: taskId, decision },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
          setNotice(
            decision === "approve"
              ? res?.ergebnis || "Freigabe erteilt."
              : res?.ergebnis || "Entscheidung abgelehnt (Workflow-Lauf beendet).",
          );
        },
        { refreshDetail: true },
      ),
    [run, setNotice],
  );

  /**
   * HITL-Aufloesung. `override` ist bewusst NICHT verdrahtet: der Server
   * verlangt Passkey-Proof, echtes Proof-Kommando und Cross-Modell-Call und
   * sperrt sonst auf `blocked` (`archon/routers/kanban.py:298`).
   */
  const resolveHitl = useCallback(
    (taskId: string, action: "retry" | "abort") =>
      run(
        () =>
          apiFetch(`${KANBAN_API}/tasks/${encodeURIComponent(taskId)}/hitl`, {
            method: "POST",
            body: { action },
            timeoutMs: ACTION_TIMEOUT_MS,
          }),
        { refreshDetail: true },
      ),
    [run],
  );

  const bulkAction = useCallback(
    async (
      ids: string[],
      action: "move" | "assign" | "tag" | "delete",
      payload: Record<string, unknown>,
      label: string,
      onDone?: () => void,
    ) => {
      if (ids.length === 0) return false;
      let outcome: KanbanBulkResponse | undefined;
      const ok = await run(
        async () => {
          outcome = await apiFetch<KanbanBulkResponse>(BULK_API, {
            method: "POST",
            body: { task_ids: ids, action, payload },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
        },
        { message: label },
      );
      if (ok) {
        if (outcome?.undo_token) {
          setBulk({ token: outcome.undo_token, count: outcome.affected_count ?? ids.length, label });
        }
        onDone?.();
      }
      return ok;
    },
    [run, setBulk],
  );

  const undoBulk = useCallback(
    async (token: string | null) => {
      if (!token) return false;
      const ok = await run(
        () =>
          apiFetch(`${BULK_API}/undo`, {
            method: "POST",
            body: { undo_token: token },
            timeoutMs: ACTION_TIMEOUT_MS,
          }),
        { message: "Aktion rückgängig gemacht." },
      );
      if (ok) setBulk(null);
      return ok;
    },
    [run, setBulk],
  );

  const saveWip = useCallback(
    (limits: Record<string, number>) =>
      run(
        () =>
          apiFetch<KanbanMetaResponse>(META_API, {
            method: "POST",
            body: { kind: "task", limits: sanitizeLimits(limits) },
            timeoutMs: ACTION_TIMEOUT_MS,
          }),
        { message: "WIP-Limits gespeichert." },
      ),
    [run],
  );

  return { moveTask, createTask, addComment, runQualityReview, approveTask, decideTask, resolveHitl, bulkAction, undoBulk, saveWip };
}
