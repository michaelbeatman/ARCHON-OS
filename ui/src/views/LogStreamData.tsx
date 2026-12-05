// Echte Telemetrie-Daten für die generierte Log-Stream-Ansicht.
//
// Zwei reale Quellen, bewusst getrennt gekennzeichnet:
//   1. Container-/Profil-Logs als Pull (3s):
//        /api/v1/container/all-logs?tail=80
//        /api/v1/container/logs?container_name=…&tail=200
//        /api/v1/hermes/profile-logs?profile_id=…&tail=80
//      Der Event-Bus liefert Ereignisse, KEINE Logzeilen — deshalb bleibt das
//      Polling für Logzeilen auch bei verbundenem SSE bestehen.
//   2. Event-Bus als Push (SSE): /api/v1/events/stream (text/event-stream).
//      Wird vor dem Verbindungsaufbau per nacktem fetch geprüft; das Ergebnis
//      (HTTP-Status + Content-Type) steht als Statuszeile im Terminal.
//
// Fällt der Bus aus, wird das ehrlich als "nicht erreichbar (HTTP …)" gemeldet
// und das Audit-Log (/api/operations/governance/audit-log) als klar markierter
// Fallback gerendert. Kein dangerouslySetInnerHTML, kein iframe, keine
// erfundenen Zeilen, keine Live-Simulation.

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";

const SSE_URL = "/api/v1/events/stream";
const LOGS_ALL_URL = "/api/v1/container/all-logs?tail=80";
const EVENTS_API = "/api/v2/workflows/events?limit=100";
const AUDIT_API = "/api/operations/governance/audit-log?limit=100";

const FETCH_TIMEOUT_MS = 7000;
const PROBE_TIMEOUT_MS = 3000;
const POLL_MS = 3000;
const MAX_LOG_LINES = 400;
const MAX_LIVE_EVENTS = 40;

type Mode = "containers" | "profiles" | "audit" | "events" | "comm";

interface Target {
  lines: HTMLElement | null;
  events: HTMLElement | null;
}

interface SseState {
  phase: "probe" | "live" | "down";
  detail: string;
}

interface LiveEvent {
  key: string;
  at: string;
  type: string;
  source: string;
  text: string;
}

interface WorkflowEvent {
  id?: string;
  source?: string;
  event_type?: string;
  title?: string;
  summary?: string;
  status?: string;
  created_at?: string;
}

interface AuditEntry {
  id?: number | string;
  timestamp?: string;
  category?: string;
  action?: string;
  event_type?: string;
  agent_id?: string;
}

/** fetch mit hartem 7000-ms-Abbruch; Fehler werden als Status 0 gemeldet. */
async function fetchJson<T>(
  url: string,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { Accept: "application/json" },
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, status: res.status, data: null };
    return { ok: true, status: res.status, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, data: null };
  } finally {
    window.clearTimeout(timer);
  }
}

/**
 * Prüft den SSE-Bus, ohne den Stream zu lesen. `res.body` bleibt ungelesen und
 * wird sofort verworfen — ein `res.json()` würde an einem endlosen Stream
 * hängen. Liefert den echten HTTP-Status für die Statuszeile.
 */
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
    return {
      reachable: isStream,
      detail: `HTTP ${res.status} · ${shortType}`,
    };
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

function lineTone(line: string): string {
  const upper = line.toUpperCase();
  if (/ERROR|CRITICAL|EXCEPTION|TRACEBACK|FATAL|FAIL/.test(upper)) {
    return "text-rose-500 dark:text-rose-400";
  }
  if (/WARN|WARNING|CONFLICT/.test(upper)) return "text-amber-600 dark:text-amber-400";
  if (/INFO|HTTP|GET |POST /.test(upper)) return "text-[var(--foreground)]";
  return "text-[var(--muted-foreground)]";
}

export function LogStreamData({ viewId }: { viewId: string }) {
  const [target, setTarget] = useState<Target>({ lines: null, events: null });
  const [mode, setMode] = useState<Mode>("containers");
  const [container, setContainer] = useState<string>("all");
  const [profileId, setProfileId] = useState<string>("default");
  const [lines, setLines] = useState<string[] | null>(null);
  const [logError, setLogError] = useState<string | null>(null);
  const [sourceLabel, setSourceLabel] = useState<string>(LOGS_ALL_URL);
  const [sse, setSse] = useState<SseState>({ phase: "probe", detail: "prüfe Event-Bus …" });
  const [liveEvents, setLiveEvents] = useState<LiveEvent[]>([]);
  const [workflowEvents, setWorkflowEvents] = useState<WorkflowEvent[] | null>(null);
  const [eventError, setEventError] = useState<string | null>(null);
  const [audit, setAudit] = useState<AuditEntry[] | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const eventSeq = useRef(0);
  const active = viewId === "log-stream";

  /* ------------------------------------------------------------------ */
  /* Ziele finden: 250 ms, maximal 8 s                                   */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const find = () => {
      const linesEl = document.getElementById("logstream-terminal-lines");
      const eventsEl = document.getElementById("logstream-events-console");
      if (linesEl || eventsEl) {
        setTarget((prev) =>
          prev.lines === linesEl && prev.events === eventsEl
            ? prev
            : { lines: linesEl, events: eventsEl },
        );
      }
      return Boolean(linesEl && eventsEl);
    };
    if (find()) return () => {
      alive = false;
    };
    const iv = window.setInterval(() => {
      if (!alive) return;
      if (find()) window.clearInterval(iv);
    }, 250);
    window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [active]);

  /* ------------------------------------------------------------------ */
  /* Tabs + Quellen-Auswahl (die generierten Buttons haben keinen        */
  /* eigenen Handler — hier wird nur die Sichtbarkeit geschaltet).       */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active) return;

    const setVisible = (id: string, visible: boolean) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.classList.toggle("hidden", !visible);
      if (visible) el.style.removeProperty("display");
      else el.style.display = "none";
    };

    const applyMode = (next: Mode) => {
      const consoleView = next === "containers" || next === "profiles";
      setVisible("logstream-main-console", consoleView);
      setVisible("logstream-audit-console", next === "audit");
      setVisible("logstream-events-console", next === "events");
      setVisible("ops-view-comm", next === "comm");
      setVisible("log-pane-containers", next !== "profiles");
      setVisible("log-pane-profiles", next === "profiles");
      setMode(next);
    };

    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>(
        "#log-subtab-btn-containers, #log-subtab-btn-profiles, #log-subtab-btn-audit, #log-subtab-btn-events, #log-subtab-btn-comm, [id^='logside-btn-'], [id^='logside-prof-btn-']",
      );
      if (!el) return;
      const id = el.id;
      if (id.startsWith("log-subtab-btn-")) {
        const next = id.slice("log-subtab-btn-".length) as Mode;
        applyMode(next);
        return;
      }
      if (id.startsWith("logside-prof-btn-")) {
        applyMode("profiles");
        const raw = el.getAttribute("data-archon-source") || el.getAttribute("data-legacy-click") || "";
        const match = raw.match(/'([^']+)'/);
        setProfileId(match?.[1] ?? "default");
        return;
      }
      const raw = el.getAttribute("data-archon-source") || el.getAttribute("data-legacy-click") || "";
      const match = raw.match(/'([^']+)'/);
      const name = match?.[1];
      if (name) {
        setContainer(name);
        applyMode("containers");
      }
    };

    document.addEventListener("click", onClick, true);
    // Die generierten Tab-Buttons tragen noch data-legacy-click. Der Legacy-Bus
    // sucht dann per Teilstring ein Element und meldet "nicht verdrahtet" —
    // obwohl hier verdrahtet ist. Attribut entfernen, Handler bleibt unserer.
    document
      .querySelectorAll<HTMLElement>(
        "#log-subtab-btn-containers, #log-subtab-btn-profiles, #log-subtab-btn-audit, #log-subtab-btn-events, #log-subtab-btn-comm",
      )
      .forEach((btn) => btn.removeAttribute("data-legacy-click"));
    // Quellen-Buttons ebenso: HANDLERS.setLogStreamContainer klickt das Element
    // selbst erneut an -> Endlos-Rekursion. Wert vorher sichern.
    document
      .querySelectorAll<HTMLElement>("[id^='logside-btn-'], [id^='logside-prof-btn-']")
      .forEach((btn) => {
        const raw = btn.getAttribute("data-legacy-click");
        if (raw) {
          btn.setAttribute("data-archon-source", raw);
          btn.removeAttribute("data-legacy-click");
        }
      });
    return () => document.removeEventListener("click", onClick, true);
  }, [active]);

  /* ------------------------------------------------------------------ */
  /* Logzeilen pollen (Container oder Hermes-Profil)                     */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active) return;
    if (mode !== "containers" && mode !== "profiles") return;
    let alive = true;
    let timer: number | undefined;

    const url = () => {
      if (mode === "profiles") {
        return `/api/v1/hermes/profile-logs?profile_id=${encodeURIComponent(profileId || "default")}&tail=80`;
      }
      return container === "all"
        ? LOGS_ALL_URL
        : `/api/v1/container/logs?container_name=${encodeURIComponent(container)}&tail=200`;
    };

    setLines(null);
    setLogError(null);

    const load = async () => {
      const currentUrl = url();
      setSourceLabel(currentUrl);
      const res = await fetchJson<{ logs?: string }>(currentUrl);
      if (!alive) return;
      if (res.ok && res.data) {
        const raw = typeof res.data.logs === "string" ? res.data.logs : "";
        const next = raw
          ? raw
              .split("\n")
              .filter((line) => line.trim().length > 0)
              .slice(-MAX_LOG_LINES)
          : [];
        setLines(next);
        setLogError(null);
      } else {
        setLogError(
          res.status === 401
            ? "Login erforderlich (HTTP 401)"
            : res.status === 0
              ? `Zeitüberschreitung nach ${FETCH_TIMEOUT_MS} ms`
              : `HTTP ${res.status}`,
        );
      }
      if (alive) timer = window.setTimeout(load, POLL_MS);
    };

    void load();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
  }, [active, mode, container, profileId]);

  /* ------------------------------------------------------------------ */
  /* Event-Bus: Probe, dann EventSource                                  */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active) return;
    let alive = true;
    let source: EventSource | null = null;

    void (async () => {
      const probe = await probeSse();
      if (!alive) return;
      if (!probe.reachable) {
        setSse({ phase: "down", detail: `${probe.detail} — Event-Bus nicht erreichbar` });
        return;
      }
      try {
        source = new EventSource(SSE_URL, { withCredentials: true });
      } catch {
        setSse({ phase: "down", detail: "EventSource im Browser nicht verfügbar" });
        return;
      }
      const es = source;
      es.onopen = () => {
        if (alive) setSse({ phase: "live", detail: `${probe.detail} — verbunden` });
      };
      es.onerror = () => {
        if (!alive) return;
        es.close();
        if (source === es) source = null;
        setSse({ phase: "down", detail: `${probe.detail} — Verbindung abgebrochen` });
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
          setSse({ phase: "live", detail: `${probe.detail} — verbunden` });
          return;
        }
        const pick = (key: string) => {
          const value = payload[key];
          return typeof value === "string" && value ? value : "";
        };
        const text =
          pick("title") || pick("message") || pick("summary") || pick("task_id") || pick("event_type");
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
  }, [active]);

  /* ------------------------------------------------------------------ */
  /* Audit-Fallback, sobald der Bus nicht erreichbar ist                 */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active || sse.phase !== "down") {
      if (sse.phase === "live") setAuditError(null);
      return;
    }
    let alive = true;
    void (async () => {
      const res = await fetchJson<{ entries?: AuditEntry[] }>(AUDIT_API);
      if (!alive) return;
      if (res.ok && res.data) {
        setAudit(Array.isArray(res.data.entries) ? res.data.entries : []);
        setAuditError(null);
      } else {
        setAuditError(res.status === 0 ? "Audit-Log nicht erreichbar (Timeout)" : `Audit-Log HTTP ${res.status}`);
      }
    })();
    return () => {
      alive = false;
    };
  }, [active, sse.phase]);

  /* ------------------------------------------------------------------ */
  /* Protokollierte Workflow-Events (Event-Bus-Tab)                      */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const load = async () => {
      const res = await fetchJson<{ events?: WorkflowEvent[] }>(EVENTS_API);
      if (!alive) return;
      if (res.ok && res.data) {
        setWorkflowEvents(Array.isArray(res.data.events) ? res.data.events : []);
        setEventError(null);
      } else {
        setEventError(res.status === 0 ? "Event-Log nicht erreichbar (Timeout)" : `Event-Log HTTP ${res.status}`);
      }
    };
    void load();
    const iv = window.setInterval(load, 15000);
    return () => {
      alive = false;
      window.clearInterval(iv);
    };
  }, [active]);

  /* ------------------------------------------------------------------ */
  /* Capture-Platzhalter ausblenden (nie löschen) + Zeilenzähler         */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const el = target.lines;
    if (!el) return;
    [...el.children].forEach((child) => {
      const node = child as HTMLElement;
      if (!node.hasAttribute("data-archon-log")) node.style.display = "none";
    });
  }, [target.lines, lines, sse.phase]);

  useEffect(() => {
    const counter = document.getElementById("logstream-footer-line-count");
    if (!counter || !lines) return;
    counter.textContent = `${lines.length} Zeilen angezeigt`;
  }, [lines]);

  const statusColor =
    sse.phase === "live"
      ? "text-emerald-600 dark:text-emerald-400"
      : sse.phase === "down"
        ? "text-rose-500 dark:text-rose-400"
        : "text-[var(--muted-foreground)]";

  const liveCount = liveEvents.length;
  const auditFallback = useMemo(
    () => (audit ? audit.slice(0, 60) : null),
    [audit],
  );

  if (!active || (!target.lines && !target.events)) return null;

  /* ---------------------------- Terminal ---------------------------- */
  const terminal = target.lines
    ? createPortal(
        <>
          <div
            data-archon-log="status"
            className="pb-1.5 mb-1.5 border-b border-[var(--border)] flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px]"
          >
            <span className={`font-bold ${statusColor}`}>
              {sse.phase === "live"
                ? "● Event-Bus verbunden"
                : sse.phase === "down"
                  ? "✕ Event-Bus nicht erreichbar"
                  : "… Event-Bus wird geprüft"}
            </span>
            <span className="text-[var(--muted-foreground)]">{sse.detail}</span>
            <span className="text-[var(--muted-foreground)]">
              · {liveCount} Live-Event{liveCount === 1 ? "" : "s"}
            </span>
            <span className="text-[var(--muted-foreground)] font-mono truncate max-w-[28rem]">
              · Quelle: {sourceLabel}
            </span>
          </div>

          {sse.phase === "down" && (
            <div
              data-archon-log="fallback"
              className="mb-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-2 text-[10.5px] font-mono text-amber-700 dark:text-amber-300"
            >
              FALLBACK — kein Live-Stream. Stattdessen Audit-Log{" "}
              <span className="font-bold">/api/operations/governance/audit-log</span>
              {auditFallback
                ? ` (${auditFallback.length} Einträge)`
                : auditError
                  ? `: ${auditError}`
                  : " wird geladen …"}
              . Diese Zeilen sind protokollierte Audit-Sätze, keine Live-Events.
            </div>
          )}

          {sse.phase === "down" && auditFallback && auditFallback.length > 0 && (
            <div data-archon-log="audit-lines" className="mb-2">
              {auditFallback.map((entry, index) => (
                <div
                  key={`${entry.id ?? index}-audit`}
                  data-archon-log="audit-line"
                  className="whitespace-pre-wrap break-words text-[var(--muted-foreground)]"
                >
                  <span className="text-[var(--muted-foreground)]">
                    [{(entry.timestamp || "").replace("T", " ").slice(0, 19) || "—"}]
                  </span>{" "}
                  <span className="font-bold text-amber-600 dark:text-amber-400">
                    AUDIT {String(entry.category ?? "system").toUpperCase()}
                  </span>{" "}
                  <span className="text-[var(--foreground)]">
                    {entry.action || entry.event_type || ""}
                  </span>{" "}
                  <span className="text-sky-600 dark:text-sky-400">{entry.agent_id || "system"}</span>{" "}
                  <span>#{String(entry.id ?? "")}</span>
                </div>
              ))}
            </div>
          )}

          {liveEvents.length > 0 && (
            <div data-archon-log="sse-lines" className="mb-2">
              <div className="text-[10px] uppercase tracking-wider font-bold text-indigo-500 dark:text-indigo-400 mb-0.5">
                Event-Bus (Live, neueste zuerst)
              </div>
              {liveEvents.map((event) => (
                <div key={event.key} data-archon-log="sse-line" className="whitespace-pre-wrap break-words">
                  <span className="text-[var(--muted-foreground)]">[{event.at || "--:--:--"}]</span>{" "}
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">{event.type}</span>{" "}
                  <span className="text-[var(--muted-foreground)]">{event.source}</span>{" "}
                  <span className="text-[var(--foreground)]">{event.text}</span>
                </div>
              ))}
            </div>
          )}

          {lines === null && !logError && (
            <div data-archon-log="loading" className="italic text-[var(--muted-foreground)] py-2">
              Lade Logzeilen von {sourceLabel} …
            </div>
          )}

          {logError && (
            <div data-archon-log="error" className="text-rose-500 dark:text-rose-400 py-2">
              Log-Abruf fehlgeschlagen: {logError} — neuer Versuch in {POLL_MS / 1000}s.
            </div>
          )}

          {lines !== null && lines.length === 0 && (
            <div data-archon-log="empty" className="italic text-[var(--muted-foreground)] py-2">
              Der Endpunkt antwortet, liefert aber keine Logzeilen ({sourceLabel}). Es werden keine
              Zeilen erfunden.
            </div>
          )}

          {lines !== null &&
            lines.map((line, index) => (
              <div
                key={`${index}-${line.slice(0, 24)}`}
                data-archon-log="line"
                className={`whitespace-pre-wrap break-words ${lineTone(line)}`}
              >
                {line}
              </div>
            ))}
        </>,
        target.lines,
      )
    : null;

  /* ------------------------- Event-Bus-Konsole ---------------------- */
  const eventsPane = target.events
    ? createPortal(
        <>
          <div className="p-3 border-b border-[var(--border)] flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold uppercase font-mono tracking-wider text-[var(--foreground)]">
                Event-Bus — protokollierte Events
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[var(--secondary)] border border-[var(--border)]">
                {workflowEvents ? `${workflowEvents.length}` : "…"}
              </span>
            </div>
            <span className="text-[10px] font-mono text-[var(--muted-foreground)] truncate">
              {EVENTS_API}
            </span>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            {eventError && (
              <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-mono text-rose-600 dark:text-rose-400">
                {eventError}
              </div>
            )}
            {workflowEvents === null && !eventError && (
              <div className="p-6 text-center text-xs font-mono text-[var(--muted-foreground)] italic">
                Lade protokollierte Events …
              </div>
            )}
            {workflowEvents !== null && workflowEvents.length === 0 && (
              <div className="p-8 text-center text-xs font-mono text-[var(--muted-foreground)]">
                Noch keine Event-Bus-Einträge protokolliert.
              </div>
            )}
            {workflowEvents?.map((event, index) => (
              <div
                key={event.id ?? `${index}-wf`}
                className="p-2.5 rounded-xl border border-[var(--border)] bg-[var(--background)] flex flex-wrap items-start justify-between gap-2 text-xs"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded border border-[var(--border)] bg-[var(--secondary)] text-[10px] font-mono">
                      {event.status || "?"}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-600 dark:text-indigo-400 text-[10px] font-mono">
                      {event.source || "?"}.{event.event_type || "?"}
                    </span>
                    <span className="font-semibold text-[var(--foreground)] truncate">
                      {event.title || "(ohne Titel)"}
                    </span>
                  </div>
                  {event.summary ? (
                    <div className="text-[11px] text-[var(--muted-foreground)] line-clamp-2">
                      {event.summary}
                    </div>
                  ) : null}
                </div>
                <span className="text-[10px] font-mono text-[var(--muted-foreground)] shrink-0">
                  {(event.created_at || "").replace("T", " ").slice(0, 19)}
                </span>
              </div>
            ))}
          </div>
        </>,
        target.events,
      )
    : null;

  return (
    <>
      {terminal}
      {eventsPane}
    </>
  );
}
