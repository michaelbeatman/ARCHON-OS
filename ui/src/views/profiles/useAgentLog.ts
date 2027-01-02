import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { describeError, isAbort } from "@/views/profiles/errors";

export interface AgentLogEntry {
  id: string;
  /** Unix-Sekunden. */
  ts: number;
  group: "task" | "run" | "usage";
  kind: string;
  level: "info" | "warn" | "error";
  task_id?: string;
  title?: string;
  cause?: string;
  status?: string;
  seconds?: number | null;
  tokens?: number;
  cost?: number;
  calls?: number;
}

export interface AgentLog {
  entries: AgentLogEntry[];
  errors: number;
  missing: string[];
}

const POLL_MS = 30_000;

/** Protokoll eines Agenten, alle 30 Sekunden frisch. */
export function useAgentLog(profileId: string | null, hours: number) {
  const [data, setData] = useState<AgentLog | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      if (!profileId) return;
      try {
        const next = await apiFetch<AgentLog>(`/api/v1/agent/${encodeURIComponent(profileId)}/log?hours=${hours}`, {
          timeoutMs: 20_000,
          signal,
        });
        if (signal?.aborted) return;
        setData(next);
        setError(null);
      } catch (e) {
        if (signal?.aborted || isAbort(e)) return;
        setError(describeError(e).message);
      }
    },
    [hours, profileId],
  );

  useEffect(() => {
    setData(null);
    setError(null);
    const abort = new AbortController();
    void load(abort.signal);
    const stopPolling = startVisiblePolling(() => void load(abort.signal), POLL_MS);
    return () => {
      abort.abort();
      stopPolling();
    };
  }, [load]);

  return { data, error, reload: () => load() };
}
