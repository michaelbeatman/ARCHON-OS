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
import { ChevronDown, ChevronRight, FileText, FolderSearch, MessageSquare, RefreshCw, Search } from "lucide-react";
import { Badge, Button, EmptyState, Input, Modal, Skeleton } from "@/components/ui";
import { MarkdownView } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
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
import { ProjectBudgetPanel } from "./ProjectBudgetPanel";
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
  /** Optional: Shell-Callback „Im Chat öffnen" (Paket 4a) — in der
   *  Org-internen Projekt-Zentrale nicht gesetzt. */
  onOpenChat?: () => void;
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
  onOpenChat,
}: ProjectsOverviewPanelProps) {
  const [filter, setFilter] = useState<ProjectStatusFilter>("all");
  // V2: Output-Economics standardmäßig eingeklappt (Karten oben wie in /legacy).
  const [showEconomics, setShowEconomics] = useState(false);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<ProjectOverviewItem | null>(null);
  const [report, setReport] = useState<{ open: boolean; loading: boolean; content: string; error: string | null }>({
    open: false,
    loading: false,
    content: "",
    error: null,
  });

  const reportBlocks = useMemo(() => parseMarkdownBlocks(report.content), [report.content]);

  const openReport = useCallback(async (project: ProjectOverviewItem) => {
    const docPath = (project.primary_document || "").trim();
    if (!docPath) return;
    setReport({ open: true, loading: true, content: "", error: null });
    try {
      const r = await fetch(`/api/operations/vault/file?path=${encodeURIComponent(docPath)}`, {
        credentials: "same-origin",
        headers: { Accept: "application/json" },
      });
      if (!r.ok) {
        const d = (await r.json().catch(() => ({}))) as { detail?: string };
        throw new Error(d.detail || `HTTP ${r.status}`);
      }
      const d = (await r.json()) as { content?: string; text?: string };
      setReport({ open: true, loading: false, content: d.content ?? d.text ?? "", error: null });
    } catch (e) {
      setReport({
        open: true,
        loading: false,
        content: "",
        error: e instanceof Error ? e.message : "Bericht konnte nicht geladen werden.",
      });
    }
  }, []);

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
      <button
        type="button"
        onClick={() => setShowEconomics((v) => !v)}
        aria-expanded={showEconomics}
        className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 self-start rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ds-text-secondary)] transition-colors hover:text-[var(--ds-text-primary)]"
      >
        {showEconomics ? <ChevronDown className="h-3.5 w-3.5" aria-hidden /> : <ChevronRight className="h-3.5 w-3.5" aria-hidden />}
        {showEconomics
          ? t("ui.ops.economics_hide", "Output-Economics ausblenden")
          : t("ui.ops.economics_show", "Output-Economics anzeigen")}
      </button>
      {showEconomics && (
        <EconomicsKpiBar
          t={t}
          lang={lang}
          economics={economics}
          loading={loadingEconomics}
          error={economicsError}
          onReload={onReloadEconomics}
        />
      )}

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
                  ? "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-semibold bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)] shadow-[var(--shadow-xs)] transition-colors cursor-pointer"
                  : "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-md)] text-xs font-medium border border-[var(--border-default)] bg-[var(--surface-card)] text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] transition-colors cursor-pointer"
              }
            >
              <span>{t(PROJECT_STATUS_LABEL_KEYS[status], PROJECT_STATUS_FALLBACKS[status])}</span>
              <span className="px-1.5 rounded-[var(--radius-full)] text-xs font-mono font-sans! bg-[var(--surface-muted)]/70">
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
          {selected && <ProjectBudgetPanel key={selected.id} t={t} lang={lang} projectId={selected.id} />}

          {selected && (selected.primary_document || onOpenChat) && (
            <div className="flex flex-wrap gap-1.5">
              {selected.primary_document && (
                <Button size="sm" variant="secondary" onClick={() => void openReport(selected)}>
                  <FileText className="h-3.5 w-3.5" aria-hidden />
                  {t("ui.org.project_report_open", "Bericht öffnen")}
                </Button>
              )}
              {onOpenChat && (
                <Button size="sm" variant="secondary" onClick={onOpenChat}>
                  <MessageSquare className="h-3.5 w-3.5" aria-hidden />
                  {t("ui.org.project_open_chat", "Im Chat öffnen")}
                </Button>
              )}
            </div>
          )}

          {projects && (
            <div className="flex flex-wrap items-center gap-1.5 px-1 text-xs text-[var(--text-muted)]">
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

      <Modal
        open={report.open}
        onClose={() => setReport((r) => ({ ...r, open: false }))}
        size="xl"
        title={selected?.title || t("ui.org.project_report", "Bericht")}
        subtitle={selected?.primary_document || undefined}
        footer={
          <Button variant="secondary" size="sm" onClick={() => setReport((r) => ({ ...r, open: false }))}>
            {t("ui.common.close", "Schließen")}
          </Button>
        }
      >
        {report.loading ? (
          <p className="py-8 text-center font-mono font-sans! text-xs text-[var(--text-muted)]">
            Lade Bericht aus dem Obsidian-Vault …
          </p>
        ) : report.error ? (
          <div role="alert" className="rounded-[var(--radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
            Bericht konnte nicht geladen werden: {report.error}
          </div>
        ) : report.content.trim() ? (
          <MarkdownView blocks={reportBlocks} />
        ) : (
          <p className="text-xs text-[var(--text-muted)]">Bericht ist leer.</p>
        )}
      </Modal>
    </div>
  );
}
