import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Clapperboard, Copy, Loader2, RefreshCw } from "lucide-react";
import { Banner, Button, Drawer, Skeleton } from "@/components/ui";
import { createYouTubeIdeas, type YouTubeIdeas, type YouTubeVideo } from "@/lib/api/youtube";
import { copyText } from "@/views/watchdog/shared";

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-1">
      <h4 className="text-sm font-bold text-[var(--text-primary)]">{title}</h4>
      <div className="space-y-1 break-words text-sm leading-relaxed text-[var(--text-secondary)]">{children}</div>
    </section>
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

/** Ideen zu einem Video. Der Kurzvideo-Ablauf startet nur über den eigenen Knopf. */
export function YouTubeIdeasDrawer({
  video,
  starting,
  onStart,
  onClose,
}: {
  video: YouTubeVideo;
  starting: boolean;
  onStart: () => void;
  onClose: () => void;
}) {
  const [ideas, setIdeas] = useState<YouTubeIdeas | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const requested = useRef(false);

  const load = useCallback(
    async (fresh: boolean) => {
      setLoading(true);
      setError("");
      setCopied(false);
      try {
        setIdeas((await createYouTubeIdeas(video, fresh)).ideas);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Die Ideen konnten nicht erstellt werden.");
      } finally {
        setLoading(false);
      }
    },
    [video],
  );

  useEffect(() => {
    // Im Entwicklungsmodus läuft der Effekt doppelt; der Modellaufruf darf das nicht.
    if (requested.current) return;
    requested.current = true;
    void load(false);
  }, [load]);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Ideen zum Trend"
      subtitle={video.title}
      widthClassName="w-[520px]"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="primary" onClick={onStart} disabled={starting || loading}>
            {starting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Clapperboard className="h-4 w-4" />}
            Kurzvideo starten
          </Button>
          <Button
            disabled={!ideas || loading}
            onClick={async () => {
              if (ideas) setCopied(await copyText(asText(ideas)));
            }}
          >
            <Copy className="h-4 w-4" />
            {copied ? "Kopiert" : "Kopieren"}
          </Button>
          <Button variant="ghost" disabled={loading} onClick={() => void load(true)}>
            <RefreshCw className="h-4 w-4" />
            Neue Ideen
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Banner tone="danger" description={error} />}
        {loading ? (
          <div className="space-y-3" role="status" aria-label="Ideen werden erstellt">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          ideas && (
            <>
              <Block title="Worum es geht">
                <p>{ideas.summary}</p>
                <p>{ideas.why}</p>
              </Block>
              <Block title="Eigenes Video">
                <p className="font-semibold text-[var(--text-primary)]">{ideas.title}</p>
                <p>{ideas.angle}</p>
                <p>Zielgruppe: {ideas.audience}</p>
              </Block>
              <Block title="Einstiege">
                <ol className="list-decimal space-y-1 pl-5">
                  {ideas.hooks.map((hook) => (
                    <li key={hook}>{hook}</li>
                  ))}
                </ol>
              </Block>
              <Block title="Gliederung">
                <ol className="list-decimal space-y-1 pl-5">
                  {ideas.outline.map((step) => (
                    <li key={step}>{step}</li>
                  ))}
                </ol>
              </Block>
              <Block title="Textbeitrag">
                <p className="whitespace-pre-line">{ideas.post}</p>
              </Block>
              {ideas.niches.length > 0 && (
                <Block title="Weitere Ideen für kleine Kanäle">
                  <ul className="list-disc space-y-1 pl-5">
                    {ideas.niches.map((niche) => (
                      <li key={niche}>{niche}</li>
                    ))}
                  </ul>
                </Block>
              )}
              <p className="text-xs text-[var(--text-muted)]">
                Die Ideen beruhen auf Titel und Beschreibung, das Video selbst wurde nicht angesehen.
              </p>
            </>
          )
        )}
      </div>
    </Drawer>
  );
}
