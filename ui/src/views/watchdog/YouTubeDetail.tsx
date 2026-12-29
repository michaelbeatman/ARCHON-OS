import { useState } from "react";
import { ArrowRight, Bell, Clapperboard, Copy, Lightbulb, RefreshCw, Star } from "lucide-react";
import { Button, Skeleton } from "@/components/ui";
import { Chip, Fold, Hint, Pane, TextLink } from "@/components/ui/Flat";
import { ApiError } from "@/lib/api";
import { addTopicIdea, addYouTubeChannel, createYouTubeIdeas, startShortVideo, type YouTubeIdeas, type YouTubeVideo } from "@/lib/api/youtube";
import { copyText } from "@/views/watchdog/shared";
import { keywordsFor, reachText } from "@/views/watchdog/youtubeWords";

const STORE = "archon_youtube_stichwoerter";
const compact = new Intl.NumberFormat("de-DE", { notation: "compact", maximumFractionDigits: 1 });
const plain = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 1 });

function duration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = String(seconds % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

function age(iso: string): string {
  const hours = Math.floor((Date.now() - Date.parse(iso)) / 3_600_000);
  if (Number.isNaN(hours)) return "";
  if (hours < 1) return "gerade eben";
  if (hours < 24) return `vor ${hours} Std.`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "vor 1 Tag" : `vor ${days} Tagen`;
}

function readFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

/** Gemerkte Stichwörter, je Browser gespeichert. */
export function useFavorites(): [string[], (word: string) => void] {
  const [favorites, setFavorites] = useState(readFavorites);
  const toggle = (word: string) => {
    const next = favorites.includes(word) ? favorites.filter((w) => w !== word) : [...favorites, word];
    setFavorites(next);
    try {
      window.localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Ohne Browser-Speicher gilt der Stern nur bis zum Neuladen.
    }
  };
  return [favorites, toggle];
}

export function VideoRow({ video, selected, onSelect }: { video: YouTubeVideo; selected: boolean; onSelect: () => void }) {
  const reach = reachText(video.reach);
  const origin = video.origin === "hitliste" ? "Hitliste" : video.origin === "kanal" ? "Dein Kanal" : "";
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? "true" : undefined}
      className={`flex w-full cursor-pointer items-center gap-3 rounded-[10px] border-[1.5px] p-2 text-left hover:bg-[var(--ds-bg-subtle)] ${selected ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]"}`}
    >
      <img src={video.thumbnail} alt="" loading="lazy" className="aspect-video w-32 shrink-0 rounded-[8px] bg-[var(--ds-bg-subtle)] object-cover" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold">{video.title}</span>
        <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">
          {[video.channel, video.subs > 0 ? `${video.subs.toLocaleString("de-DE")} Abonnenten` : ""].filter(Boolean).join(", ")}
        </span>
        {reach ? <span className="block truncate text-[11.5px] text-emerald-700 dark:text-emerald-300">{reach}</span> : null}
      </span>
      {origin ? <Chip>{origin}</Chip> : null}
      {video.is_new ? <Chip tone="warn">neu</Chip> : video.views_delta > 0 ? <Chip tone="ok">+{compact.format(video.views_delta)}</Chip> : null}
      <span className="shrink-0 text-right text-sm font-semibold">
        {compact.format(video.views)}
        <span className="block text-[11px] font-normal text-[var(--ds-text-muted)]">Aufrufe</span>
      </span>
    </button>
  );
}

function asText(ideas: YouTubeIdeas): string {
  const list = (lines: string[]) => lines.map((line, i) => `${i + 1}. ${line}`).join("\n");
  return [
    `Titel: ${ideas.title}`,
    `Zielgruppe: ${ideas.audience}`,
    `Blickwinkel: ${ideas.angle}`,
    `Einstiege:\n${list(ideas.hooks)}`,
    `Gliederung:\n${list(ideas.outline)}`,
    `Beitrag:\n${ideas.post}`,
    ideas.niches.length > 0 ? `Weitere Ideen:\n${list(ideas.niches)}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

interface DetailProps {
  video: YouTubeVideo;
  counts: Map<string, number>;
  favorites: string[];
  onToggleFavorite: (word: string) => void;
  word: string;
  onWord: (word: string) => void;
  watched: boolean;
  onChannelsChanged: () => Promise<void>;
}

export function VideoDetail(props: DetailProps) {
  const { video } = props;
  const [ideas, setIdeas] = useState<YouTubeIdeas | null>(null);
  const [chosen, setChosen] = useState("");
  const [busy, setBusy] = useState<"ideas" | "start" | "topic" | "channel" | "">("");
  const [note, setNote] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);

  const run = async (kind: "ideas" | "start" | "topic" | "channel", job: () => Promise<string>, fallback: string) => {
    setBusy(kind);
    setNote(null);
    try {
      const text = await job();
      if (text) setNote({ tone: "ok", text });
    } catch (e) {
      setNote({ tone: "bad", text: e instanceof ApiError || e instanceof Error ? e.message : fallback });
    } finally {
      setBusy("");
    }
  };

  const loadIdeas = (fresh: boolean) =>
    run(
      "ideas",
      async () => {
        const next = (await createYouTubeIdeas(video, fresh)).ideas;
        setIdeas(next);
        setChosen(next.title);
        return "";
      },
      "Die Ideen konnten nicht erstellt werden.",
    );
  const start = () =>
    run("start", async () => {
      await startShortVideo(video);
      return "Der Kurzvideo-Ablauf ist angelegt. Unter „Für dich“ wartet gleich der Plan auf deine Freigabe.";
    }, "Der Kurzvideo-Ablauf konnte nicht gestartet werden.");
  const asTopic = () =>
    run("topic", async () => {
      await addTopicIdea(chosen || video.title, video, ideas?.angle ?? "");
      return "Liegt jetzt bei den Themen unter „Für dich“ auf dem Wartegleis.";
    }, "Das Thema konnte nicht angelegt werden.");
  const watch = () =>
    run("channel", async () => {
      await addYouTubeChannel({ channel_id: video.channel_id ?? "", name: video.channel, category: "Eigene Kanäle" });
      await props.onChannelsChanged();
      return "Der Kanal wird jetzt beobachtet.";
    }, "Der Kanal konnte nicht gespeichert werden.");

  const options = ideas ? [ideas.title, ...ideas.niches].slice(0, 4) : [];
  const words = keywordsFor(video.title, props.counts, props.favorites);
  const facts = [video.reach !== null ? `${plain.format(video.reach)}× Kanalgröße` : "", video.views_per_hour !== null ? `${compact.format(video.views_per_hour)} Aufrufe je Stunde` : "", video.engagement !== null ? `${plain.format(video.engagement)} % Reaktionen` : ""].filter(Boolean);

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div>
          <h2 className="break-words text-lg font-semibold leading-snug">{video.title}</h2>
          <p className="mt-1 text-xs text-[var(--ds-text-muted)]">
            {[video.channel, age(video.published_at), video.duration_sec > 0 ? duration(video.duration_sec) : "", video.category].filter(Boolean).join(" · ")}
            {" · "}
            <a href={video.url} target="_blank" rel="noreferrer" className="hover:underline">ansehen ↗</a>
          </p>
          {facts.length ? <p className="text-xs text-[var(--ds-text-muted)]">{facts.join(" · ")}</p> : null}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Ideen für dein eigenes Video</h3>
          {busy === "ideas" ? <Skeleton className="h-32 w-full" /> : null}
          {!ideas && busy !== "ideas" ? (
            <Button variant="secondary" onClick={() => void loadIdeas(false)}>
              <Lightbulb className="h-4 w-4" /> Ideen erstellen
            </Button>
          ) : null}
          {options.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={chosen === option}
              onClick={() => setChosen(option)}
              className={`block w-full cursor-pointer rounded-[10px] border-[1.5px] px-3 py-2 text-left text-sm ${chosen === option ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]"}`}
            >
              {option}
            </button>
          ))}
          {ideas ? (
            <>
              <Fold label="Einstiege, Gliederung und Textbeitrag">
                <div className="space-y-2 text-sm leading-relaxed">
                  <p>{ideas.summary} {ideas.why}</p>
                  <p>{ideas.angle} Zielgruppe: {ideas.audience}</p>
                  <ol className="list-decimal pl-5">{ideas.hooks.map((hook) => <li key={hook}>{hook}</li>)}</ol>
                  <ol className="list-decimal pl-5">{ideas.outline.map((step) => <li key={step}>{step}</li>)}</ol>
                  <p className="whitespace-pre-line">{ideas.post}</p>
                  <p className="text-xs text-[var(--ds-text-muted)]">Die Ideen beruhen auf Titel und Beschreibung, das Video selbst wurde nicht angesehen.</p>
                </div>
              </Fold>
              <div className="flex gap-3">
                <TextLink onClick={() => void copyText(asText(ideas)).then((ok) => ok && setNote({ tone: "ok", text: "Kopiert." }))}>
                  <Copy className="mr-1 inline h-3 w-3" />Kopieren
                </TextLink>
                <TextLink onClick={() => void loadIdeas(true)}>
                  <RefreshCw className="mr-1 inline h-3 w-3" />Neue Ideen
                </TextLink>
              </div>
            </>
          ) : null}
        </div>
        {words.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Stichwörter</h3>
            <div className="flex flex-wrap gap-1.5">
              {words.map(([word, count]) => {
                const starred = props.favorites.includes(word);
                return (
                  <span key={word} className={`inline-flex items-center gap-1 rounded-[7px] px-2 py-0.5 text-xs ${props.word === word ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-surface)]" : "bg-[var(--ds-bg-subtle)]"}`}>
                    <button type="button" className="cursor-pointer" aria-pressed={props.word === word} onClick={() => props.onWord(props.word === word ? "" : word)}>
                      {word} {count}
                    </button>
                    <button type="button" className="cursor-pointer" aria-pressed={starred} aria-label={starred ? `${word} nicht mehr merken` : `${word} merken`} onClick={() => props.onToggleFavorite(word)}>
                      <Star className={`h-3 w-3 ${starred ? "fill-current" : ""}`} />
                    </button>
                  </span>
                );
              })}
            </div>
          </div>
        ) : null}
        {note ? <Hint tone={note.tone}>{note.text}</Hint> : null}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button variant="secondary" disabled={!video.channel_id || props.watched || busy !== ""} title={video.channel_id ? undefined : "Die Kanal-Kennung fehlt; „Trends holen“ liefert sie nach."} onClick={() => void watch()}>
          <Bell className="h-4 w-4" /> {props.watched ? "Wird beobachtet" : "Kanal beobachten"}
        </Button>
        <span className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" disabled={busy !== ""} title="Startet den Ablauf mit Recherche und Skript. Er wartet zuerst auf deine Freigabe." onClick={() => void start()}>
            <Clapperboard className="h-4 w-4" /> Kurzvideo starten
          </Button>
          <Button variant="primary" disabled={busy !== ""} onClick={() => void asTopic()}>
            <ArrowRight className="h-4 w-4" /> Als Thema
          </Button>
        </span>
      </div>
    </Pane>
  );
}
