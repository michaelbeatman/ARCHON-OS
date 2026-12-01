/* Tab 3 — Schedules, the event log with replay, and the event-bus policies.
 *
 * Endpoints (all `require_admin_or_503`):
 *   GET    /api/v2/workflows/schedules[?template_id=]
 *   POST   /api/v2/workflows/schedules
 *   DELETE /api/v2/workflows/schedules/{id}        (404 when already gone)
 *   GET    /api/v2/workflows/events?limit=&source=
 *   POST   /api/v2/workflows/events/emit
 *   POST   /api/v2/workflows/events/{id}/replay
 *   GET    /api/v2/workflows/event-policies        (also ships sources/targets)
 *   POST   /api/v2/workflows/event-policies
 *
 * Two things the UI must not smooth over:
 *   1. `dispatch_workflow_event` answers `triggered` only when a run really
 *      started. `no_match`, `blocked_policy`, `awaiting_hitl`, `rate_limited`,
 *      `skipped_loop` and `circuit_open` are all "accepted, but no delivery".
 *   2. A replay of an event without a decision proof is refused with
 *      `status:"blocked"`, `reason:"hitl_decision_missing"` — replay is not a
 *      way around a missing approval.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import {
  WF_EVENT_EMIT_API,
  WF_EVENT_POLICIES_API,
  WF_EVENTS_API,
  WF_SCHEDULES_API,
  eventReplayApi,
  scheduleApi,
  type EventEmitPayload,
  type EventEmitResult,
  type EventPoliciesResponse,
  type EventPolicy,
  type EventsResponse,
  type ScheduleSavePayload,
  type SchedulesResponse,
  type WorkflowEvent,
  type WorkflowSchedule,
} from "./contracts-schedule";
import { toWfError, type WfError } from "./errors";

const EVENT_LIMIT = 100;

/** One-line verdict for an emit/replay answer. */
export interface DispatchVerdict {
  status: string;
  /** `true` only for `triggered`. */
  delivered: boolean;
  /** Number of runs the dispatch created. */
  runCount: number;
  message: string;
  tone: "success" | "warning" | "info" | "danger";
}

export function toDispatchVerdict(res: EventEmitResult, viaReplay: boolean): DispatchVerdict {
  const status = (res.status ?? "").toLowerCase();
  const runCount = Array.isArray(res.triggered) ? res.triggered.length : 0;
  const prefix = viaReplay ? "Replay" : "Event";
  if (status === "triggered") {
    return {
      status,
      delivered: true,
      runCount,
      tone: "success",
      message: `${prefix} zugestellt — ${runCount} ${runCount === 1 ? "Run gestartet" : "Runs gestartet"}.`,
    };
  }
  if (status === "no_match") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "info",
      message: `${prefix} protokolliert, aber kein aktiver Zeitplan passt auf Quelle, Trigger-Typ und Stichwort.`,
    };
  }
  if (status === "matched_skipped") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "warning",
      message: `${prefix} hat Zeitpläne getroffen, aber keinen Run erzeugt (Start-Bedingung nicht erfüllt).`,
    };
  }
  if (status === "blocked_policy") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "warning",
      message: `${prefix} durch eine Zustellregel blockiert (Policy = „Blockieren“).`,
    };
  }
  if (status === "awaiting_hitl") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "warning",
      message: `Wartet auf HITL-Freigabe${res.hitl_decision_id ? ` (Beleg ${res.hitl_decision_id})` : ""}. Ohne Freigabe startet kein Run.`,
    };
  }
  if (status === "hitl_decision_failed") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "danger",
      message: "Fail-closed: es konnte kein HITL-Freigabebeleg erzeugt werden — der Event bleibt blockiert.",
    };
  }
  if (status === "trigger_failed") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "danger",
      message: "Der Trigger-Effekt ist fehlgeschlagen. Der Circuit-Breaker hat den Fehler protokolliert.",
    };
  }
  if (status === "skipped_loop") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "info",
      message: "Loop-Schutz: dieselbe correlation_id wurde für diese Quelle schon verarbeitet.",
    };
  }
  if (status === "rate_limited") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "warning",
      message: "Rate-Limit erreicht (max. Zustellungen pro Minute). Der Event wurde verworfen.",
    };
  }
  if (status === "circuit_open") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "danger",
      message: `Circuit-Breaker offen${res.circuit_target ? ` für „${res.circuit_target}“` : ""}. Zustellung unterbrochen.`,
    };
  }
  if (status === "blocked") {
    return {
      status,
      delivered: false,
      runCount: 0,
      tone: "warning",
      message:
        res.reason === "hitl_decision_missing"
          ? "Replay gesperrt: das Ursprungs-Event hat keinen Freigabebeleg. Erst freigeben, dann erneut zustellen."
          : "Der Server hat die Zustellung blockiert.",
    };
  }
  return {
    status: status || "unknown",
    delivered: false,
    runCount,
    tone: "info",
    message: `Antwort des Servers: ${status || "ohne Status"}.`,
  };
}

export function useWorkflowSchedules() {
  const [schedules, setSchedules] = useState<WorkflowSchedule[]>([]);
  const [isLoading, setLoading] = useState(true);
  const [error, setError] = useState<WfError | null>(null);

  const [events, setEvents] = useState<WorkflowEvent[]>([]);
  const [isLoadingEvents, setLoadingEvents] = useState(true);
  const [eventsError, setEventsError] = useState<WfError | null>(null);
  const [eventSource, setEventSource] = useState<string>("all");

  const [policies, setPolicies] = useState<EventPolicy[]>([]);
  const [policySources, setPolicySources] = useState<string[]>([]);
  const [policyTargets, setPolicyTargets] = useState<string[]>([]);
  const [isLoadingPolicies, setLoadingPolicies] = useState(true);
  const [policiesError, setPoliciesError] = useState<WfError | null>(null);

  const [isSaving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<WfError | null>(null);
  const [isDeleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<WfError | null>(null);

  const [isEmitting, setEmitting] = useState(false);
  const [isReplaying, setReplaying] = useState<string | null>(null);
  const [isSavingPolicy, setSavingPolicy] = useState(false);
  const [verdict, setVerdict] = useState<DispatchVerdict | null>(null);
  const [actionError, setActionError] = useState<WfError | null>(null);

  const ticket = useRef(0);
  const eventTicket = useRef(0);

  const loadSchedules = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<SchedulesResponse>(WF_SCHEDULES_API);
      if (mine !== ticket.current) return;
      setSchedules(Array.isArray(res.schedules) ? res.schedules : []);
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toWfError(err, "Zeitpläne konnten nicht geladen werden."));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, []);

  const loadEvents = useCallback(async (source: string) => {
    const mine = ++eventTicket.current;
    setLoadingEvents(true);
    setEventsError(null);
    try {
      const query = source && source !== "all" ? `?limit=${EVENT_LIMIT}&source=${encodeURIComponent(source)}` : `?limit=${EVENT_LIMIT}`;
      const res = await apiFetch<EventsResponse>(`${WF_EVENTS_API}${query}`);
      if (mine !== eventTicket.current) return;
      setEvents(Array.isArray(res.events) ? res.events : []);
    } catch (err) {
      if (mine !== eventTicket.current) return;
      setEventsError(toWfError(err, "Event-Log konnte nicht geladen werden."));
    } finally {
      if (mine === eventTicket.current) setLoadingEvents(false);
    }
  }, []);

  const loadPolicies = useCallback(async () => {
    setLoadingPolicies(true);
    setPoliciesError(null);
    try {
      const res = await apiFetch<EventPoliciesResponse>(WF_EVENT_POLICIES_API);
      setPolicies(Array.isArray(res.policies) ? res.policies : []);
      setPolicySources(Array.isArray(res.sources) ? res.sources : []);
      setPolicyTargets(Array.isArray(res.targets) ? res.targets : []);
    } catch (err) {
      setPoliciesError(toWfError(err, "Zustellregeln konnten nicht geladen werden."));
    } finally {
      setLoadingPolicies(false);
    }
  }, []);

  useEffect(() => {
    void loadSchedules();
    void loadPolicies();
    return () => {
      ticket.current += 1;
      eventTicket.current += 1;
    };
  }, [loadSchedules, loadPolicies]);

  useEffect(() => {
    void loadEvents(eventSource);
  }, [eventSource, loadEvents]);

  const saveSchedule = useCallback(
    async (payload: ScheduleSavePayload): Promise<boolean> => {
      setSaving(true);
      setSaveError(null);
      setActionError(null);
      try {
        await apiFetch<{ schedule?: WorkflowSchedule }>(WF_SCHEDULES_API, {
          method: "POST",
          body: payload,
        });
        await loadSchedules();
        return true;
      } catch (err) {
        setSaveError(toWfError(err, "Zeitplan konnte nicht gespeichert werden."));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [loadSchedules],
  );

  const deleteSchedule = useCallback(
    async (scheduleId: string): Promise<boolean> => {
      setDeleting(true);
      setDeleteError(null);
      try {
        await apiFetch<{ status?: string }>(scheduleApi(scheduleId), { method: "DELETE" });
        await loadSchedules();
        return true;
      } catch (err) {
        setDeleteError(toWfError(err, "Zeitplan konnte nicht gelöscht werden."));
        return false;
      } finally {
        setDeleting(false);
      }
    },
    [loadSchedules],
  );

  const emitEvent = useCallback(
    async (payload: EventEmitPayload) => {
      setEmitting(true);
      setVerdict(null);
      setActionError(null);
      try {
        const res = await apiFetch<EventEmitResult>(WF_EVENT_EMIT_API, {
          method: "POST",
          body: payload,
        });
        setVerdict(toDispatchVerdict(res, false));
        await loadEvents(eventSource);
        await loadSchedules();
      } catch (err) {
        setActionError(toWfError(err, "Event konnte nicht zugestellt werden."));
      } finally {
        setEmitting(false);
      }
    },
    [eventSource, loadEvents, loadSchedules],
  );

  const replayEvent = useCallback(
    async (eventId: string) => {
      setReplaying(eventId);
      setVerdict(null);
      setActionError(null);
      try {
        const res = await apiFetch<EventEmitResult>(eventReplayApi(eventId), { method: "POST" });
        setVerdict(toDispatchVerdict(res, true));
        await loadEvents(eventSource);
        await loadSchedules();
      } catch (err) {
        setActionError(toWfError(err, "Replay fehlgeschlagen."));
      } finally {
        setReplaying(null);
      }
    },
    [eventSource, loadEvents, loadSchedules],
  );

  const savePolicy = useCallback(
    async (payload: { source: string; target: string; policy: string; max_per_min: number; note?: string }) => {
      setSavingPolicy(true);
      setActionError(null);
      try {
        await apiFetch<{ rule?: EventPolicy }>(WF_EVENT_POLICIES_API, {
          method: "POST",
          body: payload,
        });
        await loadPolicies();
        return true;
      } catch (err) {
        setActionError(toWfError(err, "Zustellregel konnte nicht gespeichert werden."));
        return false;
      } finally {
        setSavingPolicy(false);
      }
    },
    [loadPolicies],
  );

  const eventSources = useMemo(() => {
    const seen = new Set<string>(policySources);
    for (const ev of events) if (ev.source) seen.add(ev.source);
    return [...seen].sort((a, b) => a.localeCompare(b, "de"));
  }, [events, policySources]);

  const activeScheduleCount = useMemo(
    () => schedules.filter((s) => s.enabled === true).length,
    [schedules],
  );

  return {
    schedules,
    activeScheduleCount,
    isLoading,
    error,
    reloadSchedules: loadSchedules,
    events,
    isLoadingEvents,
    eventsError,
    eventSource,
    setEventSource,
    eventSources,
    reloadEvents: () => loadEvents(eventSource),
    policies,
    policySources,
    policyTargets,
    isLoadingPolicies,
    policiesError,
    reloadPolicies: loadPolicies,
    isSaving,
    saveError,
    saveSchedule,
    isDeleting,
    deleteError,
    deleteSchedule,
    isEmitting,
    isReplaying,
    isSavingPolicy,
    verdict,
    setVerdict,
    actionError,
    setActionError,
    emitEvent,
    replayEvent,
    savePolicy,
  };
}
