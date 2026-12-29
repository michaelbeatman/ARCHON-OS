/* Final verdict card: synthesis from the `done` frame, plus the full
 * transcript as a collapsible section. Both are markdown, both use the shared
 * element-only renderer, both are copyable.
 */

import { Chip, Fold, Hint } from "@/components/ui/Flat";
import type { BoardroomResult } from "./contracts";
import { CopyButton, MarkdownBody } from "./BoardroomKit";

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
  const tone = verdictTone(result);
  const verdict = result.consensusVerdict ?? result.consensusStatus ?? "—";
  const synthesis = result.synthesis?.trim() ?? "";
  const transcript = result.transcript?.trim() ?? "";
  const textVetoDetected = /\bVETO:|\[VETO\]|UNBELEGTE BEHAUPTUNG/i.test(`${synthesis}\n${result.critique ?? ""}`);
  const effectiveTone = textVetoDetected ? "danger" : tone;

  return (
    <section data-testid="boardroom.verdict-card" className="shrink-0 space-y-2 rounded-[var(--ds-radius-lg)] bg-[var(--ds-bg-subtle)] p-4">
      <header className="flex flex-wrap items-center gap-2">
        <p className="text-[13px] font-semibold">{result.isFinalDecision === true && !textVetoDetected ? t("view.boardroom.final_decision", "Beschluss") : "Ergebnis"}</p>
        <Chip tone={CHIP[effectiveTone]}>{textVetoDetected ? "Veto, bitte prüfen" : verdict}</Chip>
        <span className="ml-auto">
          <CopyButton text={synthesis || transcript} label={t("ui.boardroom.copy", "Kopieren")} copiedLabel={t("view.boardroom.copied", "Kopiert")} />
        </span>
      </header>

      {((effectiveTone === "danger" && result.vetoBy) || textVetoDetected) && (
        <div role="alert" data-testid="boardroom.verdict.veto-banner">
          <Hint tone="bad">
            {result.vetoBy ? `Veto von ${result.vetoBy}. Keine Einigung, bitte selbst prüfen.` : "Veto gegen unbelegte Aussagen. Freigabe erst nach Klärung der Quellen."}
          </Hint>
        </div>
      )}

      {synthesis ? <MarkdownBody text={synthesis} /> : <p className="text-[13px] text-[var(--ds-text-muted)]">{t("view.boardroom.no_synthesis", "Der Lauf enthielt keine Synthese.")}</p>}

      {result.critique && (
        <Fold label="Gegenprüfung">
          <MarkdownBody text={result.critique} />
        </Fold>
      )}
      {transcript && (
        <Fold label={t("ui.boardroom.view_transcript", "Ganzes Protokoll")}>
          <div className="space-y-2">
            <CopyButton text={transcript} label={t("view.boardroom.copy_transcript", "Protokoll kopieren")} copiedLabel={t("view.boardroom.copied", "Kopiert")} />
            <MarkdownBody text={transcript} />
          </div>
        </Fold>
      )}
    </section>
  );
}

const CHIP = { success: "ok", danger: "bad", warning: "warn", neutral: "neutral" } as const;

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
