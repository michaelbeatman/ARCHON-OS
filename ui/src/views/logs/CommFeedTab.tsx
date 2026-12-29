import { useCallback, useEffect, useMemo, useState } from "react";
import { Hash, Radio, Search, Send, XOctagon } from "lucide-react";
import {
  ApiError,
  apiFetch,
  type CommFeedItem,
  type CommFeedResponse,
  type OrgChartResponse,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";
import { Avatar, Button, EmptyState, Hint, Input, Pane, Select, Switch } from "@/components/ui";
import { shortWhen, toMillis } from "@/lib/messageTime";
import type { CommChannel } from "./shared";
import { collapseRepeats } from "./telemetry";

/**
 * Auto-Refresh-Intervall des Funkverkehrs (Audit 01-02).
 * Pausiert bei `document.hidden`, damit ein Hintergrund-Tab keine Requests
 * verbrennt — beim Zurueckkehren wird sofort einmal nachgeladen.
 */
const COMM_REFRESH_INTERVAL_MS = 10_000;

const CHANNELS: ReadonlyArray<{ id: CommChannel; label: string; hint: string }> = [
  { id: "all", label: "Alles", hint: "alle Nachrichten" },
  { id: "boardroom", label: "Boardroom", hint: "Debatten" },
  { id: "projects", label: "Projekte", hint: "Aufgaben und Übergaben" },
];

/** Reine Zustandsmeldungen; Stopps und Übernahmen bleiben immer sichtbar. */
const isRoutine = (item: CommFeedItem): boolean => ["status_change", "agent_started", "agent_completed"].includes(String(item.kind));

export function CommFeedTab({ refreshToken }: { refreshToken: number }) {

  const [commFeed, setCommFeed] = useState<CommFeedItem[]>([]);
  const [commLoading, setCommLoading] = useState<boolean>(false);
  const [commError, setCommError] = useState<string | null>(null);
  const [commChannel, setCommChannel] = useState<CommChannel>("all");
  const [commParticipantFilter, setCommParticipantFilter] = useState<string | null>(null);
  const [commSender, setCommSender] = useState<string>("commander");
  const [commSenderOptions, setCommSenderOptions] = useState<Array<{ id: string; label: string }>>([
    { id: "commander", label: "Commander" },
    { id: "system_dispatcher", label: "Dispatcher" },
  ]);
  const [commDraft, setCommDraft] = useState<string>("");
  const [commSending, setCommSending] = useState<boolean>(false);
  const [query, setQuery] = useState("");
  const [showSystem, setShowSystem] = useState(false);
  const [expanded, setExpanded] = useState("");

  /**
   * `silent` = Hintergrund-Refresh: kein Spinner, kein Error-Reset-Flackern.
   * Ein fehlgeschlagener Auto-Refresh laesst die zuletzt guten Daten stehen.
   */
  const fetchCommFeed = useCallback(
    async (signal?: AbortSignal, silent = false) => {
      if (!silent) {
        setCommLoading(true);
        setCommError(null);
      }
      try {
        const data = await apiFetch<CommFeedResponse>("/api/operations/comm-feed", { signal });
        const items = Array.isArray(data.feed) ? data.feed : [];
        setCommFeed(items);
        setCommError(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (silent) return; // Auto-Refresh scheitert leise — Daten bleiben sichtbar
        setCommError(
          err instanceof ApiError
            ? `HTTP ${err.status}: ${err.message}`
            : "Kommunikations-Feed konnte nicht geladen werden.",
        );
      } finally {
        if (!silent) setCommLoading(false);
      }
    },
    [],
  );

  /**
   * 01-02: Auto-Refresh alle 10s. Läuft nur, wenn der Tab sichtbar ist;
   * `visibilitychange` lädt bei Rückkehr sofort nach. Cleanup beim Unmount
   * räumt Timer UND Listener ab.
   */
  useEffect(() => {
    let timerId: number | null = null;
    let controller: AbortController | null = null;

    const stop = () => {
      if (timerId !== null) {
        window.clearInterval(timerId);
        timerId = null;
      }
    };

    const start = () => {
      if (timerId !== null) return;
      timerId = window.setInterval(() => {
        if (document.hidden) return;
        controller?.abort();
        controller = new AbortController();
        void fetchCommFeed(controller.signal, true);
      }, COMM_REFRESH_INTERVAL_MS);
    };

    const onVisibility = () => {
      if (document.hidden) {
        stop();
        controller?.abort();
        return;
      }
      start();
      controller?.abort();
      controller = new AbortController();
      void fetchCommFeed(controller.signal, true);
    };

    if (!document.hidden) start();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      stop();
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [fetchCommFeed]);

  /** Absender-Optionen kommen aus dem Org-Chart — einmalig pro Mount. */
  useEffect(() => {
    const controller = new AbortController();

    apiFetch<OrgChartResponse>("/api/operations/org-chart", { signal: controller.signal })
      .then((org) => {
        if (!org?.teams) return;
        const seen = new Set(["commander", "system_dispatcher"]);
        const next: Array<{ id: string; label: string }> = [
          { id: "commander", label: "Commander" },
          { id: "system_dispatcher", label: "Dispatcher" },
        ];
        for (const team of org.teams) {
          for (const agent of team.agents ?? []) {
            if (agent.id && !seen.has(agent.id)) {
              seen.add(agent.id);
              next.push({ id: agent.id, label: agent.name || agent.id });
            }
          }
        }
        setCommSenderOptions(next);
      })
      .catch(() => {});

    return () => controller.abort();
  }, []);

  /** Erstes Laden — getrennt vom Intervall, damit es nicht im Timer hängt. */
  useEffect(() => {
    const controller = new AbortController();
    void fetchCommFeed(controller.signal);
    return () => controller.abort();
  }, [fetchCommFeed, refreshToken]);

  const handleSendBroadcast = useCallback(async () => {
    const message = commDraft.trim();
    if (!message || commSending) return;
    setCommSending(true);
    try {
      await apiFetch("/api/operations/comm-feed/broadcast", {
        method: "POST",
        body: { author: commSender, message },
      });
      setCommDraft("");
      await fetchCommFeed();
    } catch (err) {
      setCommError(err instanceof ApiError ? `Senden fehlgeschlagen: ${err.message}` : "Senden fehlgeschlagen");
    } finally {
      setCommSending(false);
    }
  }, [commDraft, commSending, commSender, fetchCommFeed]);

  const commParticipants = useMemo(() => {
    const map = new Map<string, { id: string; name: string; avatar?: string }>();
    for (const item of commFeed) {
      if (item.author_id && item.author_id !== "system" && !map.has(item.author_id)) {
        map.set(item.author_id, { id: item.author_id, name: item.author_name || item.author_id, avatar: item.author_avatar });
      }
    }
    return Array.from(map.values());
  }, [commFeed]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const items = [...commFeed]
      .sort((a, b) => toMillis(a.timestamp) - toMillis(b.timestamp))
      .filter((item) => {
        if (commParticipantFilter && item.author_id !== commParticipantFilter && item.target_id !== commParticipantFilter) return false;
        if (commChannel === "boardroom") {
          const hay = `${item.channel ?? ""} ${item.type ?? ""} ${item.message ?? ""}`.toLowerCase();
          if (!hay.includes("boardroom") && !hay.includes("debat")) return false;
        }
        if (commChannel === "projects" && !item.task_id && !(item.channel ?? "").toLowerCase().includes("project")) return false;
        if (!showSystem && isRoutine(item)) return false;
        return !needle || `${item.author_name ?? ""} ${item.message ?? ""} ${item.task_title ?? ""}`.toLowerCase().includes(needle);
      });
    return collapseRepeats(items, (item) => `${item.kind ?? item.type}|${item.author_id}|${item.message}`);
  }, [commFeed, commParticipantFilter, commChannel, query, showSystem]);

  const channel = CHANNELS.find((c) => c.id === commChannel)!;
  const participant = commParticipants.find((p) => p.id === commParticipantFilter);
  const title = participant?.name ?? channel.label;
  const side = (active: boolean) =>
    cn(
      "flex w-full cursor-pointer items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-3 py-2 text-left",
      active ? "border-[var(--ds-text-primary)]" : "border-transparent hover:bg-[var(--ds-bg-subtle)]",
    );

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[280px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="min-h-0 space-y-1 lg:overflow-y-auto">
        <h2 className="text-[13px] font-semibold text-[var(--ds-text-muted)]">Kanäle</h2>
        {CHANNELS.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCommChannel(c.id);
              setCommParticipantFilter(null);
            }}
            className={side(commChannel === c.id && !commParticipantFilter)}
          >
            <Hash className="h-4 w-4 shrink-0" />
            <span>
              <span className="block text-[13px] font-semibold">{c.label}</span>
              <span className="block text-xs text-[var(--ds-text-muted)]">{c.hint}</span>
            </span>
          </button>
        ))}
        {commParticipants.length ? <h2 className="pt-2 text-[13px] font-semibold text-[var(--ds-text-muted)]">Teilnehmer</h2> : null}
        {commParticipants.map((p) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setCommParticipantFilter((prev) => (prev === p.id ? null : p.id))}
            className={side(commParticipantFilter === p.id)}
          >
            <Avatar src={p.avatar} name={p.name} size={28} />
            <span className="truncate text-[13px] font-semibold">{p.name}</span>
          </button>
        ))}
      </div>

      <Pane className="flex min-h-0 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
          <h2 className="min-w-0 flex-1 truncate text-[16px] font-semibold">{title}</h2>
          <span className="w-[220px]">
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Suchen" aria-label="Nachrichten suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
          </span>
          <label className="flex items-center gap-2 text-[13px]">
            Systemmeldungen
            <Switch checked={showSystem} onCheckedChange={setShowSystem} aria-label="Systemmeldungen" className="[&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]" />
          </label>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-[13px] select-text">
          {commError ? (
            <Hint tone="bad">{commError}</Hint>
          ) : null}
          {!rows.length ? <EmptyState icon={<Radio className="h-4 w-4" />} title={commLoading ? "Lädt …" : "Keine Nachrichten"} /> : null}
          {rows.map(({ item, repeats }) => {
            const key = String(item.id);
            const stop = item.kind === "emergency_abort";
            if (repeats.length > 1) {
              const open = expanded === key;
              return (
                <div key={key} className="rounded-[12px] border border-[var(--ds-border)] px-4 py-2.5">
                  <button type="button" onClick={() => setExpanded(open ? "" : key)} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 text-left">
                    {stop ? <XOctagon className="h-4 w-4 shrink-0" /> : null}
                    <span className="min-w-0 flex-1">
                      <span className="font-semibold">{stop ? "Notfall-Stopp" : item.message || item.kind}</span>, {repeats.length}-mal zwischen{" "}
                      {shortWhen(toMillis(repeats[0]!.timestamp))} und {shortWhen(toMillis(item.timestamp))}
                    </span>
                    <span className="font-semibold">{open ? "Zuklappen" : "Aufklappen"}</span>
                  </button>
                  {open ? (
                    <ul className="mt-2 space-y-1 text-xs text-[var(--ds-text-muted)]">
                      {repeats.map((r) => (
                        <li key={String(r.id)}>
                          {shortWhen(toMillis(r.timestamp))}: {r.message || r.kind}
                          {r.task_title ? ` (${r.task_title})` : ""}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              );
            }
            return (
              <div key={key} className="flex items-start gap-3">
                <Avatar src={item.author_avatar} name={item.author_name || item.author_id || "System"} size={32} />
                <div className="min-w-0">
                  <p>
                    <span className="font-semibold">{item.author_name || item.author_id || "System"}</span>{" "}
                    <span className="text-xs text-[var(--ds-text-muted)]">{shortWhen(toMillis(item.timestamp))}</span>
                  </p>
                  <p className="break-words whitespace-pre-wrap">{item.message || item.kind}</p>
                  {item.task_id && item.task_id !== "system" ? (
                    <button type="button" onClick={() => openDialog("openTaskDetailModal", { args: [item.task_id] })} className="cursor-pointer text-xs text-[var(--ds-text-muted)] underline">
                      {item.task_title || String(item.task_id)}
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex shrink-0 items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
          <Select aria-label="Absender" value={commSender} onChange={(e) => setCommSender(e.target.value)}>
            {commSenderOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                Als {opt.label}
              </option>
            ))}
          </Select>
          <Input
            value={commDraft}
            onChange={(e) => setCommDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSendBroadcast();
              }
            }}
            placeholder="Nachricht an alle"
            aria-label="Nachricht"
          />
          <Button variant="primary" disabled={commSending || !commDraft.trim()} onClick={() => void handleSendBroadcast()}>
            <Send className="h-4 w-4" />
            Senden
          </Button>
        </div>
      </Pane>
    </div>
  );
}
