/**
 * usePbD — Programming-by-Demonstration-Recorder (Paket 5c, Spec §2.6).
 *
 * Nur echte Endpunkte unter `/api/operations/bot-screen/pbd/*`:
 * start (kein Admin-Check im Router — nur Viewer-Fence), event,
 * status (Polling), stop-and-synthesize (Admin, 503 sonst).
 * Der Recorder meldet Fehler als HTTP-200-`{status:"error"}` — der Body
 * wird geprüft und als Fehler gezeigt, nie als Erfolg. Das Synthese-
 * Ergebnis ist eine DEMO (`executable:false, demo_only:true`): niemals
 * als ausführbare Automatisierung darstellen, kein „Ausführen"-Button.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { startVisiblePolling } from "@/lib/polling";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";

const BASE = "/api/operations/bot-screen/pbd";

export interface PbDSession {
  title?: string;
  sessionId?: string;
  targetUrl?: string;
  creatorAgent?: string;
  stepsCount?: number;
  startedAt?: string;
}

export interface PbDSynthResult {
  status: string;
  message?: string;
  skillName?: string;
  skillPath?: string;
  scriptPath?: string;
  tracePath?: string;
  stepsCount?: number;
  executable: boolean;
  demoOnly: boolean;
  simulated: boolean;
}

function toSession(raw: unknown): PbDSession | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const steps = Array.isArray(r.steps) ? r.steps.length : typeof r.steps_count === "number" ? r.steps_count : undefined;
  return {
    title: typeof r.title === "string" ? r.title : typeof r.session_title === "string" ? r.session_title : undefined,
    sessionId: typeof r.session_id === "string" ? r.session_id : undefined,
    targetUrl: typeof r.target_url === "string" ? r.target_url : undefined,
    creatorAgent: typeof r.creator_agent === "string" ? r.creator_agent : undefined,
    stepsCount: steps,
    startedAt: typeof r.started_at === "string" ? r.started_at : undefined,
  };
}

export function usePbD() {
  const [session, setSession] = useState<PbDSession | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [result, setResult] = useState<PbDSynthResult | null>(null);
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch<{ is_recording?: unknown; session?: unknown }>(`${BASE}/status`, {
        timeoutMs: 15_000,
      });
      if (!aliveRef.current) return;
      setIsRecording(res?.is_recording === true);
      setSession(toSession(res?.session));
      setError(null);
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
    return startVisiblePolling(() => void loadStatus(), 5000);
  }, [loadStatus]);

  const post = useCallback(
    async (path: string, body: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch<Record<string, unknown>>(`${BASE}${path}`, {
          method: "POST",
          body,
          timeoutMs: 30_000,
        });
        if (!aliveRef.current) return null;
        // Recorder-Fehler kommen als HTTP 200 mit status:"error" zurück.
        if (String(res?.status ?? "") === "error") {
          const msg = typeof res.error === "string" ? res.error : typeof res.message === "string" ? res.message : "Recorder-Fehler";
          setError({ kind: "invalid", status: 0, message: msg, code: "pbd_recorder_error" });
          return null;
        }
        return res ?? null;
      } catch (e) {
        if (aliveRef.current && !isAbort(e)) setError(describeError(e));
        return null;
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    },
    [],
  );

  const start = useCallback(
    async (title: string, targetUrl: string, creatorAgent: string): Promise<boolean> => {
      const res = await post("/start", {
        title: title.trim(),
        target_url: targetUrl.trim(),
        creator_agent: creatorAgent,
      });
      if (!res) return false;
      setNotice(`Aufnahme läuft (Session ${typeof res.session_id === "string" ? res.session_id : "aktiv"}).`);
      void loadStatus();
      return true;
    },
    [loadStatus, post],
  );

  const recordEvent = useCallback(
    async (commentary: string): Promise<boolean> => {
      const res = await post("/event", {
        action_type: "voice_instruction",
        details: {},
        commentary: commentary.trim(),
      });
      if (!res) return false;
      setNotice(`Kommentar aufgezeichnet (Schritt ${typeof res.step === "number" ? res.step : "—"}).`);
      void loadStatus();
      return true;
    },
    [loadStatus, post],
  );

  const stopAndSynthesize = useCallback(
    async (skillSlug?: string): Promise<boolean> => {
      const res = await post("/stop-and-synthesize", {
        ...(skillSlug?.trim() ? { skill_slug: skillSlug.trim() } : {}),
      });
      if (!res) return false;
      setResult({
        status: String(res.status ?? ""),
        message: typeof res.message === "string" ? res.message : undefined,
        skillName: typeof res.skill_name === "string" ? res.skill_name : undefined,
        skillPath: typeof res.skill_path === "string" ? res.skill_path : undefined,
        scriptPath: typeof res.script_path === "string" ? res.script_path : undefined,
        tracePath: typeof res.trace_path === "string" ? res.trace_path : undefined,
        stepsCount: typeof res.steps_count === "number" ? res.steps_count : undefined,
        executable: res.executable === true || res.executable === "true",
        demoOnly: res.demo_only === true,
        simulated: res.simulated === true,
      });
      void loadStatus();
      return true;
    },
    [loadStatus, post],
  );

  return {
    session,
    isRecording,
    loading,
    busy,
    error,
    notice,
    result,
    loadStatus,
    start,
    recordEvent,
    stopAndSynthesize,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
    clearResult: () => setResult(null),
  };
}

export type PbDController = ReturnType<typeof usePbD>;
