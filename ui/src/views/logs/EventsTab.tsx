/**
 * EventsTab — Event-Bus-Ansicht (Paket 3, ergänzt die native LogStreamView).
 *
 * Zwei ehrlich getrennte Quellen wie bisher in der Portal-Datenschicht:
 *  1. Protokollierte Workflow-Events: GET /api/v2/workflows/events?limit=100
 *     (Polling 15 s).
 *  2. Live-Events vom Bus: erst Probe (fetch, 3 s, Status + Content-Type
 *     werden als Statuszeile gezeigt), dann EventSource auf
 *     GET /api/v1/events/stream (max. 40, neueste zuerst). Fällt der Bus
 *     aus, steht das so da — es werden keine Zeilen erfunden.
 */
import { useEffect, useRef, useState } from "react";
import { Activity, Workflow } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

const SSE_URL = "/api/v1/events/stream";
const EVENTS_API = "/api/v2/workflows/events?limit=100";
const FETCH_TIMEOUT_MS = 7000;
const PROBE_TIMEOUT_MS = 3000;
const POLL_MS = 15000;
const MAX_LIVE_EVENTS = 40;

interface WorkflowEvent {
  id?: string;
  source?: string;
  event_type?: string;
  title?: string;
  summary?: string;
  status?: string;
  created_at?: string;
}

interface LiveEvent {
  key: string;
  at: string;
  type: string;
  source: string;
  text: string;
}

type SsePhase = "probe" | "live" | "down";

async function fetchEvents(url: string): Promise<{ ok: boolean; status: number; data: WorkflowEvent[] | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    const data = (await res.json()) as { events?: WorkflowEvent[] };
    return { ok: true, status: res.status, data: Array.isArray(data.events) ? data.events : [] };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    window.clearTimeout(timer);
  }
}

async function probeSse(): Promise<{ reachable: boolean; detail: string }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(SSE_URL, {
      headers: { Accept: "text/event-stream" },
      credentials: "same-origin",
      signal: controller.signal,
    });
    const type = (res.headers.get("content-type") || "").toLowerCase();
    const isStream = res.status === 200 && type.includes("text/event-stream");
    const shortType = type.split(";")[0] || "ohne Content-Type";
    return { reachable: isStream, detail: `HTTP ${res.status} · ${shortType}` };
  } catch (error) {
    const aborted = error instanceof DOMException && error.name === "AbortError";
    return { reachable: false, detail: aborted ? "Timeout nach 3s" : "Netzwerkfehler" };
  } finally {
    window.clearTimeout(timer);
    controller.abort();
  }
}

function clockOf(raw: unknown): string {
  let ms: number | null = null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    ms = raw > 1e12 ? raw : raw * 1000;
  } else if (typeof raw === "string" && raw) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 1e9) ms = asNum > 1e12 ? asNum : asNum * 1000;
    else {
      const parsed = Date.parse(raw);
      if (Number.isFinite(parsed)) ms = parsed;
    }
  }
  if (ms === null) return "";
  const d = new Date(ms);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function EventsTab({ onCountChange }: { onCountChange?: (count: number) => void }) {
  const { t } = useI18n();
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEvent[] | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [ssePhase, setSsePhase] = useState<SsePhase>("probe");
  const [sseDetail, setSseDetail] = useState("Event-Bus wird geprüft …");
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const eventSeq = useRef(0);

  useEffect(() => {
    onCountChange?.((workflowEvents?.length ?? 0) + liveEvents.length);
  }, [workflowEvents, liveEvents, onCountChange]);

  /* Protokollierte Workflow-Events (Polling 15 s) */
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const res = await fetchEvents(EVENTS_API);
      if (!alive) return;
      if (res.ok && res.data) {
        setWorkflowEvents(res.data);
        setEventError(null);
      } else {
        setEventError(res.status === 0 ? "Event-Log nicht erreichbar (Timeout)" : `Event-Log HTTP ${res.status}`);
      }
    };
    void load();
    const iv = window.setInterval(() => void load(), POLL_MS);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, []);

  /* Event-Bus: Probe, dann EventSource */
  useEffect(() => {
    let alive = true;
    let source: EventSource | null = null;
    void (async () => {
      const probe = await probeSse();
      if (!alive) return;
      if (!probe.reachable) {
        setSsePhase("down");
        setSseDetail(`${probe.detail} — Event-Bus nicht erreichbar`);
        return;
      }
      try {
        source = new EventSource(SSE_URL, { withCredentials: true });
      } catch {
        setSsePhase("down");
        setSseDetail("EventSource im Browser nicht verfügbar");
        return;
      }
      const es = source;
      es.onopen = () => {
        if (alive) {
          setSsePhase("live");
          setSseDetail(`${probe.detail} — verbunden`);
        }
      };
      es.onerror = () => {
        if (!alive) return;
        es.close();
        if (source === es) source = null;
        setSsePhase("down");
        setSseDetail(`${probe.detail} — Verbindung abgebrochen`);
      };
      es.onmessage = (event: MessageEvent<string>) => {
        if (!alive) return;
        const raw = typeof event.data === "string" ? event.data : "";
        if (!raw || raw.startsWith(":")) return;
        let payload: Record<string, unknown> = {};
        try {
          const parsed = JSON.parse(raw) as unknown;
          if (parsed && typeof parsed === "object") payload = parsed as Record<string, unknown>;
        } catch {
          payload = { type: raw.slice(0, 120) };
        }
        const type = String(payload.type ?? "message");
        if (type === "connected") {
          setSsePhase("live");
          setSseDetail(`${probe.detail} — verbunden`);
          return;
        }
        const pick = (key: string) => {
          const value = payload[key];
          return typeof value === "string" && value ? value : "";
        };
        const text = pick("title") || pick("message") || pick("summary") || pick("task_id") || pick("event_type");
        eventSeq.current += 1;
        const entry: LiveEvent = {
          key: `${type}-${eventSeq.current}`,
          at: clockOf(payload.timestamp) || clockOf(payload.created_at) || clockOf(Date.now()),
          type,
          source: pick("source") || pick("agent_id") || pick("channel") || "system",
          text,
        };
        setLiveEvents((prev) => [entry, ...prev].slice(0, MAX_LIVE_EVENTS));
      };
    })();
    return () => {
      alive = false;
      source?.close();
      source = null;
    };
  }, []);

  const statusColor =
    ssePhase === "live"
      ? "text-[var(--ds-success)] dark:text-[var(--ds-success)]"
      : ssePhase === "down"
        ? "text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
        : "text-[var(--text-muted)]";

  return (
    <Card className="flex min-h-0 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs" role="status">
        <span className={cn("font-bold", statusColor)}>
          {ssePhase === "live"
            ? "● Event-Bus verbunden"
            : ssePhase === "down"
              ? "✕ Event-Bus nicht erreichbar"
              : "… Event-Bus wird geprüft"}
        </span>
        <span className="text-[var(--text-muted)]">{sseDetail}</span>
        <span className="text-[var(--text-muted)]">
          · {liveEvents.length} Live-Event{liveEvents.length === 1 ? "" : "s"}
        </span>
        <span className="text-[var(--text-muted)]">
          · {workflowEvents?.length ?? "–"} protokollierte Events
        </span>
      </div>

      <div className="grid min-h-0 flex-1 gap-3 xl:grid-cols-2">
        <section className="flex min-h-0 flex-col gap-2" aria-label={t("view.log_stream.tab_events", "Events")}>
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <Activity className="h-3.5 w-3.5" aria-hidden />
            Live-Events (SSE)
            <Badge tone={ssePhase === "live" ? "success" : ssePhase === "down" ? "danger" : "neutral"}>
              {liveEvents.length}
            </Badge>
          </h3>
          <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
            {ssePhase === "down" && liveEvents.length === 0 ? (
              <p className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2 text-xs text-[var(--text-muted)]">
                Keine Live-Events — der Bus ist nicht verbunden (s. Status oben). Es werden keine Zeilen erfunden;
                das Audit-Log findest du im Audit-Tab.
              </p>
            ) : liveEvents.length === 0 ? (
              <p className="px-1 py-2 text-xs text-[var(--text-muted)]">Noch keine Live-Events empfangen …</p>
            ) : (
              liveEvents.map((e) => (
                <div
                  key={e.key}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs"
                >
                  <span className="font-mono font-sans! text-[var(--text-muted)]">{e.at}</span>{" "}
                  <span className="font-bold text-[var(--text-primary)]">{e.type}</span>{" "}
                  <span className="text-[var(--text-muted)]">· {e.source}</span>
                  {e.text && <span className="block truncate text-[var(--text-secondary)]">{e.text}</span>}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="flex min-h-0 flex-col gap-2" aria-label="Protokollierte Workflow-Events">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
            <Workflow className="h-3.5 w-3.5" aria-hidden />
            Workflow-Events (protokolliert)
            <Badge tone="neutral">{workflowEvents?.length ?? "–"}</Badge>
          </h3>
          {eventError ? (
            <div
              role="alert"
              className="rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs font-mono font-sans! text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
            >
              {eventError} <span className="text-[var(--text-muted)]">({EVENTS_API})</span>
            </div>
          ) : workflowEvents === null ? (
            <p className="px-1 py-2 text-xs text-[var(--text-muted)]">Lade Event-Log …</p>
          ) : workflowEvents.length === 0 ? (
            <p className="px-1 py-2 text-xs text-[var(--text-muted)]">Keine protokollierten Workflow-Events vorhanden.</p>
          ) : (
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {workflowEvents.map((e, i) => (
                <div
                  key={String(e.id ?? `${e.created_at ?? ""}-${i}`)}
                  className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2.5 py-1.5 text-xs"
                >
                  <span className="font-mono font-sans! text-[var(--text-muted)]">{e.created_at ?? "—"}</span>{" "}
                  <span className="font-bold text-[var(--text-primary)]">{e.title || e.event_type || "Event"}</span>
                  {e.status && <Badge tone="neutral" className="ml-1.5 font-mono font-sans! text-xs">{e.status}</Badge>}
                  <span className="block truncate text-[var(--text-muted)]">
                    {[e.source, e.event_type, e.summary].filter(Boolean).join(" · ")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </Card>
  );
}
