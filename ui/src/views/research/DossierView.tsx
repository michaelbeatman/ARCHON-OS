import { useState } from "react";
import { Check, Clapperboard, Copy, Download, ExternalLink, Gavel } from "lucide-react";
import { Button, ConfirmDialog, MarkdownView, Tabs } from "@/components/ui";
import { Chip, Fold, Hint, Pane } from "@/components/ui/Flat";
import { apiFetch, ApiError } from "@/lib/api";
import { goTo } from "@/lib/navigate";
import { longWhen, toMillis } from "@/lib/messageTime";
import { parseDossier, shortTitle } from "@/views/research/dossier";
import { copyToClipboard, downloadMarkdown, safeExternalUrl } from "@/views/research/format";
import { parseMarkdownBlocks } from "@/views/research/markdown";

export interface DossierViewProps {
  markdown: string;
  filename: string;
  /** „JJJJ-MM-TT HH:MM“ aus dem Archiv. */
  modified?: string;
}

export function DossierView({ markdown, filename, modified }: DossierViewProps) {
  const [view, setView] = useState("read");
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const dossier = parseDossier(markdown);
  const title = shortTitle(dossier.title || filename);
  const date = dossier.meta.find(([key]) => key === "Datum & Uhrzeit")?.[1] ?? modified ?? "";

  const toBoardroom = () => {
    try {
      window.sessionStorage.setItem("archon:boardroom-prefill-task", `Research-Dossier (${title}):\n\n${markdown.slice(0, 4000)}`);
    } catch {
      // Ohne Browser-Speicher öffnet sich das Boardroom leer.
    }
    goTo("/app/ai-boardroom");
  };
  const toVideo = async () => {
    setConfirm(false);
    setError("");
    try {
      const idea = await apiFetch<{ id: string }>("/api/needs-me/topics", { method: "POST", body: { topic: title, trend: title, focus: "Das Wichtigste aus dem Dossier", material: dossier.body.slice(0, 8000) } });
      await apiFetch(`/api/needs-me/topics/${encodeURIComponent(idea.id)}`, { method: "POST", body: { action: "start" }, timeoutMs: 60_000 });
      goTo("/app/operations?tab=foryou");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Der Video-Ablauf ließ sich nicht starten.");
    }
  };

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 select-text space-y-4 overflow-y-auto p-4">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-xl font-semibold">{title}</h2>
            <p className="text-xs text-[var(--ds-text-muted)]">{[date ? longWhen(toMillis(date)) : "", dossier.agent].filter(Boolean).join(" · ")}</p>
          </div>
          <Tabs variant="segmented" items={[{ id: "read", label: "Lesen" }, { id: "raw", label: "Rohtext" }]} value={view} onChange={setView} aria-label="Ansicht" />
        </div>
        <div className="flex flex-wrap gap-2">
          {dossier.reliability ? <Chip tone={Number(dossier.reliability) >= 7 ? "ok" : "warn"}>Verlässlich {dossier.reliability} von 10</Chip> : null}
          <Chip>{dossier.sourceCount} Quellen</Chip>
          {dossier.domainCount ? <Chip>{dossier.domainCount} Webseiten</Chip> : null}
        </div>
        {error ? <Hint tone="bad">{error}</Hint> : null}
        {view === "raw" ? (
          <pre className="whitespace-pre-wrap break-words text-xs leading-relaxed">{markdown}</pre>
        ) : (
          <>
            {dossier.meta.length ? (
              <Fold label="Auftrag und technische Angaben">
                <dl className="space-y-1 text-sm">
                  <div>
                    <dt className="inline font-semibold">Auftrag: </dt>
                    <dd className="inline">{dossier.title.replace(/^Research Dossier:\s*/i, "")}</dd>
                  </div>
                  {dossier.meta.map(([key, value]) => (
                    <div key={key}>
                      <dt className="inline font-semibold">{key}: </dt>
                      <dd className="inline">{value}</dd>
                    </div>
                  ))}
                </dl>
              </Fold>
            ) : null}
            <MarkdownView blocks={parseMarkdownBlocks(dossier.body)} />
            {dossier.sources.length ? (
              <div>
                <h3 className="mb-1 text-sm font-semibold">Quellen</h3>
                {dossier.sources.map((source) => (
                  <a key={source.nr} href={safeExternalUrl(source.url) ?? undefined} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 border-b border-[var(--ds-border)] py-2 text-sm last:border-b-0 hover:bg-[var(--ds-bg-subtle)]">
                    <Chip>{source.nr}</Chip>
                    <span className="min-w-0 flex-1 truncate">{source.title}</span>
                    <span className="text-xs text-[var(--ds-text-muted)]">{source.rating}</span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ))}
              </div>
            ) : null}
          </>
        )}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        <Button
          variant="secondary"
          onClick={() => void copyToClipboard(markdown).then((ok) => (ok ? setCopied(true) : setError("Kopieren hat nicht geklappt.")))}
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Kopiert" : "Kopieren"}
        </Button>
        <Button variant="secondary" onClick={() => downloadMarkdown(filename || "dossier.md", markdown)}>
          <Download className="h-4 w-4" /> Herunterladen
        </Button>
        {filename ? (
          <Button variant="secondary" title="Öffnet die Notiz, wenn sie im Vault gespeichert wurde." onClick={() => window.open(`obsidian://open?file=${encodeURIComponent(`memories/research/${filename}`)}`)}>
            <ExternalLink className="h-4 w-4" /> In Obsidian
          </Button>
        ) : null}
        <span className="ml-auto flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setConfirm(true)}>
            <Clapperboard className="h-4 w-4" /> Video daraus
          </Button>
          <Button variant="primary" onClick={toBoardroom} data-testid="research-send-to-boardroom">
            <Gavel className="h-4 w-4" /> Ins Boardroom
          </Button>
        </span>
      </div>
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title="Video aus diesem Dossier machen?"
        description="Der Kurzvideo-Ablauf startet mit dem Dossier als Material. Er nutzt Sprachmodelle und wartet vor dem Schneiden auf deine Freigabe."
        confirmLabel="Ablauf starten"
        onConfirm={toVideo}
      />
    </Pane>
  );
}
