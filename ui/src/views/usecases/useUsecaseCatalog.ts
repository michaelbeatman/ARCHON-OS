import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError,
  apiFetch,
  type UsecaseDiscardResponse,
  type UsecaseEntry,
  type UsecaseEntryDeleteResponse,
  type UsecaseQueryResponse,
  type UsecaseRateResponse,
  type UsecaseScoutResponse,
  type UsecaseSource,
  type UsecaseSourcesResponse,
} from "@/lib/api";
import { USECASE_API, type CatalogTab } from "./shared";

export interface CatalogFilters {
  source: string;
  category: string;
  minRating: string;
  minEvidence: string;
  q: string;
}

export const DEFAULT_FILTERS: CatalogFilters = { source: "", category: "", minRating: "0", minEvidence: "0", q: "" };

export interface Banner {
  message: string;
  tone: "success" | "danger" | "info";
}

function errorText(err: unknown, fallback: string): string {
  if (err instanceof ApiError) {
    const hint = err.status === 503 ? " Das darf nur ein angemeldeter Administrator." : "";
    return `${fallback} (${err.status}: ${err.message})${hint}`;
  }
  return fallback;
}

/**
 * Renders a locale template that already carries an `{error}` placeholder, so the
 * server payload lands inside the translated sentence instead of being appended.
 */
function localizedErrorText(
  err: unknown,
  t: (key: string, fallback?: string, params?: Record<string, string | number>) => string,
  key: string,
  fallback: string,
): string {
  const detail =
    err instanceof ApiError
      ? err.status === 503
        ? `HTTP 503: ${err.message}`
        : `HTTP ${err.status}: ${err.message}`
      : err instanceof Error
        ? err.message
        : String(err);
  return t(key, fallback, { error: detail });
}

interface UseUsecaseCatalogArgs {
  scope: Exclude<CatalogTab, "sources">;
  t: (key: string, fallback?: string, params?: Record<string, string | number>) => string;
  pageSize: number;
}

/**
 * Owns every server interaction of the catalog: query pagination, source list,
 * rating / discard / delete mutations and the scout run. Keeps the view component
 * purely presentational.
 */
export function useUsecaseCatalog({ scope, t, pageSize }: UseUsecaseCatalogArgs) {
  const [filters, setFilters] = useState<CatalogFilters>(DEFAULT_FILTERS);
  const [query, setQuery] = useState<string>(DEFAULT_FILTERS.q);

  const [items, setItems] = useState<UsecaseEntry[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  const [sources, setSources] = useState<UsecaseSource[]>([]);
  const [lastScout, setLastScout] = useState<string | null>(null);
  const [scouting, setScouting] = useState<boolean>(false);
  const [busyEntryId, setBusyEntryId] = useState<string | null>(null);

  const requestRef = useRef<number>(0);

  /* ------------------------------ debounce ------------------------------ */
  useEffect(() => {
    const handle = window.setTimeout(() => setQuery(filters.q), 300);
    return () => window.clearTimeout(handle);
  }, [filters.q]);

  /* ------------------------------- sources ------------------------------ */
  const loadSources = useCallback(async (signal?: AbortSignal) => {
    try {
      const data = await apiFetch<UsecaseSourcesResponse>(`${USECASE_API}/sources`, { signal });
      setSources(data?.sources ?? []);
      setLastScout(data?.last_scout ?? null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setPageError(errorText(err, "Quellen konnten nicht geladen werden."));
    }
  }, []);

  /* -------------------------------- query ------------------------------- */
  const buildParams = useCallback(
    (offset: number): string => {
      const params = new URLSearchParams();
      params.set("scope", scope);
      params.set("limit", String(pageSize));
      params.set("offset", String(offset));
      if (filters.source) params.set("source", filters.source);
      if (filters.category) params.set("category", filters.category);
      if (filters.minRating && filters.minRating !== "0") params.set("min_rating", filters.minRating);
      if (filters.minEvidence && filters.minEvidence !== "0") {
        params.set("min_evidence", filters.minEvidence);
      }
      const trimmed = query.trim();
      if (trimmed) params.set("q", trimmed);
      return params.toString();
    },
    [scope, filters.source, filters.category, filters.minRating, filters.minEvidence, query, pageSize],
  );

  const loadPage = useCallback(
    async (offset: number, mode: "reset" | "more", signal?: AbortSignal) => {
      const token = requestRef.current + 1;
      requestRef.current = token;

      if (mode === "reset") {
        setLoading(true);
        setPageError(null);
      } else {
        setLoadingMore(true);
      }

      try {
        const data = await apiFetch<UsecaseQueryResponse>(`${USECASE_API}/query?${buildParams(offset)}`, {
          signal,
        });
        if (token !== requestRef.current) return;
        const incoming = data?.items ?? [];
        setItems((prev) => (mode === "reset" ? incoming : [...prev, ...incoming]));
        setTotal(Number(data?.total ?? incoming.length));
        setNextOffset(data?.next_offset ?? null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (token !== requestRef.current) return;
        setPageError(
          localizedErrorText(
            err,
            t,
            "view.usecase_catalog.load_failed",
            "Katalog konnte nicht geladen werden: {error}",
          ),
        );
      } finally {
        if (token === requestRef.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [buildParams, t],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadPage(0, "reset", controller.signal);
    return () => controller.abort();
  }, [loadPage]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSources(controller.signal);
    return () => controller.abort();
  }, [loadSources]);

  /* ------------------------------- counts ------------------------------- */
  const [counts, setCounts] = useState<{ all: number; shortlist: number } | null>(null);
  const loadCounts = useCallback(() => {
    const count = (name: string) => apiFetch<UsecaseQueryResponse>(`${USECASE_API}/query?scope=${name}&limit=1`).then((d) => Number(d?.total ?? 0));
    void Promise.all([count("all"), count("shortlist")])
      .then(([all, shortlist]) => setCounts({ all, shortlist }))
      .catch(() => setCounts(null));
  }, []);
  useEffect(() => loadCounts(), [loadCounts, total]);

  /* ------------------------------ mutations ----------------------------- */
  const handleRate = useCallback(
    async (entry: UsecaseEntry, rating: number) => {
      setBusyEntryId(entry.id);
      setPageError(null);
      try {
        const res = await apiFetch<UsecaseRateResponse>(`${USECASE_API}/rating`, {
          method: "POST",
          body: { id: entry.id, rating },
        });
        const applied = Number(res?.rating ?? rating);
        setItems((prev) =>
          prev.map((item) =>
            item.id === entry.id ? { ...item, rating: applied, rating_origin: "manuell" } : item,
          ),
        );
      } catch (err) {
        setPageError(
          t("view.usecase_catalog.err_rating", "Rating konnte nicht gesetzt werden: HTTP {status}", {
            status: err instanceof ApiError ? err.status : "?",
          }),
        );
      } finally {
        setBusyEntryId(null);
      }
    },
    [t],
  );

  const handleDiscard = useCallback(async (entry: UsecaseEntry) => {
    setBusyEntryId(entry.id);
    setPageError(null);
    try {
      await apiFetch<UsecaseDiscardResponse>(`${USECASE_API}/discard`, {
        method: "POST",
        body: { id: entry.id },
      });
      setItems((prev) => prev.filter((item) => item.id !== entry.id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setPageError(errorText(err, "Eintrag konnte nicht verworfen werden."));
    } finally {
      setBusyEntryId(null);
    }
  }, []);

  const handleDelete = useCallback(async (entry: UsecaseEntry) => {
    setBusyEntryId(entry.id);
    setPageError(null);
    try {
      await apiFetch<UsecaseEntryDeleteResponse>(`${USECASE_API}/entry/${encodeURIComponent(entry.id)}`, {
        method: "DELETE",
      });
      setItems((prev) => prev.filter((item) => item.id !== entry.id));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setPageError(errorText(err, "Eintrag konnte nicht gelöscht werden."));
    } finally {
      setBusyEntryId(null);
    }
  }, []);

  const runScout = useCallback(async () => {
    if (scouting) return;
    setScouting(true);
    setBanner({
      message: t("view.usecase_catalog.scout_running", "Scout läuft über die registrierten Quellen…"),
      tone: "info",
    });
    try {
      const data = await apiFetch<UsecaseScoutResponse>(`${USECASE_API}/scout`, {
        method: "POST",
        body: { max_new: 100 },
        timeoutMs: 300_000,
      });
      await loadSources();
      await loadPage(0, "reset");
      setBanner({
        message: t(
          "view.usecase_catalog.scout_done",
          "Scout fertig: {new} neu · Shortlist {shortlist} · Archiv {archive}",
          {
            new: data?.new_entries ?? 0,
            shortlist: data?.shortlist ?? 0,
            archive: data?.archive ?? 0,
          },
        ),
        tone: "success",
      });
    } catch (err) {
      const expired = err instanceof ApiError && err.status === 503;
      setBanner({
        message:
          localizedErrorText(err, t, "view.usecase_catalog.scout_failed", "Scout fehlgeschlagen: {error}") +
          (expired ? t("view.usecase_catalog.session_expired", " — Sitzung abgelaufen? Bitte neu anmelden.") : ""),
        tone: "danger",
      });
    } finally {
      setScouting(false);
    }
  }, [scouting, t, loadSources, loadPage]);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_FILTERS);
    setQuery(DEFAULT_FILTERS.q);
  }, []);

  const patchFilters = useCallback((patch: Partial<CatalogFilters>) => {
    setFilters((prev) => ({ ...prev, ...patch }));
  }, []);

  const reload = useCallback(() => {
    void loadPage(0, "reset");
    void loadSources();
    loadCounts();
  }, [loadPage, loadSources, loadCounts]);

  return {
    filters,
    items,
    counts,
    total,
    nextOffset,
    loading,
    loadingMore,
    banner,
    pageError,
    sources,
    lastScout,
    scouting,
    busyEntryId,
    setBanner,
    setPageError,
    patchFilters,
    resetFilters,
    reload,
    handleRate,
    handleDiscard,
    handleDelete,
    runScout,
    loadMore: () => (nextOffset === null || loadingMore || loading ? undefined : void loadPage(nextOffset, "more")),
    refreshSources: () => void loadSources(),
  };
}

export type UsecaseCatalogState = ReturnType<typeof useUsecaseCatalog>;
