import { useMemo, useState } from "react";
import { Star } from "lucide-react";
import type { YouTubeVideo } from "@/lib/api/youtube";
import { cn } from "@/lib/cn";

const STORE = "archon_youtube_stichwoerter";
const COUNT = 20;
const STOP = new Set<string>(
  ("aber alle allem allen aller alles also andere auch auf aus bei beim bin bis dann darum dass dein deine dem den der des dich die dies diese diesen dieser " +
    "dieses doch dort durch ein eine einem einen einer eines euch euer ganz gegen haben habe hat hatte hier ich ihr ihre immer ist jetzt kann kein keine mehr " +
    "mein meine mich mir mit muss nach neue neuen neuer neues nicht nichts noch nur oder ohne schon sehr sein seine sich sie sind und uns unser unsere vom von vor " +
    "warum was weil wenn wer werden wie wieder wir wird wurde über unter zum zur zwischen heute video videos shorts short official offizielles musikvideo offizieller " +
    "trailer german deutsch folge with your this that from what when have the and for you").split(" "),
);

function readFavorites(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(STORE) ?? "[]");
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
  } catch {
    return [];
  }
}

const wordsOf = (video: YouTubeVideo): string[] => video.title.toLowerCase().match(/\p{L}{4,}/gu) ?? [];

export const hasWord = (video: YouTubeVideo, word: string) => wordsOf(video).includes(word);

/** Häufige Wörter in den Titeln. Ein Klick filtert, der Stern merkt sich ein Wort dauerhaft. */
export function YouTubeKeywords({
  videos,
  active,
  onChange,
}: {
  videos: YouTubeVideo[];
  active: string;
  onChange: (word: string) => void;
}) {
  const [favorites, setFavorites] = useState(readFavorites);
  const words = useMemo(() => {
    const counts = new Map<string, number>();
    for (const video of videos) {
      for (const word of new Set(wordsOf(video))) {
        if (!STOP.has(word)) counts.set(word, (counts.get(word) ?? 0) + 1);
      }
    }
    const frequent = [...counts]
      .filter(([word, count]) => count > 1 && !favorites.includes(word))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "de"))
      .slice(0, COUNT);
    return [...favorites.map((word): [string, number] => [word, counts.get(word) ?? 0]), ...frequent];
  }, [videos, favorites]);

  const toggle = (word: string) => {
    const next = favorites.includes(word) ? favorites.filter((w) => w !== word) : [...favorites, word];
    setFavorites(next);
    try {
      window.localStorage.setItem(STORE, JSON.stringify(next));
    } catch {
      // Ohne Browser-Speicher gilt der Stern nur bis zum Neuladen.
    }
  };

  if (words.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-[var(--text-muted)]">Häufige Stichwörter</span>
      {words.map(([word, count]) => {
        const starred = favorites.includes(word);
        return (
          <span
            key={word}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs",
              active === word
                ? "border-[var(--border-strong)] bg-[var(--surface-subtle)] font-bold text-[var(--text-primary)]"
                : "border-[var(--border-subtle)] text-[var(--text-secondary)]",
            )}
          >
            <button type="button" className="cursor-pointer hover:underline" aria-pressed={active === word} onClick={() => onChange(active === word ? "" : word)}>
              {word} {count}
            </button>
            <button
              type="button"
              className="cursor-pointer text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              aria-pressed={starred}
              aria-label={starred ? `${word} nicht mehr merken` : `${word} merken`}
              onClick={() => toggle(word)}
            >
              <Star className={cn("h-3 w-3", starred && "fill-current text-[var(--ds-warning)]")} />
            </button>
          </span>
        );
      })}
    </div>
  );
}
