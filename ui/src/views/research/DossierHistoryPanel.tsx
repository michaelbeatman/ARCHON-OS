import { useMemo, useState } from "react";
import { ChevronRight, FileText, Search, X } from "lucide-react";
import { Badge, Card, CardHeader, CardTitle, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ResearchDossierEntry } from "@/lib/api";
import { formatBytes, matchesDossierQuery } from "@/views/research/format";
import type { TFn } from "@/views/research/shared";

export interface DossierHistoryPanelProps {
  t: TFn;
  entries: ResearchDossierEntry[];
  skipped: Array<{ file: string; reason: string }>;
  loading: boolean;
  activeFilename: string | null;
  onSelect: (filename: string) => void;
}

export function DossierHistoryPanel({
  t,
  entries,
  skipped,
  loading,
  activeFilename,
  onSelect,
}: DossierHistoryPanelProps) {
  const [term, setTerm] = useState<string>("");

  const filtered = useMemo(
    () => entries.filter((entry) => matchesDossierQuery(entry, term)),
    [entries, term],
  );

  return (
    <Card className="flex min-h-0 min-w-0 flex-1 flex-col">
      <CardHeader className="shrink-0">
        <CardTitle>{t("view.research.dossiers_title", "GESPEICHERTE DOSSIERS")}</CardTitle>
        <Badge tone={entries.length ? "neutral" : "warning"}>
          {t("ui.research_lab.source_count", "{shown} / {total} Quellen", {
            shown: filtered.length,
            total: entries.length,
          })}
        </Badge>
      </CardHeader>

      <div className="p-2 shrink-0 border-b border-[var(--border-subtle)] space-y-1.5">
        <div className="flex items-center gap-1.5">
          <Input
            value={term}
            onChange={(event) => setTerm(event.target.value)}
            placeholder={t("view.research.ph_filter_dossiers", "Dossiers filtern...")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            aria-label={t("view.research.ph_filter_dossiers", "Dossiers filtern...")}
          />
          {term && (
            <button
              type="button"
              onClick={() => setTerm("")}
              title={t("ui.research_lab.filter_reset", "Filter zurücksetzen")}
              className="shrink-0 inline-flex items-center justify-center h-8 w-8 rounded-[var(--radius-md)] border border-[var(--border-default)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)] cursor-pointer transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {skipped.length > 0 && (
          <p
            className="text-xs font-mono font-sans! text-[var(--status-warning)] leading-snug select-text"
            title={skipped.map((row) => `${row.file}: ${row.reason}`).join("\n")}
          >
            {t("ui.research_lab.history_degraded", "{count} Dossier(s) nicht lesbar — Status degraded.", {
              count: skipped.length,
            })}
          </p>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto archon-scroll p-2 space-y-1.5">
        {loading && entries.length === 0 ? (
          <>
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<FileText className="w-5 h-5" />}
            title={
              entries.length === 0
                ? t("ui.research_lab.history_empty", "Noch keine Dossiers archiviert.")
                : t("ui.research_lab.history_no_match", "Keine passenden Dossiers gefunden.")
            }
            description={
              entries.length === 0
                ? t(
                    "ui.research_lab.history_empty_hint",
                    "Starte im Labor eine Recherche — jedes erfolgreiche Ergebnis landet als Markdown im Workspace-Archiv.",
                  )
                : undefined
            }
            className="py-6"
          />
        ) : (
          filtered.map((entry) => {
            const active = entry.filename === activeFilename;
            return (
              <button
                key={entry.filename}
                type="button"
                onClick={() => onSelect(entry.filename)}
                aria-current={active ? "true" : undefined}
                title={entry.filename}
                className={cn(
                  "w-full flex items-center gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 text-left transition-colors cursor-pointer select-text",
                  active
                    ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
                    : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)]",
                )}
              >
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-semibold text-[var(--text-primary)] truncate">
                    {entry.title || entry.filename}
                  </span>
                  <span className="block text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                    {entry.modified} · {formatBytes(entry.size_bytes)}
                  </span>
                </span>
                <ChevronRight
                  className={cn(
                    "w-3.5 h-3.5 shrink-0",
                    active ? "text-[var(--accent-primary)]" : "text-[var(--text-muted)]",
                  )}
                />
              </button>
            );
          })
        )}
      </div>
    </Card>
  );
}
