/* Live feed: the debate as it streams in.
 *
 * Turns are appended in arrival order. Each agent contribution is rendered
 * with the shared element-only markdown renderer, so no HTML ever reaches the
 * DOM. Consensus / no-consensus frames are visually distinct from a normal
 * contribution because they change the outcome, not the argument.
 *
 * The shell (empty state, running footer, tail-follow) is shared with the
 * Trading Desk: a caller may pass `renderTurn` to supply its own card and
 * `renderBeforeTurn` to inject a separator. Without those props the rendering
 * is exactly the standard debate feed.
 */

import { Fragment, useEffect, useMemo, useRef, type ReactNode } from "react";
import { CheckCircle2, CircleDashed, Gavel, MessageSquare, ShieldAlert, XCircle } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BoardroomTurn } from "./contracts";
import { MarkdownBody } from "./BoardroomKit";

/** Turn kind → icon. Shared so a custom `renderTurn` keeps the same glyphs. */
export const TURN_ICON = {
  agent: MessageSquare,
  critique: ShieldAlert,
  consensus: CheckCircle2,
  no_consensus: XCircle,
  system: CircleDashed,
  error: XCircle,
} as const;

export function turnTone(turn: BoardroomTurn): "accent" | "warning" | "success" | "danger" | "neutral" {
  switch (turn.kind) {
    case "consensus":
      return "success";
    case "no_consensus":
      return "danger";
    case "critique":
      return "warning";
    case "error":
      return "danger";
    case "agent":
      return "accent";
    default:
      return "neutral";
  }
}

function TurnCard({ turn }: { turn: BoardroomTurn }) {
  const Icon = TURN_ICON[turn.kind];
  const tone = turnTone(turn);
  const isVerdict = turn.kind === "consensus" || turn.kind === "no_consensus";

  return (
    <article
      className={cn(
        "rounded-[var(--radius-md)] border p-2.5 space-y-1.5",
        isVerdict
          ? turn.kind === "consensus"
            ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)]"
            : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)]",
      )}
    >
      <header className="flex flex-wrap items-center gap-1.5">
        <Icon className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" />
        <span className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
          {turn.agentName || turn.verdict || "Boardroom"}
        </span>
        {turn.role && <span className="text-[10px] text-[var(--text-muted)] truncate">{turn.role}</span>}
        {typeof turn.round === "number" && turn.round > 0 && (
          <Badge tone="neutral">R{turn.round}</Badge>
        )}
        {turn.tier && <Badge tone="info">{turn.tier}</Badge>}
        {turn.model && <Badge tone="neutral">{turn.model}</Badge>}
        {isVerdict && <Badge tone={tone}>{turn.verdict}</Badge>}
        {turn.kind === "critique" && <Badge tone="warning">Adversarial Review</Badge>}
      </header>

      {isVerdict && typeof turn.totalVotes === "number" && (
        <div className="flex items-center gap-1.5 text-[10px] font-mono text-[var(--text-secondary)]">
          <Gavel className="w-3 h-3" />
          <span>
            {turn.yesVotes ?? 0}/{(turn.totalVotes ?? 0)} Stimmen
            {typeof turn.requiredVotes === "number" ? ` · ${turn.requiredVotes} erforderlich` : ""}
          </span>
          {turn.vetoBy && <span className="text-[var(--status-danger)]">· Veto: {turn.vetoBy}</span>}
        </div>
      )}

      <MarkdownBody text={turn.content} />
    </article>
  );
}

export interface LiveFeedProps {
  turns: ReadonlyArray<BoardroomTurn>;
  isRunning: boolean;
  placeholder: string;
  emptyTitle: string;
  emptyHint: string;
  /** Optional card per turn. Defaults to the built-in `TurnCard`. */
  renderTurn?: (turn: BoardroomTurn) => ReactNode;
  /** Optional node rendered before a turn — e.g. a round separator. */
  renderBeforeTurn?: (turn: BoardroomTurn, index: number) => ReactNode;
}

export function LiveFeed({
  turns,
  isRunning,
  placeholder,
  emptyTitle,
  emptyHint,
  renderTurn,
  renderBeforeTurn,
}: LiveFeedProps) {
  const endRef = useRef<HTMLDivElement | null>(null);
  const count = turns.length;

  useEffect(() => {
    // Only follow the tail while a debate is actually running; once it is
    // done the reader should keep their scroll position.
    if (isRunning) endRef.current?.scrollIntoView({ block: "end" });
  }, [count, isRunning]);

  const isEmpty = useMemo(() => count === 0, [count]);

  if (isEmpty) {
    return (
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1.5 px-4 py-8 text-center">
        <CircleDashed className="w-6 h-6 text-[var(--text-muted)]" />
        <p className="text-[12px] font-semibold text-[var(--text-primary)]">{emptyTitle}</p>
        <p className="max-w-sm text-[11px] leading-relaxed text-[var(--text-muted)]">{emptyHint}</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
      {turns.map((turn, index) => (
        <Fragment key={turn.id}>
          {renderBeforeTurn?.(turn, index)}
          {renderTurn ? renderTurn(turn) : <TurnCard turn={turn} />}
        </Fragment>
      ))}
      {isRunning && (
        <div className="flex items-center gap-1.5 px-1 text-[10.5px] font-mono text-[var(--text-muted)]">
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-[var(--status-info)] animate-pulse" />
          {placeholder}
        </div>
      )}
      <div ref={endRef} />
    </div>
  );
}
