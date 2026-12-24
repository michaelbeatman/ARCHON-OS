import { Clapperboard, Flame, Lightbulb, Loader2 } from "lucide-react";
import { Badge, Button, Card } from "@/components/ui";
import type { YouTubeVideo } from "@/lib/api/youtube";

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

/** Ein Trend-Video mit seinen Kennzahlen. */
export function YouTubeVideoCard({
  video,
  starting,
  onIdeas,
  onStart,
}: {
  video: YouTubeVideo;
  starting: boolean;
  onIdeas: () => void;
  onStart: () => void;
}) {
  const grown = !video.is_new && video.views_delta > 0;
  const facts = [
    `${compact.format(video.views)} Aufrufe`,
    video.subs > 0 && `${compact.format(video.subs)} Abonnenten`,
    age(video.published_at),
  ].filter(Boolean);
  const metrics: Array<[string, string]> = [];
  if (video.reach !== null) metrics.push([`${plain.format(video.reach)}× Kanalgröße`, "Aufrufe geteilt durch Abonnenten"]);
  if (video.views_per_hour !== null) metrics.push([`${compact.format(video.views_per_hour)} pro Std.`, "Aufrufe pro Stunde seit der Veröffentlichung"]);
  if (video.engagement !== null) metrics.push([`${plain.format(video.engagement)} % Reaktionen`, "Likes und Kommentare im Verhältnis zu den Aufrufen"]);
  return (
    <Card className="flex flex-col overflow-hidden">
      <a href={video.url} target="_blank" rel="noreferrer" className="relative block shrink-0" aria-label={`${video.title} auf YouTube öffnen`}>
        <img src={video.thumbnail} alt="" className="aspect-video w-full object-cover" loading="lazy" />
        {video.duration_sec > 0 && (
          <span className="absolute bottom-1.5 right-1.5 rounded bg-black/80 px-1.5 py-0.5 text-xs font-semibold text-white">
            {duration(video.duration_sec)}
          </span>
        )}
      </a>
      <div className="flex flex-1 flex-col gap-1.5 p-3 text-xs">
        <div className="flex flex-wrap items-center gap-1">
          <Badge tone="neutral">{video.category}</Badge>
          {video.origin === "hitliste" && <Badge tone="info">Offizielle Hitliste</Badge>}
          {video.origin === "kanal" && <Badge tone="info">Dein Kanal</Badge>}
          {video.is_new && <Badge tone="warning">Neu</Badge>}
          {grown && (
            <Badge tone="success">
              <Flame className="h-3 w-3" />+{compact.format(video.views_delta)}
            </Badge>
          )}
        </div>
        <a
          href={video.url}
          target="_blank"
          rel="noreferrer"
          className="line-clamp-2 break-words text-sm font-semibold leading-snug text-[var(--text-primary)] hover:underline"
        >
          {video.title}
        </a>
        <p className="truncate text-[var(--text-secondary)]">{video.channel}</p>
        <p className="text-[var(--text-muted)]">{facts.join(" · ")}</p>
        {metrics.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {metrics.map(([text, hint]) => (
              <span key={hint} title={hint} className="rounded border border-[var(--border-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)]">
                {text}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)] px-3 py-2">
        <Button variant="primary" size="xs" onClick={onIdeas}>
          <Lightbulb className="h-3.5 w-3.5" />
          Ideen
        </Button>
        <Button size="xs" onClick={onStart} disabled={starting} title="Startet den Ablauf mit Recherche und Skript. Er wartet zuerst auf deine Freigabe.">
          {starting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Clapperboard className="h-3.5 w-3.5" />}
          Kurzvideo starten
        </Button>
      </div>
    </Card>
  );
}
