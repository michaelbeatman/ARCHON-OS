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
  const textVetoDetected = /\bVETO:|\[VETO\]|UNBELEGTE BEHAUPTUNG/i.test(`${synthesis}\n${result.critique ?? ""}`);
  const effectiveTone = textVetoDetected ? "danger" : tone;

  return (
    <section
      data-testid="boardroom.verdict-card"
      className="os-card rounded-[var(--ds-card-radius,var(--ds-radius-lg))] border border-[var(--ds-card-border,var(--ds-border))] bg-[var(--ds-card-bg,var(--ds-bg-surface))] p-3 space-y-2 shadow-[var(--ds-card-shadow,var(--ds-shadow-xs))]"
    >
      <PanelHeading
        title={t("ui.boardroom.detail_synthesis", "Finale Synthese & Konsens-Ergebnis")}
        badge={<Badge tone={effectiveTone}>{textVetoDetected ? "SKEPTIKER-VETO (HITL)" : verdict}</Badge>}
        actions={
          <>
            {result.isFinalDecision === true && !textVetoDetected && (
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

      {((effectiveTone === "danger" && result.vetoBy) || textVetoDetected) && (
        <div
          role="alert"
          data-testid="boardroom.verdict.veto-banner"
          className="os-banner rounded-[var(--ds-radius-md)] border border-[var(--ds-danger-border)] bg-[var(--ds-danger-soft)] px-2.5 py-2 text-[11px] text-[var(--ds-danger)]"
        >
          {result.vetoBy ? (
            <>
              Veto von <span className="font-semibold">{result.vetoBy}</span> — kein Konsens (HITL-Prüfung erforderlich).
            </>
          ) : (
            <>
              Skeptiker-/Evidenz-Veto erkannt — Freigabe bis zur Quellen- und HITL-Klärung gesperrt.
            </>
          )}
        </div>
      )}

      {synthesis ? (
        <MarkdownBody text={synthesis} />
      ) : (
        <p className="text-[11px] italic text-[var(--ds-text-muted)]">
          {t("view.boardroom.no_synthesis", "Der Lauf enthielt keine Synthese.")}
        </p>
      )}

      {result.critique && (
        <div className="rounded-[var(--ds-radius-md)] border border-[var(--ds-warning-border)] bg-[var(--ds-warning-soft)] p-2">
          <div className="mb-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--ds-warning)]">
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
                "mt-1.5 max-h-80 overflow-y-auto rounded-[var(--ds-radius-md)] border p-2.5",
                "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]",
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
