import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  type ResearchDossierEntry,
  type ResearchDossierResponse,
  type ResearchHistoryResponse,
  type ResearchProvider,
  type ResearchProvidersResponse,
  type ResearchRoleEntry,
  type ResearchRunRequest,
  type ResearchRunResponse,
  type ResearchSource,
  type ResearchSourcesResponse,
  type ResearchTrustTier,
} from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { classifyError, type ResearchError } from "@/views/research/errors";
import type { RunProgress } from "@/views/research/RunPanel";
import { RESEARCH_API, RUN_TIMEOUT_MS } from "@/views/research/shared";

export interface ResearchLabSources {
  sources: ResearchSource[];
  trustTiers: Record<string, ResearchTrustTier>;
}

export interface ResearchLabRoles {
  roles: ResearchRoleEntry[];
  models: string[];
}

export interface UseResearchLabResult {
  providers: ResearchProvider[];
  providersError: ResearchError | null;
  sources: ResearchSource[];
  trustTiers: Record<string, ResearchTrustTier>;
  sourcesError: ResearchError | null;
  dossierHistory: ResearchDossierEntry[];
  historySkipped: Array<{ file: string; reason: string }>;
  historyError: ResearchError | null;
  roles: ResearchRoleEntry[];
  models: string[];
  catalogError: ResearchError | null;

  loading: boolean;
  refreshing: boolean;
  /** Set when every metadata call failed while nothing is cached yet. */
  error: ResearchError | null;

  reload: (background?: boolean) => Promise<void>;
  refreshHistory: () => Promise<void>;

  /** Dossier currently open in the reader (its markdown body). */
  dossier: ResearchDossierResponse | null;
  dossierLoading: boolean;
  dossierError: ResearchError | null;
  loadDossier: (filename: string) => Promise<void>;
  clearDossier: () => void;

  runResult: ResearchRunResponse | null;
  running: boolean;
  runError: ResearchError | null;
  run: (payload: ResearchRunRequest) => Promise<ResearchRunResponse | null>;
  progress: RunProgress | null;
  cancel: () => Promise<void>;
}

/**
 * Loads the four read-only research endpoints. They are tracked separately on
 * purpose: a failing `/history` must not blank the engine list, and a missing
 * `/api/roles` must not stop the form from being used.
 */
export function useResearchLab(): UseResearchLabResult {
  const [providers, setProviders] = useState<ResearchProvider[]>([]);
  const [providersError, setProvidersError] = useState<ResearchError | null>(null);
  const [sources, setSources] = useState<ResearchSource[]>([]);
  const [trustTiers, setTrustTiers] = useState<Record<string, ResearchTrustTier>>({});
  const [sourcesError, setSourcesError] = useState<ResearchError | null>(null);
  const [dossierHistory, setDossierHistory] = useState<ResearchDossierEntry[]>([]);
  const [historySkipped, setHistorySkipped] = useState<Array<{ file: string; reason: string }>>([]);
  const [historyError, setHistoryError] = useState<ResearchError | null>(null);
  const [roles, setRoles] = useState<ResearchRoleEntry[]>([]);
  const [models, setModels] = useState<string[]>([]);
  const [catalogError, setCatalogError] = useState<ResearchError | null>(null);

  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const [dossier, setDossier] = useState<ResearchDossierResponse | null>(null);
  const [dossierLoading, setDossierLoading] = useState<boolean>(false);
  const [dossierError, setDossierError] = useState<ResearchError | null>(null);

  const [runResult, setRunResult] = useState<ResearchRunResponse | null>(null);
  const [running, setRunning] = useState<boolean>(false);
  const [runError, setRunError] = useState<ResearchError | null>(null);
  const [progress, setProgress] = useState<RunProgress | null>(null);
  const [runId, setRunId] = useState("");

  useEffect(() => {
    if (!running || !runId) return;
    return startVisiblePolling(() => {
      apiFetch<{ run?: RunProgress | null }>(`${RESEARCH_API}/progress/${runId}`)
        .then((res) => res?.run && setProgress(res.run))
        // Ein verpasster Zwischenstand ist harmlos, der nächste folgt gleich.
        .catch(() => undefined);
    }, 1500);
  }, [running, runId]);

  const cancel = useCallback(async () => {
    if (!runId) return;
    setProgress((prev) => (prev ? { ...prev, cancelled: true } : prev));
    try {
      await apiFetch(`${RESEARCH_API}/cancel/${runId}`, { method: "POST" });
    } catch (error) {
      setRunError(classifyError(error));
    }
  }, [runId]);

  /** Guards against a slow refresh overwriting a newer response. */
  const requestSeq = useRef<number>(0);
  /** Guards the dossier reader against out-of-order selections. */
  const dossierSeq = useRef<number>(0);

  const loadHistory = useCallback(async () => {
    try {
      const data = await apiFetch<ResearchHistoryResponse>(`${RESEARCH_API}/history`);
      setDossierHistory(data?.dossiers ?? []);
      setHistorySkipped(data?.skipped ?? []);
      setHistoryError(null);
    } catch (error) {
      setHistoryError(classifyError(error));
    }
  }, []);

  const load = useCallback(
    async (background = false) => {
      const seq = ++requestSeq.current;
      if (background) setRefreshing(true);
      else setLoading(true);

      const [providersResult, sourcesResult, historyResult, rolesResult, modelsResult] =
        await Promise.allSettled([
          apiFetch<ResearchProvidersResponse>(`${RESEARCH_API}/providers`),
          apiFetch<ResearchSourcesResponse>(`${RESEARCH_API}/sources`),
          apiFetch<ResearchHistoryResponse>(`${RESEARCH_API}/history`),
          apiFetch<ResearchRoleEntry[]>("/api/roles"),
          apiFetch<string[]>("/api/models"),
        ]);

      if (seq !== requestSeq.current) return;

      if (providersResult.status === "fulfilled") {
        setProviders(providersResult.value?.providers ?? []);
        setProvidersError(null);
      } else {
        setProvidersError(classifyError(providersResult.reason));
      }

      if (sourcesResult.status === "fulfilled") {
        setSources(sourcesResult.value?.sources ?? []);
        setTrustTiers(sourcesResult.value?.trust_tiers ?? {});
        setSourcesError(null);
      } else {
        setSourcesError(classifyError(sourcesResult.reason));
      }

      if (historyResult.status === "fulfilled") {
        setDossierHistory(historyResult.value?.dossiers ?? []);
        setHistorySkipped(historyResult.value?.skipped ?? []);
        setHistoryError(null);
      } else {
        setHistoryError(classifyError(historyResult.reason));
      }

      const rolesOk = rolesResult.status === "fulfilled";
      const modelsOk = modelsResult.status === "fulfilled";
      if (rolesOk) setRoles(Array.isArray(rolesResult.value) ? rolesResult.value : []);
      if (modelsOk) setModels(Array.isArray(modelsResult.value) ? modelsResult.value : []);
      if (rolesOk && modelsOk) {
        setCatalogError(null);
      } else {
        const failure = rolesResult.status === "rejected" ? rolesResult.reason : modelsResult.status === "rejected" ? modelsResult.reason : null;
        setCatalogError(failure ? classifyError(failure) : null);
      }

      setLoading(false);
      setRefreshing(false);
    },
    [],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const loadDossier = useCallback(async (filename: string) => {
    if (!filename) return;
    const seq = ++dossierSeq.current;
    setDossierLoading(true);
    setDossierError(null);
    try {
      const data = await apiFetch<ResearchDossierResponse>(
        `${RESEARCH_API}/dossier/${encodeURIComponent(filename)}`,
      );
      if (seq !== dossierSeq.current) return;
      setDossier(data ?? null);
    } catch (error) {
      if (seq !== dossierSeq.current) return;
      setDossier(null);
      setDossierError(classifyError(error));
    } finally {
      if (seq === dossierSeq.current) setDossierLoading(false);
    }
  }, []);

  const clearDossier = useCallback(() => {
    dossierSeq.current += 1;
    setDossier(null);
    setDossierError(null);
    setDossierLoading(false);
    setRunResult(null);
    setRunError(null);
  }, []);

  const run = useCallback(async (payload: ResearchRunRequest) => {
    setRunning(true);
    setRunError(null);
    setRunResult(null);
    setProgress(null);
    const id = `lauf-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
    setRunId(id);
    try {
      const data = await apiFetch<ResearchRunResponse>(`${RESEARCH_API}/run`, {
        method: "POST",
        body: { ...payload, run_id: id },
        timeoutMs: RUN_TIMEOUT_MS,
      });
      if (data?.status === "cancelled") return data;
      setRunResult(data ?? null);
      setDossier(null);
      setDossierError(null);
      // `success` only — a `no_evidence` run writes no dossier to the archive.
      if (data?.status === "success") void loadHistory();
      return data ?? null;
    } catch (error) {
      setRunError(classifyError(error));
      return null;
    } finally {
      setRunning(false);
    }
  }, [loadHistory]);

  const error = useMemo<ResearchError | null>(() => {
    if (!loading && providersError && sourcesError && historyError && catalogError) {
      return providersError;
    }
    return null;
  }, [loading, providersError, sourcesError, historyError, catalogError]);

  return {
    providers,
    providersError,
    sources,
    trustTiers,
    sourcesError,
    dossierHistory,
    historySkipped,
    historyError,
    roles,
    models,
    catalogError,
    loading,
    refreshing,
    error,
    reload: load,
    refreshHistory: loadHistory,
    dossier,
    dossierLoading,
    dossierError,
    loadDossier,
    clearDossier,
    runResult,
    running,
    runError,
    run,
    progress,
    cancel,
  };
}
