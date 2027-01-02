/**
 * Ereignisse: was etwas ausgelöst hat und was daraus wurde.
 *
 * Zwei Quellen, in einer Liste:
 *  1. Protokollierte Ereignisse: GET /api/v2/workflows/events?limit=100 (alle 15 s).
 *  2. Live vom Bus: EventSource auf /api/v1/events/stream (höchstens 40).
 * Fällt der Bus aus, steht das so da. Es werden keine Zeilen erfunden.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Info, Plus, Zap } from "lucide-react";
import { Button, Chip, EmptyState, Fold, Hint, IconTile, Pane, PillFilter, Select } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { shortWhen, toMillis } from "@/lib/messageTime";
import { goTo } from "@/lib/navigate";
import { startVisiblePolling } from "@/lib/polling";
import { groupEvents, type BusEvent, type EventGroup, type EventOutcome } from "./telemetry";

const SSE_URL = "/api/v1/events/stream";
const EVENTS_API = "/api/v2/workflows/events?limit=100";
const POLL_MS = 15000;
const MAX_LIVE_EVENTS = 40;

type Filter = "all" | "fired" | "none" | "failed";

const SOURCES: Record<string, string> = {
  watchdog: "Internet-Watchdog",
  inbox: "Eingang",
  calendar: "Kalender",
  research: "Research Lab",
  boardroom: "AI-Boardroom",
  approval: "Freigaben",
  n8n: "n8n",
  manual: "Von Hand",
  system: "System",
};

const OUTCOME: Record<EventOutcome, { chip: string; tone: "ok" | "neutral" | "bad" | "warn"; note: string }> = {
  fired: { chip: "ausgelöst", tone: "ok", note: "Ein Ablauf hat darauf reagiert." },
  none: { chip: "kein Ablauf", tone: "neutral", note: "Für dieses Ereignis ist kein Ablauf eingerichtet. Das ist kein Fehler." },
  waiting: { chip: "wartet", tone: "warn", note: "Der Ablauf wartet auf deine Freigabe." },
  failed: { chip: "Fehler", tone: "bad", note: "Das Auslösen hat nicht geklappt. Näheres steht unter „Technische Details“." },
  live: { chip: "live", tone: "neutral", note: "Gerade eben vom Ereignis-Bus empfangen." },
};

const groupTitle = (group: EventGroup) => group.items[0]!.title || `${SOURCES[group.source] ?? group.source}: ${group.type}`;

function fromRecord(record: Record<string, unknown>, key: string, status: string): BusEvent {
  const str = (k: string) => (typeof record[k] === "string" ? (record[k] as string) : "");
  return {
    key,
    type: str("event_type") || str("type") || "Ereignis",
    source: str("source") || str("agent_id") || str("channel") || "system",
    title: str("title") || str("message") || str("summary") || str("task_id"),
    status: status || str("status"),
    at: toMillis((record.created_at ?? record.timestamp) as string) || Date.now(),
    raw: record,
  };
}

function useBus(refreshToken: number) {
  const [logged, setLogged] = useState<BusEvent[] | null>(null);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [live, setLive] = useState<BusEvent[]>([]);
  const seq = useRef(0);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<{ events?: Array<Record<string, unknown>> }>(EVENTS_API, { timeoutMs: 7000 });
      setLogged((data.events ?? []).map((e, i) => fromRecord(e, String(e.id ?? e.event_id ?? i), "")));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ereignisse nicht erreichbar");
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load, refreshToken]);
  // Alle 15 s nachladen, aber nur bei sichtbarem Tab; beim Zurückkehren sofort.
  useEffect(() => startVisiblePolling(() => void load(), POLL_MS), [load]);

  useEffect(() => {
    const source = new EventSource(SSE_URL, { withCredentials: true });
    source.onopen = () => setConnected(true);
    source.onerror = () => {
      setConnected(false);
      if (source.readyState === EventSource.CLOSED) source.close();
    };
    source.onmessage = (event: MessageEvent<string>) => {
      const raw = typeof event.data === "string" ? event.data : "";
      if (!raw || raw.startsWith(":")) return;
      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(raw) as Record<string, unknown>;
      } catch {
        payload = { type: raw.slice(0, 120) };
      }
      setConnected(true);
      if (payload.type === "connected" || payload.type === "data_changed") return;
      seq.current += 1;
      const entry = fromRecord(payload, `live-${seq.current}`, "live");
      setLive((prev) => [entry, ...prev].slice(0, MAX_LIVE_EVENTS));
    };
    return () => source.close();
  }, []);

  return { logged, error, connected, live };
}

export function EventsTab({ refreshToken }: { refreshToken: number }) {
  const bus = useBus(refreshToken);
  const [filter, setFilter] = useState<Filter>("all");
  const [range, setRange] = useState("7");
  const [selectedKey, setSelectedKey] = useState("");

  const midnight = new Date().setHours(0, 0, 0, 0);
  const start = range === "0" ? 0 : midnight - (Number(range) - 1) * 86_400_000;
  const events = [...bus.live, ...(bus.logged ?? [])].filter((e) => e.at >= start);
  const groups = groupEvents(events);
  const inFilter = (g: EventGroup, f: Filter) => f === "all" || (f === "fired" ? g.outcome === "fired" || g.outcome === "waiting" : g.outcome === f);
  const count = (f: Filter) => groups.filter((g) => inFilter(g, f)).reduce((sum, g) => sum + g.items.length, 0);
  const visible = groups.filter((g) => inFilter(g, filter));
  const selected = visible.find((g) => g.key === selectedKey) ?? visible[0] ?? null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <PillFilter<Filter>
          items={[
            { id: "all", label: "Alle", count: count("all") },
            { id: "fired", label: "Ausgelöst", count: count("fired") },
            { id: "none", label: "Ohne Folge", count: count("none") },
            { id: "failed", label: "Fehler", count: count("failed") },
          ]}
          value={filter}
          onChange={setFilter}
          aria-label="Ergebnis"
        />
        <span className="ml-auto flex items-center gap-2">
          <Chip tone={bus.connected ? "ok" : bus.connected === false ? "bad" : "neutral"}>
            {bus.connected ? "Live verbunden" : bus.connected === false ? "Live nicht verbunden" : "Verbindet …"}
          </Chip>
          <Select aria-label="Zeitraum" value={range} onChange={(e) => setRange(e.target.value)}>
            <option value="1">Heute</option>
            <option value="7">Letzte 7 Tage</option>
            <option value="0">Alle</option>
          </Select>
        </span>
      </div>
      {bus.error ? <Hint tone="bad">{bus.error}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1.4fr)_minmax(0,0.8fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {!visible.length ? (
            <EmptyState icon={<Zap className="h-4 w-4" />} title={bus.logged === null && !bus.error ? "Lädt …" : "Keine Ereignisse"} />
          ) : null}
          {visible.map((group) => (
            <button
              key={group.key}
              type="button"
              onClick={() => setSelectedKey(group.key)}
              aria-pressed={selected?.key === group.key}
              className={cn(
                "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5 text-left",
                selected?.key === group.key ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
              )}
            >
              <IconTile>
                <Zap className="h-4 w-4" />
              </IconTile>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{groupTitle(group)}</span>
                <span className="block truncate text-xs text-[var(--ds-text-muted)]">
                  {SOURCES[group.source] ?? group.source}, zuletzt {shortWhen(group.items[0]!.at)}
                  {group.items.length > 1 ? `, ${group.items.length}-mal` : ""}
                </span>
              </span>
              <Chip tone={OUTCOME[group.outcome].tone}>{OUTCOME[group.outcome].chip}</Chip>
            </button>
          ))}
        </div>

        {selected ? (
          <Pane className="flex min-h-0 flex-col overflow-hidden">
            <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-5 text-[13px] select-text">
              <h2 className="text-[16px] font-semibold">{groupTitle(selected)}</h2>
              <Hint icon={<Info className="h-4 w-4" />}>{OUTCOME[selected.outcome].note}</Hint>
              <h3 className="font-semibold">Zuletzt</h3>
              {selected.items.slice(0, 8).map((item) => (
                <div key={item.key} className="flex gap-4">
                  <span className="w-24 shrink-0 text-[var(--ds-text-muted)]">{shortWhen(item.at)}</span>
                  <span className="min-w-0 break-words">{item.title || item.type}</span>
                </div>
              ))}
              <Fold label="Technische Details">
                <pre className="max-h-64 overflow-auto text-xs break-all whitespace-pre-wrap">{JSON.stringify(selected.items[0]!.raw, null, 2)}</pre>
              </Fold>
            </div>
            {selected.outcome === "none" ? (
              <div className="flex shrink-0 justify-end border-t border-[var(--ds-border)] px-4 py-3">
                <Button variant="primary" onClick={() => goTo("/app/operations?tab=workflows")}>
                  <Plus className="h-4 w-4" />
                  Ablauf dafür anlegen
                </Button>
              </div>
            ) : null}
          </Pane>
        ) : null}
      </div>
    </div>
  );
}
