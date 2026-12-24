/* Trading Desk live chat: the desk debate as a chronological group feed.
 *
 * The feed shell (empty state, running footer, tail-follow) is the shared
 * `LiveFeed`; this module only supplies the desk-specific parts: the
 * seat-coloured turn card and the round separators (SPEC §7). A turn is mapped
 * to its seat through the `start` frame's `desk.roster` (`agent_id` → seat) —
 * seat labels are rendered as sent and are not duplicated here.
 *
 * Round 1 is a parallel round in the engine, so no turn is ever labelled as a
 * reply to another turn: the wire carries no reply target and the rounds are
 * only separated visually.
 */

import { useMemo } from "react";
import { Gavel } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BoardroomTurn } from "./contracts";
import type { DeskRosterEntry, DeskSeat } from "./tradingDeskContracts";
import { MarkdownBody } from "./BoardroomKit";
import { LiveFeed, TURN_ICON, turnTone } from "./LiveFeed";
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

function roundOf(turn: BoardroomTurn | undefined): number | null {
  return turn && typeof turn.round === "number" && turn.round > 0 ? turn.round : null;
}

function formatTime(iso: string, lang: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function RoundHeading({ round, t }: { round: number; t: DeskTranslate }) {
  const hint =
    round <= 1
      ? t("ui.boardroom.desk_round_parallel_hint", "Alle Sitze antworten parallel auf die Eingangsfrage.")
      : t("ui.boardroom.desk_round_sequential_hint", "Sequenzielle Runde.");
  return (
    <div className="flex flex-wrap items-center gap-2 pt-1 first:pt-0">
      <h4 className="font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--text-secondary)]">
        {t("ui.boardroom.desk_round_label", "Runde {n}", { n: round })}
      </h4>
      <span aria-hidden className="h-px flex-1 min-w-8 bg-[var(--border-subtle)]" />
      <span className="text-xs text-[var(--text-muted)]">{hint}</span>
    </div>
  );
}

function DeskTurn({ turn, seat, lang, t }: { turn: BoardroomTurn; seat: DeskRosterEntry | null; lang: string; t: DeskTranslate }) {
  const isAgent = turn.kind === "agent";
  const hasVeto = seat?.has_veto === true;
  const time = turn.receivedAt ? formatTime(turn.receivedAt, lang) : "";
  const Icon = TURN_ICON[turn.kind];
  const round = roundOf(turn);
  const roundBadge = round !== null ? t("ui.boardroom.desk_round_badge", "R{n}", { n: round }) : null;

  if (!isAgent) {
    return (
      <article className="flex items-start gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2.5">
        <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0 text-[var(--text-muted)]" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {turn.verdict ? (
              <Badge tone={turnTone(turn) === "success" ? "success" : "danger"}>{turn.verdict}</Badge>
            ) : (
              turn.agentName && <span className="text-xs font-semibold text-[var(--text-primary)]">{turn.agentName}</span>
            )}
            {roundBadge !== null && <Badge tone="neutral">{roundBadge}</Badge>}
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
          <span className="text-xs font-semibold text-[var(--text-primary)] truncate">{turn.agentName}</span>
        )}
        {roundBadge !== null && <Badge tone="neutral">{roundBadge}</Badge>}
        {turn.model && <Badge tone="neutral">{turn.model}</Badge>}
        {time && (
          <time dateTime={turn.receivedAt} className="ml-auto font-mono font-sans! text-xs text-[var(--text-muted)]">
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
  const maps = useMemo(() => buildSeatMaps(roster), [roster]);

  return (
    <LiveFeed
      turns={turns}
      isRunning={isRunning}
      placeholder={t("view.boardroom.waiting", "Warte auf den nächsten Beitrag…")}
      emptyTitle={t("ui.boardroom.desk_feed_empty_title", "Noch keine Trading-Desk-Session")}
      emptyHint={t(
        "ui.boardroom.desk_feed_empty_hint",
        "Ticker, Zeitrahmen und Frage links eingeben und die Session starten.",
      )}
      renderTurn={(turn) => <DeskTurn turn={turn} seat={seatFor(turn, maps)} lang={lang} t={t} />}
      renderBeforeTurn={(turn, index) => {
        const round = roundOf(turn);
        if (round === null || round === roundOf(turns[index - 1])) return null;
        return <RoundHeading round={round} t={t} />;
      }}
    />
  );
}
