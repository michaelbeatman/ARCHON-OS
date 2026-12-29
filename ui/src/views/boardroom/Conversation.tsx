import { Avatar, Chip, Hint } from "@/components/ui/Flat";
import type { BoardroomTurn, ParticipantOption } from "./contracts";
import { MarkdownBody } from "./BoardroomKit";

export function personOf(participants: ReadonlyArray<ParticipantOption>, id?: string, name?: string): ParticipantOption | undefined {
  return participants.find((p) => p.id === id) ?? participants.find((p) => p.name === name);
}

/** Ein Beitrag im Gespräch: Bild, Name, Rolle, Text. Ergebnisse heben sich ab. */
export function TurnRow({ turn, participants }: { turn: BoardroomTurn; participants: ReadonlyArray<ParticipantOption> }) {
  if (turn.kind === "consensus" || turn.kind === "no_consensus") {
    const votes = typeof turn.totalVotes === "number" ? ` ${turn.yesVotes ?? 0} von ${turn.totalVotes} Stimmen.` : "";
    return (
      <Hint tone={turn.kind === "consensus" ? "ok" : "warn"}>
        {turn.content}
        {votes}
        {turn.vetoBy ? ` Veto von ${turn.vetoBy}.` : ""}
      </Hint>
    );
  }
  const person = personOf(participants, turn.agentId, turn.agentName);
  const name = turn.agentName || "Boardroom";
  return (
    <article className="flex items-start gap-3">
      <Avatar src={person?.avatar} name={name} size={34} />
      <div className="min-w-0 flex-1">
        <header className="flex flex-wrap items-baseline gap-2">
          <span className="text-[13px] font-semibold">{name}</span>
          <span className="text-xs text-[var(--ds-text-muted)]" title={turn.model}>
            {turn.role}
          </span>
          {turn.kind === "critique" ? <Chip tone="warn">Gegenprüfung</Chip> : null}
          {turn.kind === "error" ? <Chip tone="bad">Fehler</Chip> : null}
        </header>
        <MarkdownBody text={turn.content} className="text-[13.5px]" />
      </div>
    </article>
  );
}
