/* Trading Desk live chat: the desk debate as a chronological group feed.
 *
 * Turns come from the shared `useBoardroomDebate` transport in arrival order.
 * A turn is mapped to its seat through the `start` frame's `desk.roster`
 * (`agent_id` → seat) — the seat labels are rendered as sent and are not
 * duplicated here.
 *
 * Round 1 is a parallel round in the engine, so no turn is ever labelled as a
 * reply to another turn: the wire carries no reply target and the rounds are
 * only separated visually.
 */

import { useEffect, useMemo } from "react";
import { CheckCircle2, CircleDashed, Gavel, ShieldAlert, XCircle } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BoardroomTurn } from "./contracts";
import type { DeskRosterEntry, DeskSeat } from "./tradingDeskContracts";
import { MarkdownBody } from "./BoardroomKit";
import type { DeskTranslate } from "./TradingDeskNotice";

/* Static per-seat accents keyed by seat — no inline styles. */
const SEAT_ACCENT: Record<DeskSeat, string> = {
  lead: "border-l-[var(--accent-primary)]",
  orderflow: "border-l-[var(--status-info)]",
  news: "border-l-[var(--status-success)]",
  execution: "border-l-[var(--status-warning)]",
  risk: "border-l-[var(--border-strong)]",
  skeptic: "border-l-[var(--status-danger)]",
};

const SEAT_DOT: Record<DeskSeat, string> = {
  lead: "bg-[var(--accent-primary)]",
  orderflow: "bg-[var(--status-info)]",
  news: "bg-[var(--status-success)]",
  execution: "bg-[var(--status-warning)]",
  risk: "bg-[var(--text-secondary)]",
  skeptic: "bg-[var(--status-danger)]",
};

const SYSTEM_ICON = {
  critique: ShieldAlert,
  consensus: CheckCircle2,
  no_consensus: XCircle,
  system: CircleDashed,
  error: XCircle,
} as const;

function accentFor(table: Record<DeskSeat, string>, seat: string | undefined, fallback: string): string {
  return seat ? table[seat as DeskSeat] ?? fallback : fallback;
}

function buildSeatMaps(roster: ReadonlyArray<DeskRosterEntry>) {
  const byAgent = new Map<string, DeskRosterEntry>();
  const byLabel = new Map<string, DeskRosterEntry>();
  for (const entry of roster) {
    if (!byAgent.has(entry.agent_id)) byAgent.set(entry.agent_id, entry);
    // Fallback for frames that carry only the role label.
    if (entry.label && !byLabel.has(entry.label)) byLabel.set(entry.label, entry);
  }
  return { byAgent, byLabel };
}

function seatFor(turn: BoardroomTurn, maps: ReturnType<typeof buildSeatMaps>): DeskRosterEntry | null {
  const byId = turn.agentId ? maps.byAgent.get(turn.agentId) : undefined;
  if (byId) return byId;
  const byLabel = turn.role ? maps.byLabel.get(turn.role) : undefined;
  return byLabel ?? null;
}

function formatTime(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

type Row =
  | { kind: "round"; key: string; round: number }
  | { kind: "turn"; key: string; turn: BoardroomTurn; seat: DeskRosterEntry | null };

function RoundHeading({ round, t }: { round: number; t: DeskTranslate }) {
  const hint =
    round <= 1
      ? t("ui.boardroom.desk_round_parallel_hint", "Alle Sitze antworten parallel auf die Eingangsfrage.")
      : t("ui.boardroom.desk_round_sequential_hint", "Sequenzielle Runde.");
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 first:pt-0">
      <h4 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--text-secondary)]">
        {t("ui.boardroom.desk_round_label", "Runde {n}", { n: round })}
      </h4>
      <span aria-hidden className="h-px flex-1 min-w-8 bg-[var(--border-subtle)]" />
      <span className="text-[10px] text-[var(--text-muted)]">{hint}</span>
    </div>
  );
}

function DeskTurn({ turn, seat, lang, t }: { turn: BoardroomTurn; seat: DeskRosterEntry | null; lang: string; t: DeskTranslate }) {
  const isAgent = turn.kind === "agent";
  const isVerdict = turn.kind === "consensus" || turn.kind === "no_consensus";
  const hasVeto = seat?.hasVeto === true;
  const time = turn.receivedAt ? formatTime(turn.receivedAt, lang) : "";
  const Icon = SYSTEM_ICON[turn.kind];
  const round = typeof turn.round === "number" && turn.round > 0 ? turn.round : null;

  if (!isAgent) {
    return (
      <article className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2.5">
        <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {turn.verdict ? (
              <Badge tone={turn.kind === "consensus" ? "success" : "danger"}>{turn.verdict}</Badge>
            ) : (
              turn.agentName && <span className="text-[11px] font-semibold text-[var(--text-primary)]">{turn.agentName}</span>
            )}
            {round !== null && <Badge tone="neutral">R{round}</Badge>}
          </div>
          <MarkdownBody text={turn.content} />
        </div>
      </article>
    );
  }

  return (
    <article
      className={cn(
        "rounded-[var(--radius-md)] border border-l-2 border-[var(--border-subtle)] bg-[var(--surface-card)] p-2.5 space-y-1.5",
        accentFor(SEAT_ACCENT, seat?.seat, "border-l-[var(--border-subtle)]"),
      )}
    >
      <header className="flex flex-wrap items-center gap-1.5">
        {seat && (
          <span
            aria-hidden
            className={cn("inline-block w-1.5 h-1.5 rounded-full shrink-0", accentFor(SEAT_DOT, seat.seat, "bg-[var(--text-muted)]"))}
          />
        )}
        {seat?.label ? (
          <Badge tone={hasVeto ? "danger" : "neutral"}>{seat.label}</Badge>
        ) : (
          turn.role && <Badge tone="neutral">{turn.role}</Badge>
        )}
        {hasVeto && (
          <Badge tone="danger">
            <Gavel className="w-3 h-3" />
            {t("ui.boardroom.desk_veto_right", "Vetorecht")}
          </Badge>
        )}
        {turn.agentName && (
          <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">{turn.agentName}</span>
        )}
        {round !== null && <Badge tone="neutral">R{round}</Badge>}
        {turn.model && <Badge tone="neutral">{turn.model}</Badge>}
        {time && (
          <time dateTime={turn.receivedAt} className="ml-auto font-mono text-[10px] text-[var(--text-muted)]">
            {time}
          </time>
        )}
      </header>
      <MarkdownBody text={turn.content} />
    </article>
  );
}

export function TradingDeskFeed({
  turns,
  roster,
  isRunning,
  lang,
  t,
}: {
  turns: ReadonlyArray<BoardroomTurn>;
  roster: ReadonlyArray<DeskRosterEntry>;
  isRunning: boolean;
  lang: string;
  t: DeskTranslate;
}) {
  const endRef = useMemo(() => ({ current: null as HTMLDivElement | null }), []);
  const count = turns.length;

  const maps = useMemo(() => buildSeatMaps(roster), [roster]);

  const rows = useMemo(() => {
    const out: Row[] = [];
    let lastRound: number | null = null;
    for (const turn of turns) {
      const round = typeof turn.round === "number" && turn.round > 0 ? turn.round : null;
      if (round !== null && round !== lastRound) {
        out.push({ kind: "round", key: `round-${round}-${out.length}`, round });
        lastRound = round;
      }
      out.push({ kind: "turn", key: turn.id, turn, seat: seatFor(turn, maps) });
    }
    return out;
  }, [turns, maps]);

  useEffect(() => {
    // Follow the tail only while the run is live; keep the reader's position after.
    if (isRunning) endRef.current?.scrollIntoView({ block: "end" });
  }, [count, isRunning, endRef]);

  if (count === 0) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
        <CircleDashed className="w-6 h-6 text-[var(--text-muted)]" />
        <p className="text-[12px] font-semibold text-[var(--text-primary)]">
          {t("ui.boardroom.desk_feed_empty_title", "Noch keine Trading-Desk-Session")}
        </p>
        <p className="max-w-sm text-[11px] leading-relaxed text-[var(--text-muted)]">
          {t("ui.boardroom.desk_feed_empty_hint", "Ticker, Zeitrahmen und Frage links eingeben und die Session starten.")}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
      {rows.map((row) =>
        row.kind === "round" ? (
          <RoundHeading key={row.key} round={row.round} t={t} />
        ) : (
          <DeskTurn key={row.key} turn={row.turn} seat={row.seat} lang={lang} t={t} />
        ),
      )}
      {isRunning && (
        <div className="flex items-center gap-1.5 px-1 text-[10.5px] font-mono text-[var(--text-muted)]">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse" />
          {t("view.boardroom.waiting", "Warte auf den nächsten Beitrag…")}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
