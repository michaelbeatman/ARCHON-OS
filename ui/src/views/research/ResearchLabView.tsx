import { useCallback, useMemo, useState } from "react";
import { Microscope, RefreshCw } from "lucide-react";
import { Badge, Button, PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ResearchRunRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { DossierHistoryPanel } from "@/views/research/DossierHistoryPanel";
import { DossierReaderPanel } from "@/views/research/DossierReaderPanel";
import { ResearchErrorBanner } from "@/views/research/Feedback";
import { ResearchFormPanel, type ResearchDraft } from "@/views/research/ResearchFormPanel";
import { SourcesPanel } from "@/views/research/SourcesPanel";
import { useResearchLab } from "@/views/research/useResearchLab";
import {
  DEFAULT_DEPTH,
  DEFAULT_MODEL,
  DEFAULT_PROFILE,
  DEFAULT_ROLE,
  FALLBACK_ENGINE_IDS,
  SUB_TABS,
  type ResearchSubTab,
} from "@/views/research/shared";
import { clampDepth } from "@/views/research/format";

const INITIAL_DRAFT: ResearchDraft = {
  query: "",
  profile: DEFAULT_PROFILE,
  depth: DEFAULT_DEPTH,
  agentRole: DEFAULT_ROLE,
  model: DEFAULT_MODEL,
  engines: [...FALLBACK_ENGINE_IDS],
  reflect: false,
  adversarial: true,
  exportObsidian: true,
};

export function ResearchLabView() {
  const { t } = useI18n();
  const lab = useResearchLab();
  const [subTab, setSubTab] = useState<ResearchSubTab>("labor");
  const [draft, setDraft] = useState<ResearchDraft>(INITIAL_DRAFT);
  const [view, setView] = useState<"raw" | "rendered">("rendered");
  const [activeFilename, setActiveFilename] = useState<string | null>(null);

  const patch = useCallback((next: Partial<ResearchDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
  }, []);

  const tabs = useMemo<TabItem<ResearchSubTab>[]>(
    () =>
      SUB_TABS.map((def) => ({
        id: def.id,
        label: t(def.labelKey, def.labelFallback),
        title: t(def.titleKey, def.titleFallback),
        icon: (
          <img
            src={
              def.id === "dossiers"
                ? "/static/img/cadre_icons/research_dossiers.png"
                : def.id === "quellen"
                  ? "/static/img/cadre_icons/research_quellen.png"
                  : "/static/img/cadre_icons/research_labor.png"
            }
            alt=""
            className="h-8 w-8 object-contain"
          />
        ),
        badge:
          def.id === "dossiers" && lab.dossierHistory.length
            ? lab.dossierHistory.length
            : def.id === "quellen" && lab.providers.length
              ? lab.providers.length
              : undefined,
      })),
    [t, lab.dossierHistory.length, lab.providers.length],
  );

  const activeMeta = useMemo(
    () => SUB_TABS.find((def) => def.id === subTab) ?? SUB_TABS[0]!,
    [subTab],
  );

  const roleNames = useMemo(
    () =>
      lab.roles
        .map((row) =>
          typeof row?.name === "string" && row.name
            ? row.name
            : typeof row?.id === "string"
              ? row.id
              : "",
        )
        .filter((name) => name.length > 0),
    [lab.roles],
  );

  const handleStart = useCallback(() => {
    const query = draft.query.trim();
    if (!query || draft.engines.length === 0) return;
    const payload: ResearchRunRequest = {
      query,
      profile: draft.profile,
      engines: draft.engines,
      depth: clampDepth(draft.depth),
      adversarial: draft.adversarial,
      export_obsidian: draft.exportObsidian,
      model: draft.model,
      agent_role: draft.agentRole,
      reflect: draft.reflect,
    };
    setActiveFilename(null);
    void lab.run(payload);
  }, [draft, lab]);

  const handleSelectDossier = useCallback(
    (filename: string) => {
      setActiveFilename(filename);
      void lab.loadDossier(filename);
    },
    [lab],
  );

  const reload = useCallback(() => {
    void lab.reload(true);
  }, [lab]);

  const enginesReady = lab.providers.length > 0;
  const healthy = enginesReady && !lab.providersError && !lab.sourcesError;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={t("nav.research", "Forschungslabor")}
          subtitle={t(activeMeta.subtitleKey, activeMeta.subtitleFallback)}
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold",
                  healthy
                    ? "bg-[var(--ds-success-soft)] text-[var(--ds-success)] border-[color-mix(in_srgb,var(--ds-success)_40%,transparent)]"
                    : "bg-[var(--ds-warning-soft)] text-[var(--ds-warning)] border-[color-mix(in_srgb,var(--ds-warning)_40%,transparent)]",
                )}
              >
                <Microscope className="w-2.5 h-2.5" />
                {healthy
                  ? t("ui.research_lab.engines_active", "{count} aktiv", { count: lab.providers.length })
                  : t("ui.research_lab.status_degraded", "Teilweise nicht erreichbar")}
              </span>
              <Badge tone="neutral" className="text-[9.5px]">
                {t("view.research.archive_label", "Archiv:")} {lab.dossierHistory.length}
              </Badge>
              {lab.running && (
                <Badge tone="info" className="text-[9.5px]">
                  {t("ui.research_lab.start_running", "Recherche läuft…")}
                </Badge>
              )}
            </span>
          }
          actions={
            <Button
              size="sm"
              variant="secondary"
              onClick={reload}
              disabled={lab.refreshing || lab.running}
              title={t("ui.research_lab.refresh_title", "Provider, Quellen und Archiv neu laden")}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", lab.refreshing && "animate-spin")} />
              {t("ui.research_lab.refresh", "Aktualisieren")}
            </Button>
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={subTab}
              onChange={setSubTab}
              aria-label={t("nav.research", "Forschungslabor")}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3">

      <div className="flex-1 min-h-0 archon-scroll overflow-y-auto pb-4 space-y-3">
        {lab.error && <ResearchErrorBanner error={lab.error} t={t} />}

        {subTab === "labor" && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start">
            <div className="xl:col-span-5 min-w-0">
              <ResearchFormPanel
                t={t}
                draft={draft}
                onChange={patch}
                providers={lab.providers}
                roles={roleNames}
                models={lab.models}
                running={lab.running}
                onStart={handleStart}
              />
            </div>
            <div className="xl:col-span-7 min-w-0 xl:h-[calc(100vh-11rem)] flex flex-col">
              {lab.providersError && (
                <ResearchErrorBanner
                  error={lab.providersError}
                  t={t}
                  title={t("ui.research_lab.providers_error", "Provider-Status nicht erreichbar")}
                  className="mb-2"
                />
              )}
              {lab.catalogError && (
                <ResearchErrorBanner
                  error={lab.catalogError}
                  t={t}
                  title={t("ui.research_lab.catalog_error", "Rollen- oder Modellkatalog nicht erreichbar")}
                  className="mb-2"
                />
              )}
              {lab.runError && (
                <ResearchErrorBanner
                  error={lab.runError}
                  t={t}
                  title={t("ui.research_lab.run_failed", "Recherche fehlgeschlagen")}
                  className="mb-2"
                />
              )}
              <div className="flex-1 min-h-0 flex">
                <DossierReaderPanel
                  t={t}
                  dossier={lab.dossier}
                  runResult={lab.runResult}
                  loading={lab.dossierLoading || lab.running}
                  error={lab.dossierError}
                  view={view}
                  onViewChange={setView}
                />
              </div>
            </div>
          </div>
        )}

        {subTab === "dossiers" && (
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-3 items-start xl:h-[calc(100vh-11rem)]">
            <div className="xl:col-span-4 min-w-0 xl:h-full flex flex-col">
              {lab.historyError && (
                <ResearchErrorBanner
                  error={lab.historyError}
                  t={t}
                  title={t("ui.research_lab.history_error", "Dossier-Archiv nicht erreichbar")}
                  className="mb-2"
                />
              )}
              <div className="flex-1 min-h-0 flex">
                <DossierHistoryPanel
                  t={t}
                  entries={lab.dossierHistory}
                  skipped={lab.historySkipped}
                  loading={lab.loading}
                  activeFilename={activeFilename}
                  onSelect={handleSelectDossier}
                />
              </div>
            </div>
            <div className="xl:col-span-8 min-w-0 xl:h-full flex flex-col">
              <div className="flex-1 min-h-0 flex">
                <DossierReaderPanel
                  t={t}
                  dossier={lab.dossier}
                  runResult={lab.runResult}
                  loading={lab.dossierLoading}
                  error={lab.dossierError}
                  view={view}
                  onViewChange={setView}
                />
              </div>
            </div>
          </div>
        )}

        {subTab === "quellen" && (
          <>
            {lab.sourcesError && (
              <ResearchErrorBanner
                error={lab.sourcesError}
                t={t}
                title={t("ui.research_lab.sources_error", "Quellen-Pool nicht erreichbar")}
              />
            )}
            <SourcesPanel
              t={t}
              providers={lab.providers}
              sources={lab.sources}
              trustTiers={lab.trustTiers}
              loading={lab.loading}
            />
          </>
        )}
      </div>
      </div>
    </PageShell>
  );
}
