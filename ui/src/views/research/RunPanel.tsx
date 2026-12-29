import { CheckCircle2, CircleDashed, Link2, Loader2, Square } from "lucide-react";
import { Button } from "@/components/ui";
import { Chip, Pane } from "@/components/ui/Flat";

export interface RunProgress {
  steps: { id: string; label: string; detail: string; state: "done" | "running" | "open" }[];
  sources: { url: string; title: string; rating: string }[];
  cancelled: boolean;
}

export function RunPanel({ progress, onCancel }: { progress: RunProgress | null; onCancel: () => void }) {
  const steps = progress?.steps ?? [];
  const current = steps.findIndex((s) => s.state === "running");
  return (
    <Pane className="min-h-0 space-y-4 overflow-y-auto p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold">{progress?.cancelled ? "Wird abgebrochen" : "Recherche läuft"}</h2>
          <p className="text-xs text-[var(--ds-text-muted)]">
            {progress?.cancelled ? "Der laufende Schritt wird noch beendet, danach kommt nichts mehr." : current >= 0 ? `Schritt ${current + 1} von ${steps.length}` : "Startet …"}
          </p>
        </div>
        <Button variant="secondary" disabled={progress?.cancelled} onClick={onCancel}>
          <Square className="h-4 w-4" /> Abbrechen
        </Button>
      </div>
      <ol>
        {steps.map((step) => (
          <li key={step.id} className="flex items-center gap-3 border-b border-[var(--ds-border)] py-3 text-sm last:border-b-0">
            {step.state === "done" ? <CheckCircle2 className="h-4 w-4 text-emerald-600" /> : step.state === "running" ? <Loader2 className="h-4 w-4 animate-spin" /> : <CircleDashed className="h-4 w-4 text-[var(--ds-text-muted)]" />}
            <span className="min-w-0 flex-1">{step.label}</span>
            <span className="text-xs text-[var(--ds-text-muted)]">{step.detail}</span>
          </li>
        ))}
      </ol>
      {progress?.sources.length ? (
        <div className="space-y-1.5">
          <h3 className="text-sm font-semibold">Schon gefunden</h3>
          {progress.sources.map((source) => (
            <a key={source.url} href={source.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[10px] bg-[var(--ds-bg-subtle)] px-3 py-2 text-sm">
              <Link2 className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{source.title}</span>
              <Chip>{source.rating}</Chip>
            </a>
          ))}
        </div>
      ) : null}
    </Pane>
  );
}
