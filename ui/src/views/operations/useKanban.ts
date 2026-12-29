import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  type AgentProfile,
  type KanbanArchivedResponse,
  type KanbanBoardResponse,
  type KanbanGanttResponse,
  type KanbanGraphResponse,
  type KanbanMetaResponse,
  type KanbanStatsResponse,
  type KanbanTask,
  type KanbanTaskDetailResponse,
} from "@/lib/api";
import {
  BOARD_TIMEOUT_MS,
  DETAIL_TIMEOUT_MS,
  GANTT_API,
  GRAPH_API,
  META_API,
  PROFILES_API,
  STATS_API,
  TASKS_API,
  type ColumnId,
} from "@/views/operations/shared";
import { readWipLimits } from "@/views/operations/format";
import { describeError, type KanbanError } from "@/views/operations/errors";
import { useKanbanActions } from "@/views/operations/useKanbanActions";

export type ViewMode = "board" | "gantt" | "graph" | "scrum";
export type BulkKind = "move" | "assign" | "tag" | "delete";

export interface BulkOutcome {
  token: string;
  count: number;
  label: string;
}

export interface KanbanData {
  tasks: KanbanTask[];
  archived: KanbanTask[];
  total: number;
  wip: Record<string, number>;
  stats: KanbanStatsResponse | null;
  profiles: AgentProfile[];
  gantt: KanbanGanttResponse;
  graph: KanbanGraphResponse;
}

export interface KanbanController {
  data: KanbanData;
  loading: boolean;
  busy: boolean;
  loadError: KanbanError | null;
  actionError: KanbanError | null;
  notice: string | null;
  detail: KanbanTaskDetailResponse | null;
  detailId: string | null;
  detailLoading: boolean;
  selection: ReadonlySet<string>;
  bulk: BulkOutcome | null;
  archiveOpen: boolean;
  pending: ReadonlySet<string>;
  mode: ViewMode;
  reload: () => Promise<void>;
  setMode: (mode: ViewMode) => void;
  openDetail: (taskId: string) => Promise<void>;
  closeDetail: () => void;
  refreshDetail: () => Promise<void>;
  moveTask: (taskId: string, column: ColumnId, status: string) => Promise<boolean>;
  createTask: (payload: Record<string, unknown>) => Promise<boolean>;
  addComment: (body: string) => Promise<boolean>;
  runQualityReview: () => Promise<boolean>;
  approveTask: (taskId: string) => Promise<boolean>;
  decideTask: (taskId: string, decision: "approve" | "reject") => Promise<boolean>;
  resolveHitl: (taskId: string, action: "retry" | "abort") => Promise<boolean>;
  toggleSelect: (taskId: string) => void;
  clearSelection: () => void;
  selectMany: (ids: string[]) => void;
  bulkAction: (kind: BulkKind, payload: Record<string, unknown>, label: string, taskIds?: string[]) => Promise<boolean>;
  undoBulk: () => Promise<boolean>;
  dismissBulk: () => void;
  saveWip: (limits: Record<string, number>) => Promise<boolean>;
  editTask: (taskId: string, changes: Record<string, unknown>) => Promise<boolean>;
  saveTaskMeta: (taskId: string, meta: { due?: string; clear_due?: boolean; tags?: string[] }) => Promise<boolean>;
  sendRework: (task: KanbanTask, text: string) => Promise<boolean>;
  rateResult: (task: KanbanTask, good: boolean, correction: string) => Promise<boolean>;
  toggleArchive: () => void;
  dismissError: () => void;
  dismissNotice: () => void;
}

const EMPTY_DATA: KanbanData = {
  tasks: [],
  archived: [],
  total: 0,
  wip: {},
  stats: null,
  profiles: [],
  gantt: { items: [] },
  graph: { nodes: [], edges: [] },
};

/** Sammelt alle Tasks aus den Server-Buckets, ohne Dubletten. */
function flattenBoard(response: KanbanBoardResponse): KanbanTask[] {
  const columns = response.columns ?? {};
  const seen = new Set<string>();
  const tasks: KanbanTask[] = [];
  for (const bucket of Object.values(columns)) {
    if (!Array.isArray(bucket)) continue;
    for (const task of bucket) {
      const id = String(task.id ?? "").trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      tasks.push({ ...task, id });
    }
  }
  return tasks;
}

/**
 * Board-, Meta- und Statistikdaten laden, Zusatzansichten (Gantt/Graph)
 * bedarfsgesteuert nachziehen, Schreibwege an `useKanbanActions` delegieren.
 */
export function useKanban(): KanbanController {
  const [data, setData] = useState<KanbanData>(EMPTY_DATA);
  const [mode, setModeState] = useState<ViewMode>("board");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState<KanbanError | null>(null);
  const [actionError, setActionError] = useState<KanbanError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [detail, setDetail] = useState<KanbanTaskDetailResponse | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [bulk, setBulk] = useState<BulkOutcome | null>(null);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());

  const seqRef = useRef(0);
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const fail = useCallback((error: unknown) => {
    const described = describeError(error);
    if (described) setActionError(described);
    return described;
  }, []);

  const markPending = useCallback((taskId: string, active: boolean) => {
    setPending((prev) => {
      const next = new Set(prev);
      if (active) next.add(taskId);
      else next.delete(taskId);
      return next;
    });
  }, []);

  const hasLoadedOnceRef = useRef(false);

  const reload = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent) || hasLoadedOnceRef.current;
    const seq = seqRef.current + 1;
    seqRef.current = seq;
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      // Board-Tasks sofort laden & rendern, ohne auf 73 Profile oder das Archiv zu warten.
      const boardValue = (await apiFetch<KanbanBoardResponse>(TASKS_API, { timeoutMs: BOARD_TIMEOUT_MS })) ?? {};
      if (!aliveRef.current || seq !== seqRef.current) return;
      hasLoadedOnceRef.current = true;
      setData((prev) => ({
        ...prev,
        tasks: flattenBoard(boardValue),
        total: Number(boardValue.total_tasks ?? 0),
      }));
      setLoading(false);

      // Leichtgewichtige Metadaten nachziehen; Profile & Archiv nur beim Erstload (nicht alle 12s).
      const needHeavy = !opts?.silent;
      const [meta, stats, archived, profiles] = await Promise.allSettled([
        needHeavy ? apiFetch<KanbanMetaResponse>(META_API, { timeoutMs: DETAIL_TIMEOUT_MS }) : Promise.resolve(undefined),
        apiFetch<KanbanStatsResponse>(STATS_API, { timeoutMs: DETAIL_TIMEOUT_MS }),
        needHeavy ? apiFetch<KanbanArchivedResponse>(`${TASKS_API}?archived=true`, { timeoutMs: BOARD_TIMEOUT_MS }) : Promise.resolve(undefined),
        needHeavy ? apiFetch<AgentProfile[]>(`${PROFILES_API}?active_only=true`, { timeoutMs: BOARD_TIMEOUT_MS }) : Promise.resolve(undefined),
      ]);
      if (!aliveRef.current || seq !== seqRef.current) return;

      const metaValue = meta.status === "fulfilled" ? meta.value : undefined;
      const statsValue = stats.status === "fulfilled" ? stats.value : undefined;
      const archivedValue = archived.status === "fulfilled" ? archived.value : undefined;
      const profilesValue = profiles.status === "fulfilled" ? profiles.value : undefined;

      setData((prev) => ({
        ...prev,
        wip: metaValue ? readWipLimits(metaValue) : prev.wip,
        stats: statsValue ?? prev.stats,
        archived: archivedValue && Array.isArray(archivedValue.tasks) ? archivedValue.tasks : prev.archived,
        profiles: Array.isArray(profilesValue) ? profilesValue : prev.profiles,
      }));
    } catch (error) {
      const described = describeError(error);
      if (aliveRef.current && seq === seqRef.current) {
        if (!silent) setLoadError(described);
      }
    } finally {
      if (aliveRef.current && seq === seqRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
    const iv = window.setInterval(() => {
      if (!document.hidden) void reload({ silent: true });
    }, 15000);
    const onRefresh = () => void reload({ silent: true });
    const onSync = () => void reload();
    const onFocus = () => void reload({ silent: true });
    window.addEventListener("archon:kanban-refresh", onRefresh);
    window.addEventListener("focus", onFocus);
    // Der Sync-Knopf im Kopf ist das einzige Aktualisieren.
    window.addEventListener("archon:sync", onSync);
    return () => {
      window.clearInterval(iv);
      window.removeEventListener("archon:kanban-refresh", onRefresh);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("archon:sync", onSync);
    };
  }, [reload]);

  // Gantt/Graph erst beim Umschalten laden (der Board-Pfad bleibt schlank).
  useEffect(() => {
    if (mode === "board") return;
    let alive = true;
    const load = async () => {
      try {
        if (mode === "gantt") {
          const res = await apiFetch<KanbanGanttResponse>(GANTT_API, { timeoutMs: BOARD_TIMEOUT_MS });
          if (alive) setData((prev) => ({ ...prev, gantt: res ?? { items: [] } }));
        } else {
          const res = await apiFetch<KanbanGraphResponse>(GRAPH_API, { timeoutMs: BOARD_TIMEOUT_MS });
          if (alive) setData((prev) => ({ ...prev, graph: res ?? { nodes: [], edges: [] } }));
        }
      } catch (error) {
        if (alive) fail(error);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [mode, fail]);

  const setMode = useCallback((next: ViewMode) => setModeState(next), []);

  const refreshDetail = useCallback(async () => {
    const id = detailId;
    if (!id) return;
    setDetailLoading(true);
    try {
      const res = await apiFetch<KanbanTaskDetailResponse>(`${TASKS_API}/${encodeURIComponent(id)}`, {
        timeoutMs: DETAIL_TIMEOUT_MS,
      });
      if (aliveRef.current) setDetail(res ?? null);
    } catch (error) {
      fail(error);
    } finally {
      if (aliveRef.current) setDetailLoading(false);
    }
  }, [detailId, fail]);

  const openDetail = useCallback(
    async (taskId: string) => {
      setDetailId(taskId);
      setDetail(null);
      setDetailLoading(true);
      try {
        const res = await apiFetch<KanbanTaskDetailResponse>(`${TASKS_API}/${encodeURIComponent(taskId)}`, {
          timeoutMs: DETAIL_TIMEOUT_MS,
        });
        if (aliveRef.current) setDetail(res ?? null);
      } catch (error) {
        fail(error);
      } finally {
        if (aliveRef.current) setDetailLoading(false);
      }
    },
    [fail],
  );

  const closeDetail = useCallback(() => {
    setDetailId(null);
    setDetail(null);
  }, []);

  /** Generischer Schreib-Call: busy-Flag, Fehler, danach Reload + Detail-Refresh. */
  const run = useCallback(
    async <T,>(
      request: () => Promise<T>,
      options: { message?: string; reloadBoard?: boolean; refreshDetail?: boolean } = {},
    ): Promise<boolean> => {
      setBusy(true);
      setActionError(null);
      setNotice(null);
      let ok = false;
      try {
        await request();
        ok = true;
        if (options.message) setNotice(options.message);
      } catch (error) {
        fail(error);
      } finally {
        if (aliveRef.current) setBusy(false);
      }
      if (ok && aliveRef.current) {
        if (options.reloadBoard !== false) await reload();
        if (options.refreshDetail && detailId) await refreshDetail();
      }
      return ok;
    },
    [detailId, fail, refreshDetail, reload],
  );

  const getDisplayedTask = useCallback(
    (taskId: string): KanbanTask | undefined => {
      if (detail?.task?.id === taskId) return detail.task;
      return data.tasks.find((t) => t.id === taskId);
    },
    [data.tasks, detail],
  );

  const actions = useKanbanActions({ detailId, getDisplayedTask, run, setNotice, setBulk, markPending });

  const toggleSelect = useCallback((taskId: string) => {
    setSelection((prev) => {
      const next = new Set(prev);
      if (next.has(taskId)) next.delete(taskId);
      else next.add(taskId);
      return next;
    });
  }, []);

  const clearSelection = useCallback(() => setSelection(new Set()), []);
  const selectMany = useCallback((ids: string[]) => setSelection(new Set(ids)), []);
  const toggleArchive = useCallback(() => setArchiveOpen((prev) => !prev), []);
  const dismissError = useCallback(() => setActionError(null), []);
  const dismissNotice = useCallback(() => setNotice(null), []);
  const dismissBulk = useCallback(() => setBulk(null), []);

  /** Auswahl (oder explizite IDs) bündeln und an die Aktion weiterreichen. */
  const bulkAction = useCallback(
    (kind: BulkKind, payload: Record<string, unknown>, label: string, taskIds?: string[]) => {
      const ids = taskIds ?? [...selection];
      return actions.bulkAction(ids, kind, payload, label, () => setSelection(new Set()));
    },
    [actions, selection],
  );

  const undoBulk = useCallback(() => actions.undoBulk(bulk?.token ?? null), [actions, bulk]);

  return useMemo(
    () => ({
      data,
      loading,
      busy,
      loadError,
      actionError,
      notice,
      detail,
      detailId,
      detailLoading,
      selection,
      bulk,
      archiveOpen,
      pending,
      mode,
      reload,
      setMode,
      openDetail,
      closeDetail,
      refreshDetail,
      moveTask: actions.moveTask,
      createTask: actions.createTask,
      addComment: actions.addComment,
      runQualityReview: actions.runQualityReview,
      approveTask: actions.approveTask,
      decideTask: actions.decideTask,
      resolveHitl: actions.resolveHitl,
      toggleSelect,
      clearSelection,
      selectMany,
      bulkAction,
      undoBulk,
      dismissBulk,
      saveWip: actions.saveWip,
      editTask: actions.editTask,
      saveTaskMeta: actions.saveTaskMeta,
      sendRework: actions.sendRework,
      rateResult: actions.rateResult,
      toggleArchive,
      dismissError,
      dismissNotice,
    }),
    [
      data,
      loading,
      busy,
      loadError,
      actionError,
      notice,
      detail,
      detailId,
      detailLoading,
      selection,
      bulk,
      archiveOpen,
      pending,
      mode,
      reload,
      setMode,
      openDetail,
      closeDetail,
      refreshDetail,
      actions,
      toggleSelect,
      clearSelection,
      selectMany,
      bulkAction,
      undoBulk,
      dismissBulk,
      toggleArchive,
      dismissError,
      dismissNotice,
    ],
  );
}
