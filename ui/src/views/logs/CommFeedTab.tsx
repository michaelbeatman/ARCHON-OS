import { useCallback, useEffect, useMemo, useState } from "react";
import { Radio, RefreshCw, Send, ShieldAlert } from "lucide-react";
import {
  ApiError,
  apiFetch,
  type CommFeedItem,
  type CommFeedResponse,
  type OrgChartResponse,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import type { CommChannel } from "./shared";

interface CommFeedTabProps {
  onCountChange?: (count: number) => void;
}

/**
 * Auto-Refresh-Intervall des Funkverkehrs (Audit 01-02).
 * Pausiert bei `document.hidden`, damit ein Hintergrund-Tab keine Requests
 * verbrennt — beim Zurueckkehren wird sofort einmal nachgeladen.
 */
const COMM_REFRESH_INTERVAL_MS = 10_000;

export function CommFeedTab({ onCountChange }: CommFeedTabProps) {
  const { t, lang } = useI18n();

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
  const [commUpdatedAt, setCommUpdatedAt] = useState<Date | null>(null);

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
        setCommUpdatedAt(new Date());
        onCountChange?.(items.length);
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
    [onCountChange],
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
  }, [fetchCommFeed]);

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
      if (item.author_id && !map.has(item.author_id)) {
        map.set(item.author_id, {
          id: item.author_id,
          name: item.author_name || item.author_id,
          avatar: item.author_avatar,
        });
      }
    }
    return Array.from(map.values());
  }, [commFeed]);

  const filteredCommFeed = useMemo(() => {
    return commFeed.filter((item) => {
      if (commParticipantFilter && item.author_id !== commParticipantFilter && item.target_id !== commParticipantFilter) {
        return false;
      }
      if (commChannel === "boardroom") {
        const hay = `${item.channel ?? ""} ${item.type ?? ""} ${item.message ?? ""}`.toLowerCase();
        return hay.includes("boardroom") || hay.includes("debat");
      }
      if (commChannel === "projects") {
        return Boolean(item.task_id) || (item.channel ?? "").toLowerCase().includes("project");
      }
      return true;
    });
  }, [commFeed, commParticipantFilter, commChannel]);

  return (
    <div className="flex-1 min-h-0 flex gap-3 overflow-hidden">
      <Card className="-mt-2 w-64 lg:w-72 shrink-0 flex flex-col overflow-hidden">
        <div className="px-3 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between">
          <span className="text-xs font-mono font-sans! font-bold uppercase text-[var(--text-muted)]">
            {t("view.operations.comm_channels_title", "Kommunikations-Kanäle")}
          </span>
          <span className="w-2 h-2 rounded-full bg-[var(--status-success)] animate-pulse" />
        </div>

        <div className="p-2 space-y-1 border-b border-[var(--border-subtle)]">
          {(
            [
              { id: "all", label: "#all-stream", badge: String(commFeed.length) },
              { id: "boardroom", label: "#boardroom", badge: "Arena" },
              { id: "projects", label: "#projekte-tasks", badge: "Tasks" },
            ] as const
          ).map((ch) => {
            const active = commChannel === ch.id && !commParticipantFilter;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => {
                  setCommChannel(ch.id);
                  setCommParticipantFilter(null);
                }}
                className={cn(
                  "w-full px-2.5 py-2 rounded-[var(--radius-md)] text-left text-xs font-mono font-sans! transition-colors cursor-pointer flex items-center justify-between",
                  active
                    ? "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold"
                    : "hover:bg-[var(--surface-muted)] text-[var(--text-secondary)]",
                )}
              >
                <span>{ch.label}</span>
                <span className="text-xs opacity-80">{ch.badge}</span>
              </button>
            );
          })}
        </div>

        <div className="px-3 pt-2.5 pb-1">
          <span className="text-xs font-mono font-sans! font-bold uppercase text-[var(--text-muted)]">
            {t("view.operations.comm_filter_title", "Teilnehmer-Filter")}
          </span>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2 pt-0 space-y-1">
          {commParticipants.map((p) => {
            const active = commParticipantFilter === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setCommParticipantFilter((prev) => (prev === p.id ? null : p.id))}
                className={cn(
                  "w-full px-2.5 py-1.5 rounded-[var(--radius-sm)] text-left text-xs transition-colors cursor-pointer flex items-center gap-2",
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-primary)] font-semibold border border-[var(--accent-primary)]"
                    : "hover:bg-[var(--surface-muted)] text-[var(--text-secondary)] border border-transparent",
                )}
              >
                <img
                  src={p.avatar || "/static/avatars/avatar_001.jpg"}
                  alt={p.name}
                  className="w-5 h-5 rounded-full object-cover shrink-0 border border-[var(--border-subtle)]"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).src = "/static/avatars/avatar_001.jpg";
                  }}
                />
                <span className="truncate">{p.name}</span>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-2 h-2 rounded-full bg-[var(--status-success)] animate-pulse shrink-0" />
            <span className="text-xs font-mono font-sans! font-bold truncate text-[var(--text-primary)]">
              {commParticipantFilter
                ? `Funkverkehr gefiltert: ${commParticipantFilter}`
                : `#${commChannel === "all" ? "all-stream" : commChannel} — Funkverkehr`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {commUpdatedAt && (
              <span className="text-xs font-mono font-sans! text-[var(--text-muted)] hidden sm:inline">
                {commUpdatedAt.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
            <Button
              size="icon"
              variant="secondary"
              title="Feed aktualisieren (Auto-Refresh alle 10s)"
              aria-label="Feed aktualisieren"
              aria-busy={commLoading}
              disabled={commLoading}
              onClick={() => void fetchCommFeed()}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", commLoading && "animate-spin")} />
            </Button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto archon-scroll bg-[var(--surface-canvas)] p-4 space-y-2.5 select-text">
          {commError && (
            <EmptyState
              icon={<ShieldAlert className="w-4 h-4 text-[var(--status-danger)]" />}
              title="Feed konnte nicht geladen werden"
              description={commError}
              action={
                <Button size="xs" onClick={() => void fetchCommFeed()}>
                  Erneut laden
                </Button>
              }
            />
          )}

          {!commError && commLoading && commFeed.length === 0 && (
            <div className="space-y-2">
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          )}

          {!commError && !commLoading && filteredCommFeed.length === 0 && (
            <EmptyState icon={<Radio className="w-4 h-4" />} title="Keine internen Nachrichten für diesen Filter" />
          )}

          {filteredCommFeed.map((item, idx) => {
            const isEvent = item.type === "event_handoff";
            const timeStr = item.timestamp
              ? new Date(item.timestamp).toLocaleTimeString(lang, {
                  hour: "2-digit",
                  minute: "2-digit",
                  second: "2-digit",
                })
              : "";
            return (
              <div
                key={String(item.id ?? idx)}
                className={cn(
                  "p-3 rounded-[var(--radius-md)] border space-y-1.5",
                  isEvent
                    ? "bg-[var(--status-info-bg)] border-[var(--status-info-border)]"
                    : "bg-[var(--surface-card)] border-[var(--border-subtle)]",
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isEvent ? (
                      <Badge tone="info">DISPATCHER EVENT</Badge>
                    ) : (
                      <>
                        <img
                          src={item.author_avatar || "/static/avatars/avatar_001.jpg"}
                          alt={item.author_name || "Agent"}
                          className="w-6 h-6 rounded-full object-cover border border-[var(--border-subtle)] shrink-0"
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/static/avatars/avatar_001.jpg";
                          }}
                        />
                        <span className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {item.author_name || item.author_id || "System"}
                        </span>
                      </>
                    )}
                    <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{timeStr}</span>
                  </div>
                  {item.task_id && <Badge tone="accent">Task: {String(item.task_id)}</Badge>}
                </div>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed whitespace-pre-wrap break-words">
                  {item.message || ""}
                </p>
              </div>
            );
          })}
        </div>

        <div className="p-3 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] flex items-center gap-2 shrink-0">
          <Select
            aria-label="Absender"
            value={commSender}
            onChange={(e) => setCommSender(e.target.value)}
            className="font-mono font-sans! shrink-0"
          >
            {commSenderOptions.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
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
            placeholder={t("view.operations.ph_comm_input", "Funkspruch oder Anweisung an den Kanal senden (Enter)...")}
          />
          <Button variant="primary" disabled={commSending || !commDraft.trim()} onClick={() => void handleSendBroadcast()}>
            <Send className="w-3.5 h-3.5" />
            {t("view.operations.action_send", "Senden")}
          </Button>
        </div>
      </Card>
    </div>
  );
}
