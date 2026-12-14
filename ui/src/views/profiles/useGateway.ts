/**
 * useGateway — Hermes-Gateway-Lifecycle für den Operations-Tab (Paket 5c).
 *
 * Echte Endpunkte unter `/api/v1/gateway` (list/start/stop/autostart/
 * config/stop-all). `default` ist nicht stoppbar (Backend 400) — die UI
 * zeigt „immer aktiv" statt eines toten Buttons. Mutationen sind
 * Admin-gated (503 ehrlich anzeigen); Docker-Fehler kommen als 502 mit
 * Detail durch.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";

export interface GatewayProfileInfo {
  id: string;
  status: string;
  autostart: boolean;
  lastUsed?: string | null;
}

const BASE = "/api/v1/gateway";

export function useGateway() {
  const [profiles, setProfiles] = useState<GatewayProfileInfo[]>([]);
  const [idleTimeout, setIdleTimeout] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ profiles?: unknown; idle_timeout_minutes?: unknown }>(`${BASE}/list`, {
        timeoutMs: 15_000,
      });
      if (!aliveRef.current) return;
      const list = Array.isArray(data?.profiles) ? data.profiles : [];
      const mapped: GatewayProfileInfo[] = [];
      for (const raw of list) {
        if (!raw || typeof raw !== "object") continue;
        const r = raw as Record<string, unknown>;
        if (typeof r.id !== "string") continue;
        mapped.push({
          id: r.id,
          status: typeof r.status === "string" ? r.status : "unknown",
          autostart: r.autostart === true,
          lastUsed: typeof r.last_used === "string" ? r.last_used : null,
        });
      }
      setProfiles(mapped);
      if (typeof data?.idle_timeout_minutes === "number") setIdleTimeout(data.idle_timeout_minutes);
      setError(null);
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (path: string, body?: Record<string, unknown>, okMsg?: string): Promise<boolean> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        await apiFetch(`${BASE}${path}`, {
          method: "POST",
          ...(body ? { body } : {}),
          timeoutMs: 60_000,
        });
        if (!aliveRef.current) return false;
        if (okMsg) setNotice(okMsg);
        void load();
        return true;
      } catch (e) {
        if (aliveRef.current && !isAbort(e)) setError(describeError(e));
        return false;
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    },
    [load],
  );

  const start = useCallback(
    (profileId: string) => post("/start", { profile_id: profileId }, `Gateway für ${profileId} gestartet.`),
    [post],
  );
  const stop = useCallback(
    (profileId: string) => post("/stop", { profile_id: profileId }, `Gateway für ${profileId} gestoppt.`),
    [post],
  );
  const setAutostart = useCallback(
    (profileId: string, autostart: boolean) =>
      post("/autostart", { profile_id: profileId, autostart }, `Autostart für ${profileId} ${autostart ? "aktiviert" : "deaktiviert"}.`),
    [post],
  );
  const saveIdleTimeout = useCallback(
    async (minutes: number): Promise<boolean> => {
      const v = Math.trunc(minutes);
      if (!Number.isFinite(v) || v < 1) {
        setError({ kind: "invalid", status: 0, message: "Ungültige Minutenangabe (mindestens 1)." });
        return false;
      }
      return post("/config", { idle_timeout_minutes: v }, `Auto-Stop nach ${v} Minuten gespeichert.`);
    },
    [post],
  );
  const stopAll = useCallback(() => post("/stop-all", undefined, "Alle Gateways gestoppt (außer Default)."), [post]);

  return {
    profiles,
    idleTimeout,
    loading,
    busy,
    error,
    notice,
    load,
    start,
    stop,
    setAutostart,
    saveIdleTimeout,
    stopAll,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
  };
}

export type GatewayController = ReturnType<typeof useGateway>;
