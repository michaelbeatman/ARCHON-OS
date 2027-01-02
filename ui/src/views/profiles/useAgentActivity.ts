/**
 * useAgentActivity — Aktivitäts-Log des gewählten Profils (Paket 5a).
 *
 * `GET /api/v1/agent/{id}/activity` (Polling 6 s wie die Live-Datenschicht).
 * Die Ehrlichkeits-Felder des Backends werden unverändert weitergereicht:
 * `placeholder:true`/`live:false` ist ein Standby-Fake und darf nicht als
 * Live-Log etikettiert werden (Spec §3.7) — die Panel-Komponente zeigt
 * den Zustand sichtbar an.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";
import { activityApi } from "@/views/profiles/shared";

export interface AgentActivityData {
  logs: string[];
  recentTurns: string[];
  sources: Record<string, number>;
  total: number;
  live: boolean;
  placeholder: boolean;
  logSource: string;
}

const POLL_MS = 6000;

export function useAgentActivity(profileId: string | null) {
  const [data, setData] = useState<AgentActivityData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async (id: string) => {
    try {
      const res = await apiFetch<{
        logs?: unknown;
        recent_turns?: unknown;
        sources?: unknown;
        total?: unknown;
        live?: unknown;
        placeholder?: unknown;
        log_source?: unknown;
      }>(activityApi(id), { timeoutMs: 15_000 });
      if (!aliveRef.current) return;
      const asStrings = (v: unknown): string[] =>
        Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
      const sources =
        res?.sources !== null && typeof res?.sources === "object" && !Array.isArray(res?.sources)
          ? (res.sources as Record<string, number>)
          : {};
      setData({
        logs: asStrings(res?.logs),
        recentTurns: asStrings(res?.recent_turns),
        sources,
        total: typeof res?.total === "number" ? res.total : 0,
        live: res?.live === true,
        placeholder: res?.placeholder === true,
        logSource: typeof res?.log_source === "string" ? res.log_source : "",
      });
      setError(null);
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
    }
  }, []);

  useEffect(() => {
    if (!profileId) {
      setData(null);
      setError(null);
      return;
    }
    setLoading(true);
    void load(profileId).finally(() => {
      if (aliveRef.current) setLoading(false);
    });
    return startVisiblePolling(() => void load(profileId), POLL_MS);
  }, [profileId, load]);

  return { data, loading, error, reload: profileId ? () => void load(profileId) : undefined };
}

export type AgentActivityController = ReturnType<typeof useAgentActivity>;
