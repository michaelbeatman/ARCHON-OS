import { useState } from "react";
import { BookOpen, Clapperboard, Clock, ExternalLink, Globe, Lightbulb, Loader2 } from "lucide-react";
import { Button, Chip, EmptyState, Fold, Hint, ListRow, Pane } from "@/components/ui";
import { decideTopic, type TopicOverview, type TopicSuggestion } from "@/lib/api/forYou";
import { errorText } from "./errorText";

type Action = "start" | "park" | "discard";

function shortReason(item: TopicSuggestion): string {
  if (item.notes.length) return `Passt zu ${item.notes.length} ${item.notes.length === 1 ? "Notiz" : "Notizen"} in deiner Wissensdatenbank`;
  return item.evidence[0] || item.trend || item.why;
}

function TopicPane({ item, parked, busy, error, onAction }: { item: TopicSuggestion; parked: boolean; busy: Action | null; error: string; onAction: (action: Action) => void }) {
  const hasNotes = item.notes.length > 0;
  const locked = busy !== null;
  return (
    <Pane className="flex h-full min-h-[380px] flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-[13.5px] leading-relaxed">
        <h2 className="text-lg font-semibold break-words">{item.topic}</h2>
        {item.why ? <p className="break-words">{item.why}</p> : null}
        {item.evidence.length || item.links.length ? (
          <div className="space-y-1.5">
            <h3 className="font-semibold">Warum jetzt?</h3>
            {item.evidence.map((line) => (
              <p key={line} className="text-[var(--ds-text-muted)]">
                {line}
              </p>
            ))}
            {item.links.map((link) => (
              <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="flex items-start gap-1.5 underline-offset-2 hover:underline">
                <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)]" />
                <span className="min-w-0 break-words">{link.title}</span>
              </a>
            ))}
          </div>
        ) : null}
        <Hint icon={<BookOpen />}>
          {hasNotes ? (
            <>
              <strong>{parked ? "Neues Material" : "Material"} in deiner Wissensdatenbank:</strong> {item.notes.map((n) => n.name).join(", ")}
            </>
          ) : parked ? (
            "Noch kein Material in deiner Wissensdatenbank. Archon schaut jeden Morgen wieder nach."
          ) : (
            <>
              <strong>Kein Material in deiner Wissensdatenbank.</strong> Archon kann im Web suchen oder auf deine Notizen warten.
            </>
          )}
        </Hint>
        {error ? <Hint tone="bad">{error}</Hint> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="primary" disabled={locked} onClick={() => onAction("start")}>
          {busy === "start" ? <Loader2 className="h-4 w-4 animate-spin" /> : hasNotes ? <Clapperboard className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
          {hasNotes ? "Daraus Video machen" : "Mit Websuche starten"}
        </Button>
        {parked ? null : (
          <Button disabled={locked} onClick={() => onAction("park")} title="Aufs Wartegleis, bis du etwas dazu ablegst">
            <Clock className="h-4 w-4" />
            Wartegleis
          </Button>
        )}
        <span className="ml-auto">
          <Button variant="ghost" disabled={locked} onClick={() => onAction("discard")}>
            Verwerfen
          </Button>
        </span>
      </div>
    </Pane>
  );
}

/** Themenvorschläge des Tages und das Wartegleis. Erst die Auswahl startet einen Ablauf. */
export function TopicList({
  topics,
  searching,
  error,
  onStarted,
  onChanged,
}: {
  topics: TopicOverview;
  searching: boolean;
  error: string;
  onStarted: (topic: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [failed, setFailed] = useState("");
  const ready = topics.parked.filter((item) => item.notes.length > 0);
  const waiting = topics.parked.filter((item) => item.notes.length === 0);
  const current = [...ready, ...topics.open, ...waiting].find((t) => t.id === selected) ?? ready[0] ?? topics.open[0] ?? waiting[0];

  const act = async (item: TopicSuggestion, action: Action) => {
    setFailed("");
    setBusy(action);
    try {
      await decideTopic(item.id, action);
      if (action === "start") onStarted(item.topic);
    } catch (e) {
      setFailed(errorText(e));
    } finally {
      await onChanged();
      setBusy(null);
    }
  };

  const row = (item: TopicSuggestion, parkedReady = false) => (
    <ListRow
      key={item.id}
      title={item.topic}
      sub={shortReason(item)}
      trail={<Chip>{parkedReady ? "Neues Material" : `Chance ${item.chance}`}</Chip>}
      selected={item.id === current?.id}
      onClick={() => {
        setSelected(item.id);
        setFailed("");
      }}
    />
  );

  return (
    <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-[3fr_2fr] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden" data-testid="topic-list">
      <div className="flex min-h-0 flex-col gap-2 lg:overflow-y-auto lg:pr-1">
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {topics.status === "failed" && topics.message ? <Hint tone="bad">{topics.message}</Hint> : null}
        {!searching ? topics.warnings.map((text) => <Hint key={text} tone="warn">{text}</Hint>) : null}
        {!topics.is_today && topics.open.length ? (
          <p className="text-xs text-[var(--ds-text-muted)]">Themen vom {topics.day.split("-").reverse().join(".")}</p>
        ) : null}
        {ready.map((item) => row(item, true))}
        {topics.open.map((item) => row(item))}
        {!topics.open.length && !searching ? (
          <p className="py-2 text-sm text-[var(--ds-text-muted)]">
            {topics.is_today && topics.status === "done" ? "Du hast alle Vorschläge von heute entschieden." : "Jeden Morgen um 8 Uhr erscheinen hier fünf Vorschläge."}
          </p>
        ) : null}
        {waiting.length ? (
          <Fold label={<strong className="font-semibold">Wartegleis</strong>} hint={`${waiting.length} ${waiting.length === 1 ? "Thema wartet" : "Themen warten"} auf Material`}>
            <div className="space-y-2">{waiting.map((item) => row(item))}</div>
          </Fold>
        ) : null}
      </div>
      <div className="min-h-0 min-w-0">
        {current ? (
          <TopicPane item={current} parked={topics.parked.some((t) => t.id === current.id)} busy={busy} error={failed} onAction={(action) => void act(current, action)} />
        ) : (
          <Pane className="flex h-full min-h-[280px] items-center justify-center">
            <EmptyState icon={<Lightbulb className="h-6 w-6" />} title="Kein Thema offen" description="Hole neue Vorschläge oder warte bis morgen früh." />
          </Pane>
        )}
      </div>
    </div>
  );
}
