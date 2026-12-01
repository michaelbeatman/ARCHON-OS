/**
 * Sub-Tab „Projekt-Zentrale".
 *
 * Drei Ebenen:
 *  1. `EconomicsKpiBar` — Output-Economics-KPIs (`/kpi/output-economics`).
 *  2. Filterleiste mit Zählern je Status + Freitextsuche über die bereits
 *     vorsortierten Listen aus `build_projects_overview()`.
 *  3. Projekt-Karten (links) und Dateiliste des gewählten Projekts (rechts).
 *
 * `total` zählt nur nicht-archivierte Projekte; der Zähler „Alle" nutzt
 * deshalb die Länge von `all` und nicht `total`.
 */

import { useCallback, useMemo, useState } from "react";
import { FolderSearch, RefreshCw, Search } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import type {
  OutputEconomicsQuery,
  OutputEconomicsResponse,
  ProjectOverviewItem,
  ProjectsOverviewResponse,
} from "@/lib/api";
import { EconomicsKpiBar } from "./EconomicsKpiBar";
import { ErrorBanner } from "./Feedback";
import type { OrgError } from "./errors";
import { matchesQuery } from "./format";
import { ProjectCard } from "./ProjectCard";
import { ProjectFilesPanel } from "./ProjectFilesPanel";
import {
  PROJECT_STATUS_FALLBACKS,
  PROJECT_STATUS_FILTERS,
  PROJECT_STATUS_LABEL_KEYS,
  type ProjectStatusFilter,
  type TFn,
} from "./shared";

function bucketFor(
  projects: ProjectsOverviewResponse | null,
  filter: ProjectStatusFilter,
): ProjectOverviewItem[] {
  if (!projects) return [];
  switch (filter) {
    case "in_progress":
      return projects.in_progress ?? [];
    case "completed":
      return projects.completed ?? [];
    case "planned":
      return projects.planned ?? [];
    case "archived":
      return projects.archived ?? [];
    default:
      return (projects.all ?? []).filter((project) => !project.archived);
  }
}

export interface ProjectsOverviewPanelProps {
  t: TFn;
  lang: string;
  projects: ProjectsOverviewResponse | null;
  economics: OutputEconomicsResponse | null;
  loadingProjects: boolean;
  loadingEconomics: boolean;
  projectsError?: OrgError;
  economicsError?: OrgError;
  onReloadProjects: () => void;
  onReloadEconomics: (query: OutputEconomicsQuery) => Promise<void>;
}

export function ProjectsOverviewPanel({
  t,
  lang,
  projects,
  economics,
  loadingProjects,
  loadingEconomics,
  projectsError,
  economicsError,
  onReloadProjects,
  onReloadEconomics,
}: ProjectsOverviewPanelProps) {
  const [filter, setFilter] = useState<ProjectStatusFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ProjectOverviewItem | null>(null);

  const counts = useMemo(
    () => ({
      all: (projects?.all ?? []).filter((project) => !project.archived).length,
      in_progress: (projects?.in_progress ?? []).length,
      completed: (projects?.completed ?? []).length,
      planned: (projects?.planned ?? []).length,
      archived: (projects?.archived ?? []).length,
    }),
    [projects],
  );

  const visible = useMemo(() => {
    const bucket = bucketFor(projects, filter);
    if (!query.trim()) return bucket;
    return bucket.filter((project) =>
      matchesQuery(
        [project.title, project.id, project.folder, project.lead_agent_display, project.lead_agent],
        query,
      ) ||
      (project.assignees ?? []).some((assignee) => matchesQuery([assignee], query)),
    );
  }, [projects, filter, query]);

  const handleOpen = useCallback((project: ProjectOverviewItem) => {
    setSelected((prev) => (prev?.id === project.id ? null : project));
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <EconomicsKpiBar
        t={t}
        lang={lang}
        economics={economics}
        loading={loadingEconomics}
        error={economicsError}
        onReload={onReloadEconomics}
      />

      <div className="flex flex-wrap items-center gap-1.5">
        {PROJECT_STATUS_FILTERS.map((status) => {
          const active = filter === status;
          return (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              aria-pressed={active}
              className={
                active
                  ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] shadow-[var(--shadow-xs)] transition-colors cursor-pointer"
                  : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-medium border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              }
            >
              <span>{t(PROJECT_STATUS_LABEL_KEYS[status], PROJECT_STATUS_FALLBACKS[status])}</span>
              <span className="px-1.5 rounded-[var(--radius-full)] text-[10px] font-mono bg-[var(--surface-muted)]/70">
                {counts[status]}
              </span>
            </button>
          );
        })}

        <div className="flex-1" />

        <div className="w-52">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("ui.ops.search_placeholder", "Projekte durchsuchen...")}
            leadingIcon={<Search className="w-3.5 h-3.5" />}
            aria-label={t("ui.ops.search_placeholder", "Projekte durchsuchen...")}
          />
        </div>
        <Button
          variant="secondary"
          size="sm"
          onClick={onReloadProjects}
          disabled={loadingProjects}
          title={t("ui.common.refresh_title", "Aktualisieren")}
        >
          <RefreshCw className={loadingProjects ? "w-3.5 h-3.5 animate-spin" : "w-3.5 h-3.5"} />
          {t("ui.dashboard.sync", "Sync")}
        </Button>
      </div>

      <ErrorBanner error={projectsError} t={t} />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 min-h-0">
        <div className="xl:col-span-2">
          {loadingProjects && !projects ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <Skeleton key={index} className="h-44 rounded-[var(--radius-lg)]" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)]">
              <EmptyState
                icon={<FolderSearch className="w-4 h-4" />}
                title={t(
                  "ui.org.projects_empty",
                  "Keine Projekte in dieser Kategorie gefunden.",
                )}
                description={t(
                  "ui.org.projects_empty_hint",
                  "Filter oder Suche anpassen — die Liste stammt aus /api/operations/projects/overview.",
                )}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {visible.map((project) => (
                <ProjectCard
                  key={project.id}
                  project={project}
                  t={t}
                  lang={lang}
                  active={selected?.id === project.id}
                  onOpen={handleOpen}
                />
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <ProjectFilesPanel
            t={t}
            lang={lang}
            projectId={selected?.id ?? null}
            projectTitle={selected?.title}
          />

          {projects && (
            <div className="flex flex-wrap items-center gap-1.5 px-1 text-[10px] text-[var(--text-muted)]">
              <Badge tone="accent">
                {t("ui.org.projects_total", "{count} aktiv", { count: projects.total })}
              </Badge>
              <Badge tone="neutral">
                {t("ui.org.projects_cadre", "{count} Kader-Optionen", {
                  count: (projects.cadre_options ?? []).length,
                })}
              </Badge>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
