import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  MemoryConsolidateResponse,
  MemoryEvictResponse,
  MemoryStatsResponse,
} from "@/lib/api";
import { describeError, isAbort, type ActionError } from "./errors";
import { ACTION_TIMEOUT_MS, BOOKS_TIMEOUT_MS, INGEST_TIMEOUT_MS } from "./shared";

/**
 * Adaptive Memory: stats plus the two maintenance operations.
 *
 * `POST /memory/evict` is destructive (unless `dry_run`), and both mutation
 * endpoints are admin-gated → HTTP 503 without an admin session.
 */
export function useLibraryMemory() {
  const [stats, setStats] = useState<MemoryStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<ActionError | null>(null);

  const [consolidating, setConsolidating] = useState(false);
  const [consolidateResult, setConsolidateResult] =
    useState<MemoryConsolidateResponse | null>(null);
  const [consolidateError, setConsolidateError] = useState<ActionError | null>(null);

  const [evicting, setEvicting] = useState(false);
  const [evictResult, setEvictResult] = useState<MemoryEvictResponse | null>(null);
  const [evictError, setEvictError] = useState<ActionError | null>(null);

  const [threshold, setThreshold] = useState(0.1);

  const loadStats = useCallback(async (signal?: AbortSignal) => {
    setStatsLoading(true);
    try {
      const data = await apiFetch<MemoryStatsResponse>("/api/v1/memory/stats", {
        signal,
        timeoutMs: BOOKS_TIMEOUT_MS,
      });
      setStats(data ?? null);
      setStatsError(null);
      return true;
    } catch (error) {
      if (isAbort(error)) return false;
      setStatsError(describeError(error));
      return false;
    } finally {
      setStatsLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadStats(controller.signal);
    return () => controller.abort();
  }, [loadStats]);

  /* ---------------- consolidate ---------------- */

  const consolidate = useCallback(async () => {
    setConsolidating(true);
    setConsolidateError(null);
    setConsolidateResult(null);
    try {
      // The backend model is `extra="ignore"`; an empty object is the safe call.
      const data = await apiFetch<MemoryConsolidateResponse>("/api/v1/memory/consolidate", {
        method: "POST",
        body: {},
        timeoutMs: INGEST_TIMEOUT_MS,
      });
      setConsolidateResult(data ?? null);
      await loadStats();
      return true;
    } catch (error) {
      setConsolidateError(describeError(error));
      return false;
    } finally {
      setConsolidating(false);
    }
  }, [loadStats]);

  /* ---------------- evict ---------------- */

  const evict = useCallback(
    async (dryRun = false) => {
      setEvicting(true);
      setEvictError(null);
      setEvictResult(null);
      try {
        const data = await apiFetch<MemoryEvictResponse>("/api/v1/memory/evict", {
          method: "POST",
          body: { threshold, dry_run: dryRun },
          timeoutMs: ACTION_TIMEOUT_MS,
        });
        setEvictResult(data ?? null);
        await loadStats();
        return true;
      } catch (error) {
        setEvictError(describeError(error));
        return false;
      } finally {
        setEvicting(false);
      }
    },
    [loadStats, threshold],
  );

  const clearResults = useCallback(() => {
    setConsolidateResult(null);
    setConsolidateError(null);
    setEvictResult(null);
    setEvictError(null);
  }, []);

  return {
    stats,
    statsLoading,
    statsError,
    reloadStats: loadStats,
    consolidating,
    consolidateResult,
    consolidateError,
    consolidate,
    evicting,
    evictResult,
    evictError,
    evict,
    threshold,
    setThreshold,
    clearResults,
  };
}

export type LibraryMemoryController = ReturnType<typeof useLibraryMemory>;
