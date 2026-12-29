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

const VERDICTS: Record<string, [DispatchVerdict["tone"], string]> = {
  no_match: ["info", "Angekommen, aber kein eingeschalteter Zeitplan passt dazu."],
  matched_skipped: ["warning", "Ein Zeitplan passt, hat aber nichts gestartet: Seine Bedingung ist nicht erfüllt."],
  blocked_policy: ["warning", "Eine Regel sperrt das. Unter „Wer darf was auslösen?“ kannst du es erlauben."],
  awaiting_hitl: ["warning", "Wartet auf deine Freigabe unter „Human Interaction“."],
  hitl_decision_failed: ["danger", "Die nötige Freigabe konnte nicht angelegt werden, deshalb startet nichts."],
  trigger_failed: ["danger", "Der Ablauf konnte nicht gestartet werden."],
  skipped_loop: ["info", "Ein Ereignis mit derselben Kennung wurde schon verarbeitet."],
  rate_limited: ["warning", "Zu viele Ereignisse in einer Minute, dieses wurde verworfen."],
  circuit_open: ["danger", "Nach mehreren Fehlern pausiert die Zustellung kurz. Versuch es in ein paar Minuten noch einmal."],
  blocked: ["warning", "Der Server hat das gesperrt."],
};

export function toDispatchVerdict(res: EventEmitResult): DispatchVerdict {
  const status = (res.status ?? "").toLowerCase();
  const runCount = Array.isArray(res.triggered) ? res.triggered.length : 0;
  if (status === "triggered") {
    return { status, delivered: true, runCount, tone: "success", message: runCount === 1 ? "Ein Lauf ist gestartet." : `${runCount} Läufe sind gestartet.` };
  }
  const [tone, message] = VERDICTS[status] ?? ["info", `Der Server meldet: ${status || "keine Angabe"}.`];
  const missing = status === "blocked" && res.reason === "hitl_decision_missing";
  return { status, delivered: false, runCount, tone, message: missing ? "Dafür fehlt noch deine Freigabe. Erst freigeben, dann erneut zustellen." : message };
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
  const [templateTargets, setTemplateTargets] = useState<Record<string, string>>({});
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
      setEventsError(toWfError(err, "Ereignisse konnten nicht geladen werden."));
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
      setTemplateTargets(res.template_targets ?? {});
    } catch (err) {
      setPoliciesError(toWfError(err, "Regeln konnten nicht geladen werden."));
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
    async (payload: ScheduleSavePayload): Promise<WorkflowSchedule | null> => {
      setSaving(true);
      setSaveError(null);
      setActionError(null);
      try {
        const res = await apiFetch<{ schedule?: WorkflowSchedule }>(WF_SCHEDULES_API, {
          method: "POST",
          body: payload,
        });
        await loadSchedules();
        return res.schedule ?? null;
      } catch (err) {
        setSaveError(toWfError(err, "Zeitplan konnte nicht gespeichert werden."));
        return null;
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
    async (payload: EventEmitPayload): Promise<boolean> => {
      setEmitting(true);
      setVerdict(null);
      setActionError(null);
      try {
        const res = await apiFetch<EventEmitResult>(WF_EVENT_EMIT_API, {
          method: "POST",
          body: payload,
        });
        setVerdict(toDispatchVerdict(res));
        await loadEvents(eventSource);
        await loadSchedules();
        return true;
      } catch (err) {
        setActionError(toWfError(err, "Das Ereignis konnte nicht zugestellt werden."));
        return false;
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
        setVerdict(toDispatchVerdict(res));
        await loadEvents(eventSource);
        await loadSchedules();
      } catch (err) {
        setActionError(toWfError(err, "Das Ereignis konnte nicht erneut zugestellt werden."));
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
        setActionError(toWfError(err, "Die Regel konnte nicht gespeichert werden."));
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
    templateTargets,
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
