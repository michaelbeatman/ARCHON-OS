/**
 * Projekt-Karte der Projekt-Zentrale.
 *
 * Datenquelle: ein Element aus `GET /api/operations/projects/overview`
 * (`build_projects_overview` liefert bereits nach Status vorsortierte Listen).
 *
 * Angezeigt werden Titel, Aufgaben-Nummer, Lead, Status, Fortschritt,
 * Team-Chips, Dateizähler und der Berichts-Hinweis. Der Klick öffnet die
 * Dateiliste des Projektordners (`/projects/{id}/files`).
 */

import { FileCheck2, FileText, FolderOpen, ListChecks, MessageSquare, Users } from "lucide-react";
import { Badge, Card, CardContent } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ProjectOverviewItem } from "@/lib/api";
import { clampProgress, formatDate, formatInt, formatTokens, taskNumberFromDate } from "./format";
import { projectStatusTone, type TFn } from "./shared";

/** Summe aller Dateien aus `files_summary` (Zwischenberichte + Medien + Endprodukte). */
export function totalFiles(item: ProjectOverviewItem): number {
  const summary = item.files_summary ?? {};
  return (
    Number(summary.zwischenberichte ?? 0) +
    Number(summary.medien ?? 0) +
    Number(summary.endprodukte ?? 0)
  );
}

export interface ProjectCardProps {
  project: ProjectOverviewItem;
  t: TFn;
  lang: string;
  active: boolean;
  onOpen: (project: ProjectOverviewItem) => void;
}

export function ProjectCard({ project, t, lang, active, onOpen }: ProjectCardProps) {
  const progress = clampProgress(project.progress);
  const files = totalFiles(project);
  const lead = project.lead_agent_display || project.lead_agent || "—";
  const taskNumber =
    project.task_number || taskNumberFromDate(project.created_at) || String(project.seq_number ?? "—");
  const statusLabel =
    project.status === "completed"
      ? t("ui.board.done", "Abgeschlossen")
      : project.status === "in_progress"
        ? t("ui.board.in_progress", "In Bearbeitung")
        : project.status === "planned"
          ? t("ui.board.planned", "Geplant")
          : project.status || "—";

  const assignees = project.assignee_objects?.length
    ? project.assignee_objects.map((a) => a.person_name || a.id)
    : (project.assignees ?? []);

  return (
    <Card
      className={cn(
        "[&]:border! transition-colors cursor-pointer",
        active
          ? "border-[var(--accent-primary)] shadow-[var(--shadow-sm)]"
          : "hover:border-[var(--border-strong)]",
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(project)}
        aria-pressed={active}
        className="w-full text-left rounded-[var(--radius-lg)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--ring-offset)] cursor-pointer"
      >
        <CardContent className="p-3 flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p
                className="truncate text-sm font-bold text-[var(--text-primary)]"
                title={project.title}
              >
                {project.title}
              </p>
              <p className="truncate text-xs font-mono font-sans! text-[var(--text-muted)]">
                {taskNumber} · {formatDate(project.created_at, lang)}
              </p>
            </div>
            <Badge tone={projectStatusTone(project.status)}>{statusLabel}</Badge>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <Users className="w-3 h-3 shrink-0 text-[var(--text-muted)]" />
            <p className="truncate text-xs text-[var(--text-secondary)]" title={lead}>
              {t("ui.org.project_lead", "Lead")}: {lead}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="flex-1 h-1.5 rounded-[var(--radius-full)] bg-[var(--surface-muted)] overflow-hidden">
              <span
                ref={(node) => {
                  if (node) node.style.setProperty("width", `${progress}%`);
                }}
                data-progress={Math.round(progress)}
                className={cn(
                  "block h-full rounded-[var(--radius-full)]",
                  project.status === "completed"
                    ? "bg-[var(--status-success)]"
                    : progress > 50
                      ? "bg-[var(--status-info)]"
                      : "bg-[var(--status-warning)]",
                )}
              />
            </span>
            <span className="text-xs font-mono font-sans! text-[var(--text-muted)]">
              {formatInt(progress, lang)} %
            </span>
          </div>

          {assignees.length > 0 && (
            <div className="flex flex-wrap items-center gap-1">
              {assignees.slice(0, 3).map((name) => (
                <Badge key={name} tone="neutral">
                  {name}
                </Badge>
              ))}
              {assignees.length > 3 && (
                <Badge tone="neutral">
                  +{assignees.length - 3} {t("ui.org.project_more", "weitere")}
                </Badge>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span className="inline-flex items-center gap-1">
              <ListChecks className="w-3 h-3" />
              {formatInt(project.tasks_completed, lang)}/{formatInt(project.tasks_total, lang)}
            </span>
            <span className="inline-flex items-center gap-1">
              <FolderOpen className="w-3 h-3" />
              {t("ui.org.project_files_count", "{count} Dateien", { count: files })}
            </span>
            <span className="inline-flex items-center gap-1 font-mono font-sans!">
              {formatTokens(project.total_tokens, lang)}
            </span>
            {project.primary_document && (
              <Badge tone={project.has_html_report ? "success" : "info"}>
                {project.has_html_report ? (
                  <FileCheck2 className="w-2.5 h-2.5" />
                ) : (
                  <FileText className="w-2.5 h-2.5" />
                )}
                {t("ui.org.project_report", "Bericht")}
              </Badge>
            )}
            {project.archived && (
              <Badge tone="neutral">{t("ui.ops.filter_archived", "Archiv")}</Badge>
            )}
          </div>

          {project.description && (
            <p className="line-clamp-2 text-xs leading-snug text-[var(--text-muted)] select-text">
              {project.description}
            </p>
          )}

          <div className="flex items-center gap-1 text-xs text-[var(--text-muted)]">
            <MessageSquare className="w-3 h-3" />
            <span className="truncate font-mono font-sans!" title={project.folder}>
              {project.folder || project.id}
            </span>
          </div>
        </CardContent>
      </button>
    </Card>
  );
}
