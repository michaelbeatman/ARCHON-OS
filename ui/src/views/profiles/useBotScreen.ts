/**
 * useBotScreen — BotScreen-Status + Takeover/Resume/Abort/Interact +
 * Anweisungs-Task (Paket 5c, Spec §2.6 — nur echte Endpunkte).
 *
 * Ehrlichkeit zuerst: Ohne CUA-Runtime meldet das Backend IMMER
 * `active:false, simulated:true, available:false,
 * reason:"computer_use_unavailable"` — die UI zeigt das als Status, kein
 * Fake-Display. „Anweisung ausführen" ist kein Desktop-Kommando, sondern
 * ein echter Task via `POST /api/operations/tasks` (Erfolg nur bei
 * nicht-leerer `task_id`, Task landet im Status `review`).
 * Autorisierungs-/A11y-Schalter sind lokale UI-Gates ohne Backend-Toggle
 * und werden als solche gekennzeichnet.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { describeError, isAbort, type ProfileError } from "@/views/profiles/errors";

export interface BotScreenState {
  active: boolean;
  simulated: boolean;
  available: boolean;
  sessionId?: string | null;
  agentName?: string | null;
  currentUrl?: string | null;
  reason?: string | null;
  reasonDetail?: string | null;
  takeoverRequested?: boolean;
  takeoverReason?: string | null;
  takeoverTimestamp?: string | null;
  lastInteraction?: string | null;
  mouseControlEnabled?: boolean;
  agentAuthorized?: boolean;
  aborted?: boolean;
  [key: string]: unknown;
}

const BASE = "/api/operations/bot-screen";

function toState(raw: unknown): BotScreenState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  return {
    active: r.active === true,
    simulated: r.simulated === true,
    available: r.available === true,
    sessionId: typeof r.session_id === "string" ? r.session_id : null,
    agentName: typeof r.agent_name === "string" ? r.agent_name : null,
    currentUrl: typeof r.current_url === "string" ? r.current_url : null,
    reason: typeof r.reason === "string" ? r.reason : null,
    reasonDetail: typeof r.reason_detail === "string" ? r.reason_detail : null,
    takeoverRequested: r.takeover_requested === true,
    takeoverReason: typeof r.takeover_reason === "string" ? r.takeover_reason : null,
    takeoverTimestamp: typeof r.takeover_timestamp === "string" ? r.takeover_timestamp : null,
    lastInteraction: typeof r.last_interaction === "string" ? r.last_interaction : null,
    mouseControlEnabled: r.mouse_control_enabled === true,
    agentAuthorized: r.agent_authorized === true,
    aborted: r.aborted === true,
  };
}

export function useBotScreen() {
  const [state, setState] = useState<BotScreenState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ProfileError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [taskNotice, setTaskNotice] = useState<string | null>(null);
  const [taskError, setTaskError] = useState<string | null>(null);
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
      const raw = await apiFetch<unknown>(`${BASE}/status`, { timeoutMs: 15_000 });
      if (!aliveRef.current) return;
      setState(toState(raw));
      setError(null);
    } catch (e) {
      if (!aliveRef.current || isAbort(e)) return;
      setError(describeError(e));
      setState(null);
    } finally {
      if (aliveRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const post = useCallback(
    async (path: string, body?: Record<string, unknown>): Promise<Record<string, unknown> | null> => {
      setBusy(true);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch<Record<string, unknown>>(`${BASE}${path}`, {
          method: "POST",
          ...(body ? { body } : {}),
          timeoutMs: 30_000,
        });
        if (!aliveRef.current) return null;
        const next = toState(res?.state);
        if (next) setState(next);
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

  const requestTakeover = useCallback(
    async (reason: string, url: string, agentName?: string) => {
      const res = await post("/takeover/request", {
        reason: reason.trim(),
        ...(url.trim() ? { url: url.trim() } : {}),
        ...(agentName ? { agent_name: agentName } : {}),
      });
      if (res && String(res.status ?? "") === "takeover_active") {
        setNotice("Übernahme angefordert — Status „takeover_active“.");
        return true;
      }
      return false;
    },
    [post],
  );

  const resume = useCallback(async () => {
    const res = await post("/takeover/resume");
    if (res && String(res.status ?? "") === "resumed") {
      setNotice("Agent fortgesetzt — Übernahme beendet.");
      return true;
    }
    return false;
  }, [post]);

  const abort = useCallback(async () => {
    const res = await post("/abort");
    if (res && String(res.status ?? "") === "aborted") {
      setNotice("Notfall-Abbruch aktiv — Steuerung gesperrt, bis „Agent fortsetzen“ läuft.");
      return true;
    }
    return false;
  }, [post]);

  const interact = useCallback(
    async (action: string, x?: number, y?: number, text?: string): Promise<boolean> => {
      const res = await post("/interact", {
        action,
        ...(typeof x === "number" ? { x } : {}),
        ...(typeof y === "number" ? { y } : {}),
        ...(text ? { text } : {}),
      });
      if (!res) return false;
      if (String(res.status ?? "") === "simulated") {
        setNotice(
          `Interaktion simuliert (keine CUA-Runtime): ${action}${text ? ` „${text.slice(0, 60)}“` : ""} — Echo: ${JSON.stringify(res.echo ?? {})}`,
        );
        return true;
      }
      return false;
    },
    [post],
  );

  /** Anweisung echt als Task aufgeben (Erfolg nur mit task_id, landet in `review`). */
  const sendInstruction = useCallback(
    async (agentId: string, message: string, title?: string, priority?: number): Promise<boolean> => {
      setTaskNotice(null);
      setTaskError(null);
      const trimmed = message.trim();
      if (!trimmed) {
        setTaskError("Bitte eine Anweisung eingeben.");
        return false;
      }
      setBusy(true);
      try {
        const res = await apiFetch<{ status?: string; task_id?: string; agent_id?: string }>(
          "/api/operations/tasks",
          {
            method: "POST",
            body: {
              author: "commander",
              message: trimmed,
              agent_id: agentId,
              ...(title?.trim() ? { title: title.trim() } : {}),
              ...(typeof priority === "number" ? { priority } : {}),
            },
            timeoutMs: 30_000,
          },
        );
        if (!aliveRef.current) return false;
        const taskId = typeof res?.task_id === "string" ? res.task_id.trim() : "";
        if (!taskId) {
          setTaskError("Keine task_id in der Antwort — Anweisung wurde nicht als Task angelegt.");
          return false;
        }
        setTaskNotice(`Task ${taskId} angelegt — Status „review“ (Freigabe im Operations-Kanban nötig, kein Auto-Start).`);
        return true;
      } catch (e) {
        if (!aliveRef.current || isAbort(e)) return false;
        setTaskError(describeError(e).message);
        return false;
      } finally {
        if (aliveRef.current) setBusy(false);
      }
    },
    [],
  );

  return {
    state,
    loading,
    busy,
    error,
    notice,
    taskNotice,
    taskError,
    load,
    requestTakeover,
    resume,
    abort,
    interact,
    sendInstruction,
    clearError: () => setError(null),
    clearNotice: () => setNotice(null),
    clearTaskMessages: () => {
      setTaskNotice(null);
      setTaskError(null);
    },
  };
}

export type BotScreenController = ReturnType<typeof useBotScreen>;
