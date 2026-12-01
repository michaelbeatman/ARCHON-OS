/* Final verdict card: synthesis from the `done` frame, plus the full
 * transcript as a collapsible section. Both are markdown, both use the shared
 * element-only renderer, both are copyable.
 */

import { useState } from "react";
import { ChevronDown, ChevronRight, Gavel } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { BoardroomResult } from "./contracts";
import { CopyButton, MarkdownBody, PanelHeading } from "./BoardroomKit";

function verdictTone(result: BoardroomResult): "success" | "danger" | "warning" | "neutral" {
  if (result.isFinalDecision === true) return "success";
  if (result.consensusReached === false) return "danger";
  const verdict = (result.consensusVerdict ?? result.consensusStatus ?? "").toUpperCase();
  if (verdict.includes("CONSENSUS") && !verdict.includes("NO_")) return "success";
  if (verdict.includes("CANCEL")) return "warning";
  if (verdict.includes("NO_CONSENSUS")) return "danger";
  return "neutral";
}

export function VerdictCard({
  result,
  t,
}: {
  result: BoardroomResult;
  t: (key: string, fallback?: string) => string;
}) {
  const [showTranscript, setShowTranscript] = useState(false);
  const tone = verdictTone(result);
  const verdict = result.consensusVerdict ?? result.consensusStatus ?? "—";
  const synthesis = result.synthesis?.trim() ?? "";
  const transcript = result.transcript?.trim() ?? "";

  return (
    <section className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-3 space-y-2">
      <PanelHeading
        title={t("ui.boardroom.detail_synthesis", "Finale Synthese & Konsens-Ergebnis")}
        badge={<Badge tone={tone}>{verdict}</Badge>}
        actions={
          <>
            {result.isFinalDecision === true && (
              <Badge tone="success">
                <Gavel className="w-3 h-3" />
                {t("view.boardroom.final_decision", "Beschluss")}
              </Badge>
            )}
            <CopyButton
              text={synthesis || transcript}
              label={t("ui.boardroom.copy", "Kopieren")}
              copiedLabel={t("view.boardroom.copied", "Kopiert")}
            />
          </>
        }
      />

      {tone === "danger" && result.vetoBy && (
        <p className="text-[11px] text-[var(--status-danger)]">
          Veto von <span className="font-semibold">{result.vetoBy}</span> — kein Konsens.
        </p>
      )}

      {synthesis ? (
        <MarkdownBody text={synthesis} />
      ) : (
        <p className="text-[11px] italic text-[var(--text-muted)]">
          {t("view.boardroom.no_synthesis", "Der Lauf enthielt keine Synthese.")}
        </p>
      )}

      {result.critique && (
        <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2">
          <div className="mb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--status-warning)]">
            {t("view.boardroom.critique", "Adversarial Review")}
          </div>
          <MarkdownBody text={result.critique} />
        </div>
      )}

      {transcript && (
        <div>
          <div className="flex items-center gap-1.5">
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setShowTranscript((prev) => !prev)}
              aria-expanded={showTranscript}
            >
              {showTranscript ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
              <span>
                {showTranscript
                  ? t("view.boardroom.hide_transcript", "Transkript ausblenden")
                  : t("ui.boardroom.view_transcript", "Vollständiges Transkript ansehen")}
              </span>
            </Button>
            <CopyButton
              text={transcript}
              label={t("view.boardroom.copy_transcript", "Transkript kopieren")}
              copiedLabel={t("view.boardroom.copied", "Kopiert")}
            />
          </div>
          {showTranscript && (
            <div
              className={cn(
                "mt-1.5 max-h-80 overflow-y-auto rounded-[var(--radius-md)] border p-2.5",
                "border-[var(--border-subtle)] bg-[var(--surface-muted)]",
              )}
            >
              <MarkdownBody text={transcript} />
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** Download the transcript as a markdown file (client-side Blob). */
export function downloadTranscript(task: string, text: string) {
  const safe = task.replace(/[^\w\-]+/g, "_").slice(0, 60) || "boardroom";
  const blob = new Blob([text], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${safe}.md`;
  anchor.click();
  URL.revokeObjectURL(url);
}
