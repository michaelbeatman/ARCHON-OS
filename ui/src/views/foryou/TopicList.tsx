import { useState } from "react";
import { BookOpen, Clapperboard, Clock, ExternalLink, Globe, Loader2, RefreshCw, Trash2, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui";
import { decideTopic, refreshTopics, type TopicOverview, type TopicSuggestion } from "@/lib/api/forYou";
import { cn } from "@/lib/cn";
import { errorText } from "./errorText";

type Action = "start" | "park" | "discard";

const CHANCE: Record<TopicSuggestion["chance"], { label: string; tone: string }> = {
  hoch: { label: "Chance hoch", tone: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]" },
  mittel: { label: "Chance mittel", tone: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)]" },
  niedrig: { label: "Chance niedrig", tone: "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]" },
};

function TopicCard({
  item,
  parked,
  busy,
  onAction,
}: {
  item: TopicSuggestion;
  parked: boolean;
  busy: Action | null;
  onAction: (action: Action) => void;
}) {
  const hasNotes = item.notes.length > 0;
  const locked = busy !== null;
  return (
    <li className="space-y-3 rounded-2xl border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3 shadow-[var(--ds-shadow-xs)] @sm:p-4">
      <div className="space-y-1.5">
        <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold", CHANCE[item.chance].tone)}>
          <TrendingUp className="h-3.5 w-3.5" />
          {CHANCE[item.chance].label}
        </span>
        <h3 className="break-words text-base font-bold text-[var(--ds-text-primary)]">{item.topic}</h3>
        {item.why && <p className="break-words text-sm leading-relaxed text-[var(--ds-text-secondary)]">{item.why}</p>}
      </div>
      {item.evidence.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-sm text-[var(--ds-text-secondary)]">
          {item.evidence.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {item.links.length > 0 && (
        <div className="space-y-1">
          {item.links.map((link) => (
            <a
              key={link.url}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-start gap-1.5 text-sm text-[var(--ds-text-primary)] underline underline-offset-2"
            >
              <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="min-w-0 break-words">{link.title}</span>
            </a>
          ))}
        </div>
      )}
      <div className="flex items-start gap-2 rounded-xl bg-[var(--ds-bg-subtle)] p-2.5 text-sm text-[var(--ds-text-primary)]">
        <BookOpen className="mt-0.5 h-4 w-4 shrink-0" />
        <p className="min-w-0 break-words">
          {hasNotes ? (
            <>
              <strong>{parked ? "Neues Material" : "Material"} in deiner Wissensdatenbank:</strong>{" "}
              {item.notes.map((note) => note.name).join(", ")}
            </>
          ) : parked ? (
            "Noch kein Material in deiner Wissensdatenbank. Archon schaut jeden Morgen wieder nach."
          ) : (
            <>
              <strong>Kein Material in deiner Wissensdatenbank.</strong> Soll Archon im Web suchen, oder kommt das Thema aufs
              Wartegleis, bis du etwas dazu ablegst?
            </>
          )}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={locked} onClick={() => onAction("start")}>
          {busy === "start" ? <Loader2 className="h-4 w-4 animate-spin" /> : hasNotes ? <Clapperboard className="h-4 w-4" /> : <Globe className="h-4 w-4" />}
          {hasNotes ? "Daraus Video machen" : "Mit Websuche starten"}
        </Button>
        {!parked && (
          <Button size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={locked} onClick={() => onAction("park")}>
            <Clock className="h-4 w-4" />
            Aufs Wartegleis
          </Button>
        )}
        <Button size="sm" className="h-auto min-h-8 py-1.5 text-left" disabled={locked} onClick={() => onAction("discard")}>
          <Trash2 className="h-4 w-4" />
          Verwerfen
        </Button>
      </div>
    </li>
  );
}

/** Themenvorschläge des Tages und das Wartegleis. Erst die Auswahl startet einen Ablauf. */
export function TopicList({
  topics,
  onNotice,
  onChanged,
}: {
  topics: TopicOverview;
  onNotice: (text: string) => void;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState<{ id: string; action: Action } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState("");
  const running = topics.status === "running" || asking;
  const ready = topics.parked.filter((item) => item.notes.length > 0);
  const waiting = topics.parked.filter((item) => item.notes.length === 0);

  const act = async (item: TopicSuggestion, action: Action) => {
    setError("");
    onNotice("");
    setBusy({ id: item.id, action });
    try {
      await decideTopic(item.id, action);
      if (action === "start") {
        onNotice(`„${item.topic}“ ist gestartet. Bestätige als Nächstes den Plan, er erscheint gleich hier in der Liste.`);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (e) {
      setError(errorText(e));
    } finally {
      await onChanged();
      setBusy(null);
    }
  };

  const refresh = async () => {
    setError("");
    setAsking(true);
    try {
      await refreshTopics();
    } catch (e) {
      setError(errorText(e));
    } finally {
      await onChanged();
      setAsking(false);
    }
  };

  const card = (item: TopicSuggestion, parked: boolean) => (
    <TopicCard
      key={item.id}
      item={item}
      parked={parked}
      busy={busy?.id === item.id ? busy.action : busy ? "park" : null}
      onAction={(action) => void act(item, action)}
    />
  );

  return (
    <section className="space-y-3" data-testid="topic-list">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[var(--ds-text-primary)]">
          {topics.is_today || topics.open.length === 0 ? "Themen für heute" : `Themen vom ${topics.day.split("-").reverse().join(".")}`}
        </h2>
        <Button size="sm" disabled={running || busy !== null} onClick={() => void refresh()}>
          {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          {running ? "Suche läuft …" : "Neue Vorschläge holen"}
        </Button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
          {error}
        </p>
      )}
      {topics.status === "failed" && topics.message && (
        <p role="alert" className="text-sm text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
          {topics.message}
        </p>
      )}
      {!running && topics.warnings.map((text) => (
        <p key={text} className="text-sm text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
          {text}
        </p>
      ))}
      {topics.open.length === 0 && !running && (
        <p className="text-sm text-[var(--ds-text-secondary)]">
          {topics.is_today && topics.status === "done"
            ? "Du hast alle Vorschläge von heute entschieden."
            : "Jeden Morgen um 8 Uhr erscheinen hier fünf Vorschläge."}
        </p>
      )}
      {ready.length > 0 && <ul className="space-y-3">{ready.map((item) => card(item, true))}</ul>}
      {topics.open.length > 0 && <ul className="space-y-3">{topics.open.map((item) => card(item, false))}</ul>}
      {waiting.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-semibold text-[var(--ds-text-primary)]">
            Wartegleis ({waiting.length})
          </summary>
          <ul className="mt-3 space-y-3">{waiting.map((item) => card(item, true))}</ul>
        </details>
      )}
    </section>
  );
}
