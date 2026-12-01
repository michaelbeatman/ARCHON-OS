import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiFetch,
  type GuardianConfig,
  type GuardianPlugin,
  type GuardianStats,
  type GuardianTimeframe,
} from "@/lib/api";
import { GUARDIAN_API, classifyError, type GuardianError } from "@/views/guardian/shared";

export interface UseGuardianResult {
  stats: GuardianStats | null;
  config: GuardianConfig | null;
  plugins: GuardianPlugin[];
  loading: boolean;
  refreshing: boolean;
  /** Simultaneous failure of stats+config while nothing is cached yet. */
  error: GuardianError | null;
  statsError: GuardianError | null;
  configError: GuardianError | null;
  timeframe: GuardianTimeframe;
  setTimeframe: (value: GuardianTimeframe) => void;
  reload: (background?: boolean) => Promise<void>;
}

/**
 * Loads `/stats` and `/config` in parallel — same as the legacy
 * `loadGuardianData()`, which fired both fetches with `Promise.all`.
 *
 * They are tracked separately on purpose: a failing stats call must not blank
 * the plugin list, and vice versa.
 */
export function useGuardian(): UseGuardianResult {
  const [stats, setStats] = useState<GuardianStats | null>(null);
  const [config, setConfig] = useState<GuardianConfig | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [statsError, setStatsError] = useState<GuardianError | null>(null);
  const [configError, setConfigError] = useState<GuardianError | null>(null);
  const [timeframe, setTimeframeState] = useState<GuardianTimeframe>("all");

  /** Guards against a slow previous timeframe overwriting a newer response. */
  const requestSeq = useRef<number>(0);

  const load = useCallback(
    async (background = false) => {
      const seq = ++requestSeq.current;
      if (background) setRefreshing(true);
      else setLoading(true);

      const [statsResult, configResult] = await Promise.allSettled([
        apiFetch<GuardianStats>(`${GUARDIAN_API}/stats?timeframe=${timeframe}`),
        apiFetch<GuardianConfig>(`${GUARDIAN_API}/config`),
      ]);

      if (seq !== requestSeq.current) return;

      if (statsResult.status === "fulfilled") {
        setStats(statsResult.value ?? null);
        setStatsError(null);
      } else {
        setStatsError(classifyError(statsResult.reason));
      }

      if (configResult.status === "fulfilled") {
        setConfig(configResult.value ?? null);
        setConfigError(null);
      } else {
        setConfigError(classifyError(configResult.reason));
      }

      setLoading(false);
      setRefreshing(false);
    },
    [timeframe],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const setTimeframe = useCallback((value: GuardianTimeframe) => {
    setTimeframeState(value);
  }, []);

  const plugins = useMemo<GuardianPlugin[]>(
    () => (config?.plugins ?? []).slice().sort((a, b) => a.id.localeCompare(b.id)),
    [config],
  );

  const error = statsError && configError && !stats && !config ? statsError : null;

  return {
    stats,
    config,
    plugins,
    loading,
    refreshing,
    error,
    statsError,
    configError,
    timeframe,
    setTimeframe,
    reload: load,
  };
}
