import { useCallback } from "react";
import {
  ApiError,
  apiFetch,
  type KanbanBulkResponse,
  type KanbanCreateTaskResponse,
  type KanbanMetaResponse,
  type KanbanQualityReviewResponse,
  type KanbanStatusUpdateResponse,
  type KanbanTask,
  type KanbanTaskDetailResponse,
} from "@/lib/api";
import { decisionProof, needsPasskey } from "@/lib/api/decisionProof";
import { approveRequest } from "@/views/approvals/approveRequest";
import { requirePasskeyProof } from "@/views/settings/webauthn";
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
  getDisplayedTask?: (taskId: string) => KanbanTask | undefined;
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
  const { detailId, getDisplayedTask, run, setNotice, setBulk, markPending } = host;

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
          }).catch((err: unknown) => {
            if (!needsPasskey(err)) throw err;
            return approveRequest(`kanban:${taskId}`);
          }),
        { refreshDetail: true },
      ),
    [run],
  );

  const decideTask = useCallback(
    (taskId: string, decision: "approve" | "reject") =>
      run(
        async () => {
          const displayedTask = getDisplayedTask?.(taskId);
          const displayedDec =
            displayedTask?.decision && typeof displayedTask.decision === "object"
              ? displayedTask.decision
              : null;
          let contentHash = String(displayedDec?.content_hash ?? "").trim();
          let proofToken: string | null = null;
          let typ = "";
          let refId = "";
          if (decision === "approve") {
            typ = String(displayedDec?.typ ?? "");
            refId = String(displayedDec?.ref_id ?? "");
            if (!typ || !refId || !contentHash) {
              const detail = await apiFetch<KanbanTaskDetailResponse>(
                `${TASKS_API}/${encodeURIComponent(taskId)}`,
                { timeoutMs: ACTION_TIMEOUT_MS },
              );
              const rec = (detail?.task ?? {}) as Record<string, unknown>;
              const dec = (rec.decision && typeof rec.decision === "object"
                ? (rec.decision as Record<string, unknown>)
                : null);
              const loadedHash = String(dec?.content_hash ?? "").trim();
              if (contentHash && loadedHash && loadedHash !== contentHash) {
                throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Bitte neu laden und erneut prüfen.");
              }
              if (!contentHash) contentHash = loadedHash;
              typ = typ || String(dec?.typ ?? "");
              refId = refId || String(dec?.ref_id ?? taskId);
            }
            if (!contentHash) {
              throw new Error("Inhalts-Prüfwert fehlt in der Anzeige — bitte Board neu laden.");
            }
            if (typ && refId) {
              const query = new URLSearchParams({ typ, ref: refId, task_id: taskId });
              const meta = await apiFetch<{ action: string; content_hash?: string }>(
                `/api/decisions/proof-action?${query}`,
              );
              if (meta.content_hash && meta.content_hash !== contentHash) {
                throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Aufgabe wurde neu geladen — bitte erneut prüfen.");
              }
              if (["permission_gate", "mission_freigabe", "boardroom_no_consensus", "synthesis_freigabe"].includes(typ)) {
                const me = await apiFetch<{ user?: { id?: string; username?: string } }>("/api/auth/me");
                const uid = String(me.user?.id || me.user?.username || "").trim();
                const proof = await requirePasskeyProof(uid, "all", meta.action, refId, false, {
                  contentHash,
                  taskId,
                });
                proofToken = proof.proofToken;
              }
            }
          }
          try {
            const send = () =>
              apiFetch<{ status?: string; ergebnis?: string }>("/api/decisions/decide", {
                method: "POST",
                body: {
                  task_id: taskId,
                  decision,
                  ...(contentHash ? { content_hash: contentHash } : {}),
                  ...(proofToken ? { passkey_proof_token: proofToken } : {}),
                },
                headers: {
                  ...(contentHash ? { "x-content-hash": contentHash } : {}),
                  ...(proofToken ? { "x-passkey-proof": proofToken } : {}),
                },
                timeoutMs: ACTION_TIMEOUT_MS,
              });
            const res = await send().catch(async (err: unknown) => {
              // Ob ein Haltepunkt den Passkey braucht, haengt an der Schutzstufe und steht nur auf dem Server.
              if (decision !== "approve" || proofToken || !typ || !refId || !needsPasskey(err)) throw err;
              proofToken = await decisionProof(typ, refId, taskId, contentHash);
              return send();
            });
            setNotice(
              decision === "approve"
                ? res?.ergebnis || "Freigabe erteilt."
                : res?.ergebnis || "Entscheidung abgelehnt (Workflow-Lauf beendet).",
            );
          } catch (err) {
            if (err instanceof ApiError && err.status === 409) {
              throw new Error("Der Inhalt dieser Freigabe hat sich geändert. Aufgabe wurde neu geladen — bitte erneut prüfen.");
            }
            throw err;
          }
        },
        { refreshDetail: true },
      ),
    [getDisplayedTask, run, setNotice],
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

  /** Auftragstext, Agent, Priorität oder Modell nachträglich ändern. */
  const editTask = useCallback(
    (taskId: string, changes: Record<string, unknown>) =>
      run(
        () => apiFetch(`${TASKS_API}/${encodeURIComponent(taskId)}`, { method: "PATCH", body: changes, timeoutMs: ACTION_TIMEOUT_MS }),
        { refreshDetail: true },
      ),
    [run],
  );

  /** Fälligkeit und Schlagworte liegen im Beiblatt der Aufgabe. */
  const saveTaskMeta = useCallback(
    (taskId: string, meta: { due?: string; clear_due?: boolean; tags?: string[] }) =>
      run(
        () => apiFetch(META_API, { method: "POST", body: { kind: "task", task_id: taskId, ...meta }, timeoutMs: ACTION_TIMEOUT_MS }),
        { refreshDetail: true },
      ),
    [run],
  );

  /** Kommentar, dieselbe Anweisung in den Auftrag und neu starten: Agenten lesen nur den Auftrag. */
  const sendRework = useCallback(
    (task: KanbanTask, text: string) =>
      run(
        async () => {
          const path = `${TASKS_API}/${encodeURIComponent(task.id)}`;
          const body = `${String(task.body ?? "").trim()}\n\nNachbesserung vom ${new Date().toLocaleDateString("de-DE")}: ${text}`.trim();
          await apiFetch(path, { method: "PATCH", body: { body }, timeoutMs: ACTION_TIMEOUT_MS });
          await apiFetch(`${path}/comments`, {
            method: "POST",
            body: { author: "Master Architect", body: text },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
          await apiFetch(`${path}/status`, {
            method: "PATCH",
            body: { status: "in_progress", source: "kanban-ui" },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
        },
        { refreshDetail: true, message: "Nachbesserung läuft." },
      ),
    [run],
  );

  /** Bewertung in den Lernspeicher, sichtbar auch im Verlauf. */
  const rateResult = useCallback(
    (task: KanbanTask, good: boolean, correction: string) =>
      run(
        async () => {
          await apiFetch("/api/operations/feedback", {
            method: "POST",
            body: {
              agent_id: String(task.assignee ?? "default"),
              task_id: task.id,
              score: good ? 1 : -1,
              comment: correction || undefined,
              corrected_text: correction || undefined,
              task_prompt: String(task.body ?? task.title ?? ""),
              source: "kanban_card",
            },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
          await apiFetch(`${TASKS_API}/${encodeURIComponent(task.id)}/comments`, {
            method: "POST",
            body: { author: "Master Architect", body: good ? "Ergebnis ist gut." : `Ergebnis braucht Korrektur: ${correction}` },
            timeoutMs: ACTION_TIMEOUT_MS,
          });
        },
        { reloadBoard: false, refreshDetail: true, message: "Bewertung im Lernspeicher abgelegt." },
      ),
    [run],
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
        { message: "Höchstzahl je Spalte gespeichert." },
      ),
    [run],
  );

  return { moveTask, createTask, addComment, runQualityReview, approveTask, decideTask, resolveHitl, bulkAction, undoBulk, saveWip, editTask, saveTaskMeta, sendRework, rateResult };
}
