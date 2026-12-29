import { useCallback, useMemo, useState } from "react";
import { Check, Copy, Download, FileSearch, Gavel, Loader2 } from "lucide-react";
import { Badge, Button, Card, CardHeader, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ResearchDossierResponse, ResearchRunResponse } from "@/lib/api";
import { ResearchErrorBanner } from "@/views/research/Feedback";
import { MarkdownView } from "@/components/ui";
import {
  copyToClipboard,
  downloadMarkdown,
  firstHeading,
  readDossierMeta,
} from "@/views/research/format";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import type { TFn } from "@/views/research/shared";
import type { ResearchError } from "@/views/research/errors";

export interface DossierReaderPanelProps {
  t: TFn;
  /** Archived dossier opened from the history list. */
  dossier: ResearchDossierResponse | null;
  /** Fresh result of a `POST /run` — shown before the archive is re-read. */
  runResult: ResearchRunResponse | null;
  loading: boolean;
  error: ResearchError | null;
  view: "raw" | "rendered";
  onViewChange: (view: "raw" | "rendered") => void;
}

export function DossierReaderPanel({
  t,
  dossier,
  runResult,
  loading,
  error,
  view,
  onViewChange,
}: DossierReaderPanelProps) {
  const [copied, setCopied] = useState<boolean>(false);
  const [copyFailed, setCopyFailed] = useState<boolean>(false);

  const markdown = runResult?.dossier_markdown ?? dossier?.content ?? "";
  const filename = runResult?.filename ?? dossier?.filename ?? "";

  const meta = useMemo(() => {
    const fromBody = readDossierMeta(markdown);
    return {
      agent: runResult?.agent_role ?? fromBody.agent,
      model: runResult?.model ?? fromBody.model,
    };
  }, [markdown, runResult]);

  const headline = useMemo(
    () => (markdown ? firstHeading(markdown, filename || t("view.research.no_dossier", "Kein Dossier ausgewählt")) : ""),
    [markdown, filename, t],
  );

  const blocks = useMemo(
    () => (view === "rendered" && markdown ? parseMarkdownBlocks(markdown) : []),
    [markdown, view],
  );

  const handleCopy = useCallback(async () => {
    if (!markdown) return;
    const ok = await copyToClipboard(markdown);
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) window.setTimeout(() => setCopied(false), 2000);
  }, [markdown]);

  const handleDownload = useCallback(() => {
    if (!markdown) return;
    downloadMarkdown(filename || "research_dossier.md", markdown);
  }, [markdown, filename]);

  const handleSendToBoardroom = useCallback(() => {
    if (!markdown) return;
    try {
      window.sessionStorage.setItem(
        "archon:boardroom-prefill-task",
        `Research-Dossier (${headline || filename || "Forschungslabor"}):\n\n${markdown.slice(0, 4000)}`,
      );
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent("archon:navigate", { detail: { path: "/ai-boardroom" } }));
    if (window.location.pathname.startsWith("/app")) {
      window.history.pushState({}, "", "/app/ai-boardroom");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  }, [markdown, headline, filename]);

  const hasContent = markdown.length > 0;
  const qualityGate = runResult?.quality_gate;

  return (
    <Card className="flex min-h-0 min-w-0 flex-1 flex-col">
      <CardHeader className="shrink-0 flex-wrap">
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <CardTitle className="truncate">{t("nav.research", "Forschungslabor")}</CardTitle>
          {meta.agent && (
            <Badge tone="accent" className="text-xs max-w-[220px] truncate">
              {t("ui.research_lab.agent_badge", "AGENT: {agent}", { agent: meta.agent })}
            </Badge>
          )}
          {meta.model && (
            <Badge tone="neutral" className="text-xs max-w-[220px] truncate">
              {t("ui.research_lab.model_badge", "MODELL: {model}", { model: meta.model })}
            </Badge>
          )}
          {runResult?.triangulation_verdict && (
            <Badge tone="info" className="text-xs max-w-[260px] truncate">
              {t("ui.research_lab.triangulation_badge", "TRIANGULATION: {verdict}", {
                verdict: runResult.triangulation_verdict,
              })}
            </Badge>
          )}
          {qualityGate?.recommendation && (
            <Badge tone={qualityTone(qualityGate.recommendation)} className="text-xs">
              {t("ui.research_lab.quality_gate_badge", "QUALITY GATE: {recommendation} ({score}/10)", {
                recommendation: qualityGate.recommendation,
                score: qualityGate.score ?? "—",
              })}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div className="inline-flex items-center gap-0.5 p-0.5 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]">
            {(["rendered", "raw"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onViewChange(mode)}
                aria-selected={view === mode}
                className={cn(
                  "px-2 py-0.5 rounded-[var(--radius-xs)] text-xs font-semibold transition-colors cursor-pointer",
                  view === mode
                    ? "bg-[var(--surface-card)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
                )}
              >
                {mode === "rendered"
                  ? t("ui.research_lab.view_rendered", "Lesen")
                  : t("ui.research_lab.view_raw", "Markdown")}
              </button>
            ))}
          </div>
          <Button
            size="xs"
            variant="secondary"
            onClick={() => void handleCopy()}
            disabled={!hasContent}
            title={t("view.research.copy", "Kopieren")}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[var(--status-success)]" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? t("ui.research_lab.copied", "Kopiert!") : t("view.research.copy", "Kopieren")}
          </Button>
          <Button
            size="xs"
            variant="primary"
            onClick={handleSendToBoardroom}
            disabled={!hasContent}
            data-testid="research-send-to-boardroom"
            title={t("view.research.send_to_boardroom", "Dossier als Diskussionsgrundlage in den AI-Boardroom übergeben")}
          >
            <Gavel className="w-3.5 h-3.5" />
            {t("view.research.send_to_boardroom_btn", "In Boardroom übergeben")}
          </Button>
          <Button
            size="icon"
            variant="secondary"
            onClick={handleDownload}
            disabled={!hasContent}
            title={t("ui.research_lab.download", "Als .md herunterladen")}
            aria-label={t("ui.research_lab.download", "Als .md herunterladen")}
          >
            <Download className="w-3.5 h-3.5" />
          </Button>
        </div>
      </CardHeader>

      {hasContent && (
        <div className="shrink-0 px-4 pt-2 flex items-center gap-2 flex-wrap text-xs font-mono font-sans! text-[var(--text-muted)]">
          {filename && <span className="truncate">{filename}</span>}
          {typeof runResult?.total_sources === "number" && (
            <span>
              {t("ui.research_lab.sources_line", "{sources} Quellen · {domains} Domains · {seconds}s", {
                sources: runResult.total_sources,
                domains: runResult.unique_domains ?? 0,
                seconds: runResult.duration_seconds ?? 0,
              })}
            </span>
          )}
          {runResult?.obsidian_saved && (
            <Badge tone="success" className="text-xs">
              {t("view.research.vault_sync", "Obsidian Sync")}
            </Badge>
          )}
        </div>
      )}

      <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-3 space-y-2">
        {error && <ResearchErrorBanner error={error} t={t} />}
        {copyFailed && !error && (
          <ResearchErrorBanner
            error={{ kind: "server", message: t("ui.research_lab.alert_copy_failed", "Fehler beim Kopieren: {error}", { error: "clipboard" }) }}
            t={t}
            title={t("ui.research_lab.copy_failed_title", "Kopieren nicht möglich")}
          />
        )}

        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-11/12" />
            <Skeleton className="h-3 w-4/5" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : !hasContent ? (
          <EmptyState
            icon={<FileSearch className="w-5 h-5" />}
            title={t("view.research.empty_title", "Research Lab bereit")}
            description={t(
              "view.research.empty_desc",
              "Formuliere links deine Forschungsfrage, wähle ein Profil und starte die Recherche. Das Lab aggregiert Quellen, prüft Gegenpositionen und erzeugt ein strukturiertes Evidenz-Dossier.",
            )}
            className="h-full"
          />
        ) : (
          <div className="space-y-2">
            {headline && (
              <p className="text-sm font-bold tracking-tight text-[var(--text-primary)] select-text">
                {headline}
              </p>
            )}
            {view === "rendered" ? (
              <MarkdownView blocks={blocks} />
            ) : (
              <pre className="select-text whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-secondary)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
                {markdown}
              </pre>
            )}
          </div>
        )}
      </div>

      {loading && (
        <div className="shrink-0 px-4 py-2 border-t border-[var(--border-subtle)] flex items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)]">
          <Loader2 className="w-3 h-3 animate-spin" />
          {t("ui.research_lab.dossier_loading", "Dossier wird geladen…")}
        </div>
      )}
    </Card>
  );
}

function qualityTone(recommendation: string): "success" | "warning" | "danger" | "neutral" {
  const normalized = recommendation.toUpperCase();
  if (normalized.includes("TRUST") || normalized.includes("PASS")) return "success";
  if (normalized.includes("REVIEW") || normalized.includes("WARN")) return "warning";
  if (normalized.includes("FAIL") || normalized.includes("REJECT")) return "danger";
  return "neutral";
}
