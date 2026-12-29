import { useMemo, useState } from "react";
import { Database, FolderOpen, RefreshCw, RotateCcw } from "lucide-react";
import { Badge, Button, Card, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { FilterBar } from "@/views/usecases/FilterBar";
import { PAGE_SIZE, StatusBanner, deriveCategories } from "@/views/usecases/shared";
import { SourcesPanel } from "@/views/usecases/SourcesPanel";
import { UsecaseCard } from "@/views/usecases/UsecaseCard";
import { UsecaseWorkflowDialog } from "@/views/usecases/UsecaseWorkflowDialog";
import { useUsecaseCatalog } from "@/views/usecases/useUsecaseCatalog";
import type { UsecaseEntry } from "@/lib/api";

export function UsecaseCatalogView() {
  const { t, lang } = useI18n();
  const catalog = useUsecaseCatalog({ t, pageSize: PAGE_SIZE });

  const [sourcesOpen, setSourcesOpen] = useState<boolean>(false);
  const [workflowEntry, setWorkflowEntry] = useState<UsecaseEntry | null>(null);

  const categories = useMemo(() => deriveCategories(catalog.items), [catalog.items]);

  const activeFilters =
    catalog.filters.source !== "" ||
    catalog.filters.category !== "" ||
    catalog.filters.minRating !== "0" ||
    catalog.filters.minEvidence !== "0" ||
    catalog.filters.q.trim() !== "";

  const countLabel = t("view.usecase_catalog.count_entries", "{shown} / {total} Einträge", {
    shown: catalog.items.length,
    total: catalog.total,
  });

  const titleScout = t("view.usecase_catalog.action_scout", "Scout jetzt");

  return (
    <div className="flex flex-col h-full min-h-0 gap-3 p-1 light:bg-white">
      <Card className="shrink-0 px-4 py-3">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
                {t("view.usecase_catalog.title", "20261129 · Hermes Usecase-Katalog")}
              </h1>
              <Badge tone="neutral">{countLabel}</Badge>
              <Badge tone={catalog.filters.scope === "archive" ? "info" : "accent"}>
                {catalog.filters.scope === "archive"
                  ? t("view.usecase_catalog.scope_archive", "Archiv")
                  : t("view.usecase_catalog.scope_shortlist", "Shortlist")}
              </Badge>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-0.5 max-w-2xl">
              {t(
                "view.usecase_catalog.subtitle",
                "Registrierte Quellen, Scout-Shortlist und Grill-Dialog. Gestartet wird erst in der Workflow-Ansicht.",
              )}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap ml-14">
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setSourcesOpen(true)}
              title={t("view.usecase_catalog.sources_title", "Registrierte Quellen")}
            >
              <Database className="w-3.5 h-3.5" />
              {t("view.usecase_catalog.action_sources", "Quellen")}
              <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">{catalog.sources.length}</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={!activeFilters}
              onClick={catalog.resetFilters}
              title={t("view.usecase_catalog.action_reset", "Filter zurücksetzen")}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {t("view.usecase_catalog.action_reset", "Filter zurücksetzen")}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={catalog.scouting}
              onClick={() => void catalog.runScout()}
              title={titleScout}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", catalog.scouting && "animate-spin")} />
              {titleScout}
            </Button>
          </div>
        </div>

        <div className="mt-3">
          <FilterBar
            t={t}
            filters={catalog.filters}
            sources={catalog.sources}
            categories={categories}
            onChange={catalog.patchFilters}
          />
        </div>
      </Card>

      {catalog.pageError ? (
        <StatusBanner
          message={catalog.pageError}
          tone="danger"
          onDismiss={() => catalog.setPageError(null)}
        />
      ) : catalog.banner ? (
        <StatusBanner
          message={catalog.banner.message}
          tone={catalog.banner.tone}
          onDismiss={() => catalog.setBanner(null)}
        />
      ) : null}

      <div className="flex-1 min-h-0 archon-scroll overflow-y-auto">
        {catalog.loading && catalog.items.length === 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 px-4 pb-4">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-44 w-full" />
            ))}
          </div>
        )}

        {!catalog.loading && catalog.items.length === 0 && (
          <EmptyState
            icon={<FolderOpen className="w-5 h-5" />}
            title={t("view.usecase_catalog.empty", "Keine Einträge. Scout ausführen oder Filter ändern.")}
            description={t(
              "view.usecase_catalog.sources_hint",
              "Neue Quelle registrieren. Manual-Quellen (Skool) werden nicht automatisch gescannt.",
            )}
            action={
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="primary"
                  disabled={catalog.scouting}
                  onClick={() => void catalog.runScout()}
                >
                  <RefreshCw className={cn("w-3.5 h-3.5", catalog.scouting && "animate-spin")} />
                  {titleScout}
                </Button>
                {activeFilters && (
                  <Button size="sm" variant="secondary" onClick={catalog.resetFilters}>
                    {t("view.usecase_catalog.action_reset", "Filter zurücksetzen")}
                  </Button>
                )}
              </div>
            }
          />
        )}

        {catalog.items.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 px-4 pb-4 content-start h-[720px] shadow-[var(--ds-shadow-raised)]">
            {catalog.items.map((entry) => (
              <UsecaseCard
                key={entry.id}
                entry={entry}
                lang={lang}
                t={t}
                busy={catalog.busyEntryId === entry.id}
                onRate={catalog.handleRate}
                onDiscard={catalog.handleDiscard}
                onDelete={catalog.handleDelete}
                onBuildWorkflow={setWorkflowEntry}
              />
            ))}
          </div>
        )}

        {catalog.nextOffset !== null && (
          <div className="px-4 pb-4">
            <Button
              size="sm"
              variant="secondary"
              disabled={catalog.loadingMore}
              onClick={catalog.loadMore}
            >
              {catalog.loadingMore ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5" />
              )}
              {t("view.usecase_catalog.action_load_more", "Mehr laden")}
            </Button>
          </div>
        )}
      </div>

      {sourcesOpen && (
        <SourcesPanel
          t={t}
          lang={lang}
          onClose={() => setSourcesOpen(false)}
          onChanged={catalog.reload}
          onNotify={(message, tone) => catalog.setBanner({ message, tone })}
        />
      )}

      <UsecaseWorkflowDialog
        entry={workflowEntry}
        lang={lang}
        onClose={() => setWorkflowEntry(null)}
      />
    </div>
  );
}
