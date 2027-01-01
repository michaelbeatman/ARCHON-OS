/* Tab 2 — Runs, run detail, checkpoints and the two resume portals.
 *
 * Endpoints (all `require_admin_or_503`; `operations_dag` adds
 * `forbid_viewer_writes` at router level, so a viewer write is 403):
 *   GET  /api/v2/workflows/dag/runs?limit=              → flat run rows
 *   GET  /api/v2/workflows/dag/runs/{run_id}            → run + node states
 *   POST /api/v2/workflows/dag/runs/{run_id}/resume     → schedules a resume
 *   GET  /api/operations/workflows/checkpoints          → checkpoint rows
 *   POST /api/operations/workflows/checkpoints/{id}/resume
 *   POST /api/operations/workflows/runs/{run_id}/resume-suspended
 *
 * Three answers that must not be read as success:
 *   1. `dag/runs/{id}/resume` → `already_terminal`: the run is not paused or
 *      running, nothing was queued.
 *   2. `…/resume` → `resume_scheduled`: a background task was queued. That is
 *      not progress; the list has to be refetched.
 *   3. `…/resume-suspended` → `not_suspended` / `resume_blocked`: nothing
 *      happened, or nodes lack their persisted output (`missing_outputs`).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  OPS_CHECKPOINTS_API,
  WF_DAG_RUNS_API,
  checkpointResumeApi,
  dagRunApi,
  dagRunResumeApi,
  suspendedResumeApi,
  type CheckpointResumeResponse,
  type CheckpointsResponse,
  type DagResumeResponse,
  type RunDetailResponse,
  type RunListResponse,
  type SuspendedResumeResponse,
  type WorkflowCheckpoint,
  type WorkflowRun,
  type WorkflowRunSummary,
} from "./contracts";
import { toWfError, type WfError } from "./errors";

const RUN_LIMIT = 50;
const RUN_LIMIT_MAX = 200;
const POLL_MS = 10_000;

export interface ResumeOutcome {
  kind: "run" | "suspended" | "checkpoint";
  /** Raw backend `status`. */
  status: string;
  /** `true` only when the backend really moved the run forward. */
  progressed: boolean;
  message: string;
  missingOutputs?: string[];
}

/**
 * Maps the three resume replies onto one honest verdict. Only `resume_scheduled`
 * (dag resume) and a non-`not_suspended`/non-`resume_blocked`/non-`skipped`
 * suspended resume count as progress.
 */
export function toResumeOutcome(
  kind: ResumeOutcome["kind"],
  status: string | undefined,
  extra?: { missingOutputs?: string[]; reused?: number; fromStep?: number; prior?: string },
): ResumeOutcome {
  const value = (status ?? "").toLowerCase();
  const missingOutputs = extra?.missingOutputs;
  if (value === "resume_scheduled") {
    return {
      kind,
      status: value,
      progressed: true,
      message: "Geht weiter. Fertige Schritte laufen nicht noch einmal.",
    };
  }
  if (value === "already_terminal") {
    return {
      kind,
      status: value,
      progressed: false,
      message: "Der Lauf ist schon abgeschlossen, es wurde nichts gestartet.",
    };
  }
  if (value === "not_suspended") {
    return {
      kind,
      status: value,
      progressed: false,
      message: "Der Lauf ist nicht angehalten und kann deshalb nicht fortgesetzt werden.",
    };
  }
  if (value === "resume_blocked") {
    return {
      kind,
      status: value,
      progressed: false,
      message:
        missingOutputs && missingOutputs.length > 0
          ? "Das geht nicht: Von fertigen Schritten fehlt das Ergebnis. Bitte neu starten."
          : "Der Lauf lässt sich nicht fortsetzen.",
      missingOutputs,
    };
  }
  if (value === "skipped") {
    return {
      kind,
      status: value,
      progressed: false,
      message: "Der Lauf wird gerade schon bearbeitet.",
    };
  }
  if (value === "completed" || value === "running") {
    const reused = extra?.reused ?? 0;
    return {
      kind,
      status: value,
      progressed: true,
      message: `Geht weiter${reused > 0 ? `, ${reused} fertige Schritte übernommen` : ""}.`,
    };
  }
  return {
    kind,
    status: value || "unknown",
    progressed: false,
    message: `Der Server meldet: ${value || "keine Angabe"}.`,
  };
}

/** `visible`: Die Seite bleibt im Hintergrund geladen. Beim Öffnen zählt der Stand von jetzt. */
export function useWorkflowRuns(visible = true) {
  const [runs, setRuns] = useState<WorkflowRunSummary[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<WfError | null>(null);

  const [checkpoints, setCheckpoints] = useState<WorkflowCheckpoint[]>([]);
  const [isLoadingCps, setLoadingCps] = useState(true);
  const [cpError, setCpError] = useState<WfError | null>(null);

  const [detail, setDetail] = useState<WorkflowRun | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [isLoadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<WfError | null>(null);

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [resumeOutcome, setResumeOutcome] = useState<ResumeOutcome | null>(null);
  const [actionError, setActionError] = useState<WfError | null>(null);

  const ticket = useRef(0);
  const detailTicket = useRef(0);

  const [limit, setLimit] = useState(RUN_LIMIT);

  const loadRuns = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<RunListResponse>(`${WF_DAG_RUNS_API}?limit=${limit}`);
      if (mine !== ticket.current) return;
      setRuns(Array.isArray(res.runs) ? res.runs : []);
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toWfError(err, "Läufe konnten nicht geladen werden."));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [limit]);

  const loadCheckpoints = useCallback(async () => {
    setLoadingCps(true);
    setCpError(null);
    try {
      const res = await apiFetch<CheckpointsResponse>(OPS_CHECKPOINTS_API);
      setCheckpoints(Array.isArray(res.checkpoints) ? res.checkpoints : []);
    } catch (err) {
      setCpError(toWfError(err, "Zwischenstände konnten nicht geladen werden."));
    } finally {
      setLoadingCps(false);
    }
  }, []);

  const loadDetail = useCallback(async (runId: string) => {
    const mine = ++detailTicket.current;
    setDetailId(runId);
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await apiFetch<RunDetailResponse>(dagRunApi(runId));
      if (mine !== detailTicket.current) return;
      setDetail(res.run ?? null);
    } catch (err) {
      if (mine !== detailTicket.current) return;
      setDetail(null);
      setDetailError(toWfError(err, "Der Lauf konnte nicht geladen werden."));
    } finally {
      if (mine === detailTicket.current) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    void loadRuns();
    void loadCheckpoints();
    return () => {
      ticket.current += 1;
      detailTicket.current += 1;
    };
  }, [loadRuns, loadCheckpoints]);

  // Läufe entstehen auch im Chat und durch Zeitpläne, deshalb die Liste nachziehen, solange sie zu sehen ist.
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (visible && !wasVisible.current) void loadRuns();
    wasVisible.current = visible;
  }, [visible, loadRuns]);
  const someRunning = runs.some((r) => ["running", "pending"].includes((r.status ?? "").toLowerCase()));
  useEffect(() => {
    if (!visible) return;
    const timer = window.setInterval(() => {
      if (document.hidden) return;
      void loadRuns();
      if (detailId && someRunning) void loadDetail(detailId);
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, [visible, someRunning, detailId, loadRuns, loadDetail]);

  const closeDetail = useCallback(() => {
    detailTicket.current += 1;
    setDetailId(null);
    setDetail(null);
    setDetailError(null);
    setLoadingDetail(false);
  }, []);

  /** `dag/runs/{id}/resume` — queued resume for a paused/running run. */
  const resumeRun = useCallback(
    async (runId: string) => {
      setBusyKey(`run:${runId}`);
      setResumeOutcome(null);
      setActionError(null);
      try {
        const res = await apiFetch<DagResumeResponse>(dagRunResumeApi(runId), { method: "POST" });
        setResumeOutcome(
          toResumeOutcome("run", res.status, { prior: res.prior_status ?? undefined }),
        );
        await loadRuns();
        if (detailId === runId) await loadDetail(runId);
      } catch (err) {
        setActionError(toWfError(err, "Der Lauf konnte nicht fortgesetzt werden."));
      } finally {
        setBusyKey(null);
      }
    },
    [detailId, loadDetail, loadRuns],
  );

  /** `runs/{id}/resume-suspended` — the real executor resume from checkpoints. */
  const resumeSuspended = useCallback(
    async (runId: string) => {
      setBusyKey(`suspended:${runId}`);
      setResumeOutcome(null);
      setActionError(null);
      try {
        const res = await apiFetch<SuspendedResumeResponse>(suspendedResumeApi(runId), {
          method: "POST",
        });
        setResumeOutcome(
          toResumeOutcome("suspended", res.status, {
            missingOutputs: res.missing_outputs,
            reused: res.reused_node_outputs,
            fromStep: res.resumed_from_step,
          }),
        );
        await loadRuns();
        if (detailId === runId) await loadDetail(runId);
      } catch (err) {
        setActionError(toWfError(err, "Der Lauf konnte nicht fortgesetzt werden."));
      } finally {
        setBusyKey(null);
      }
    },
    [detailId, loadDetail, loadRuns],
  );

  /**
   * `checkpoints/{id}/resume`. The handler only flips the checkpoint row to
   * `resumed` — no consumer picks that up, so the UI labels it as a flag, not
   * as an executed resume.
   */
  const resumeCheckpoint = useCallback(
    async (checkpointId: string) => {
      setBusyKey(`cp:${checkpointId}`);
      setResumeOutcome(null);
      setActionError(null);
      try {
        const res = await apiFetch<CheckpointResumeResponse>(checkpointResumeApi(checkpointId), {
          method: "POST",
        });
        setResumeOutcome({
          kind: "checkpoint",
          status: res.status ?? "success",
          progressed: true,
          message:
            "Zwischenstand freigegeben. Der Lauf selbst geht erst mit „Weiter“ weiter.",
        });
        await loadCheckpoints();
      } catch (err) {
        setActionError(toWfError(err, "Der Zwischenstand konnte nicht freigegeben werden."));
      } finally {
        setBusyKey(null);
      }
    },
    [loadCheckpoints],
  );

  return {
    runs,
    isLoading,
    error,
    reloadRuns: loadRuns,
    hasOlder: runs.length >= limit && limit < RUN_LIMIT_MAX,
    loadOlder: () => setLimit(RUN_LIMIT_MAX),
    checkpoints,
    isLoadingCps,
    cpError,
    reloadCheckpoints: loadCheckpoints,
    detail,
    detailId,
    isLoadingDetail,
    detailError,
    openDetail: loadDetail,
    closeDetail,
    busyKey,
    resumeOutcome,
    setResumeOutcome,
    actionError,
    setActionError,
    resumeRun,
    resumeSuspended,
    resumeCheckpoint,
  };
}
