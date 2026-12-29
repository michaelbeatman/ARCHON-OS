import { useState } from "react";
import { AlertTriangle, ChevronDown, Download, Scissors } from "lucide-react";
import { Button } from "@/components/ui";
import { clipUrl, recutVideo, type ForYouGate } from "@/lib/api/forYou";
import { errorText } from "./errorText";
import { MaterialWorkspace } from "./MaterialWorkspace";

/** Endabnahme: fertiges Video ansehen, Stimme oder Clips ändern und neu schneiden. */
export function FinalVideo({
  gate,
  onChanged,
  onMessage,
  onBusy,
}: {
  gate: ForYouGate;
  onChanged: () => Promise<void>;
  onMessage: (text: string) => void;
  /** Sperrt die Abnahme, solange neu geschnitten wird. */
  onBusy: (text: string) => void;
}) {
  const [cutting, setCutting] = useState(false);
  // Der Text des Workflow-Schritts gilt nur, solange er zum vorhandenen Video passt.
  const [note, setNote] = useState(() => {
    const cut = gate.gate_context.upstream?.kv_cut;
    return cut && Boolean(cut.video_ready) === Boolean(gate.video) ? String(cut.content ?? "") : "";
  });
  const url = gate.video ? clipUrl(gate.item.id, gate.video) : "";

  const recut = async () => {
    onMessage("");
    setCutting(true);
    onBusy("Video wird geschnitten …");
    try {
      setNote((await recutVideo(gate.item.id)).message);
      await onChanged();
    } catch (e) {
      onMessage(errorText(e));
    } finally {
      setCutting(false);
      onBusy("");
    }
  };

  return (
    <section className="space-y-3" data-testid="final-video">
      {gate.video ? (
        <div className="flex flex-col gap-4 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-4 @xl:flex-row">
          <video
            key={url}
            src={url}
            controls
            playsInline
            preload="metadata"
            className="aspect-[9/16] w-full max-w-64 self-center rounded-xl bg-black"
            aria-label="Fertiges Video"
          />
          <div className="min-w-0 flex-1 space-y-3">
            <h3 className="text-[14px] font-semibold text-[var(--ds-text-primary)]">Dein fertiges Video</h3>
            {note && <p className="text-sm leading-relaxed text-[var(--ds-text-secondary)]">{note}</p>}
            <a
              href={url}
              download={`${gate.item.topic || "kurzvideo"}.mp4`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ds-border)] px-3 py-2 text-sm font-semibold text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)]"
            >
              <Download className="h-4 w-4" />
              Video herunterladen
            </a>
          </div>
        </div>
      ) : (
        <p className="flex items-start gap-2 rounded-xl border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3 text-sm text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          {note || "Zu diesem Lauf gibt es noch kein fertiges Video."}
        </p>
      )}

      {gate.scenes.length > 0 && (
        <details className="group rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
          <summary className="flex cursor-pointer list-none items-center gap-2 p-4 text-sm font-semibold text-[var(--ds-text-primary)]">
            <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
            Stimme oder Clips ändern
          </summary>
          <div className="space-y-4 border-t border-[var(--ds-border)] p-4">
            <MaterialWorkspace gate={gate} onChanged={onChanged} onMessage={onMessage} />
            <Button variant="primary" size="md" disabled={cutting} onClick={() => void recut()}>
              <Scissors className="h-4 w-4" />
              {cutting ? "Video wird geschnitten …" : "Video neu schneiden"}
            </Button>
          </div>
        </details>
      )}
    </section>
  );
}
