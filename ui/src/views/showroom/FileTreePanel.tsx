import { useMemo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
  Trash2,
} from "lucide-react";
import { Badge, Button, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomFileEntry, ShowroomProject, ShowroomSection } from "@/lib/api";
import { GateHint, ShowroomBanner } from "./Feedback";
import type { ShowroomController } from "./useShowroom";
import {
  SECTION_ORDER,
  type TFn,
  extBadge,
  formatBytes,
  isFolderEntry,
  isProtectedProject,
  isTrashProject,
  matchesTreeQuery,
  projectKey,
  sectionEntries,
  totalFiles,
} from "./shared";

interface TreeRowProps {
  entry: ShowroomFileEntry;
  selected: boolean;
  onSelect: () => void;
}

function FileRow({ entry, selected, onSelect }: TreeRowProps) {
  const folder = isFolderEntry(entry);
  const badge = extBadge(entry);
  return (
    <button
      type="button"
      disabled={folder}
      onClick={onSelect}
      title={entry.path}
      className={cn(
        "flex w-full items-center justify-between gap-1.5 rounded-[var(--radius-xs)] px-1.5 py-1 text-left text-xs transition-colors",
        folder
          ? "cursor-default text-[var(--text-muted)]"
          : "cursor-pointer text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]",
        selected && "bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]",
      )}
    >
      <span className="flex min-w-0 items-center gap-1.5">
        <span className="truncate font-mono font-sans!">{entry.name}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1">
        <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
          {formatBytes(entry.size)}
        </span>
        <Badge tone={badge.tone} className="font-mono font-sans! text-xs">
          {badge.label}
        </Badge>
      </span>
    </button>
  );
}

function ProjectNode({
  project,
  query,
  selectedPath,
  onSelectFile,
}: {
  project: ShowroomProject;
  query: string;
  selectedPath: string | null;
  onSelectFile: (entry: ShowroomFileEntry) => void;
}) {
  const [open, setOpen] = useState(false);
  const trash = isTrashProject(project);
  const protectedProject = isProtectedProject(project);
  const files = totalFiles(project);

  const visibleSections = useMemo(
    () =>
      SECTION_ORDER.map((section) => ({
        meta: section,
        entries: sectionEntries(project, section.id as ShowroomSection).filter((entry) =>
          matchesTreeQuery(project, entry, query),
        ),
      })).filter((row) => row.entries.length > 0),
    [project, query],
  );

  const rootFiles = useMemo(
    () => (project.root_files ?? []).filter((entry) => matchesTreeQuery(project, entry, query)),
    [project, query],
  );

  if (query && !matchesTreeQuery(project, null, query) && visibleSections.length === 0 && rootFiles.length === 0) {
    return null;
  }

  const expanded = open || Boolean(query);

  return (
    <div className="mb-0.5 rounded-[var(--radius-sm)] border border-transparent transition-colors hover:border-[var(--border-subtle)]">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={expanded}
        className="flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[var(--radius-xs)] p-1.5 text-left transition-colors hover:bg-[var(--surface-muted)]"
      >
        <span className="flex min-w-0 items-center gap-1.5">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          )}
          {expanded ? (
            <FolderOpen
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                trash ? "text-[var(--text-muted)]" : "text-[var(--status-warning)]",
              )}
            />
          ) : (
            <Folder
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                trash ? "text-[var(--text-muted)]" : "text-[var(--status-warning)]",
              )}
            />
          )}
          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
            {project.title || project.id}
          </span>
          {trash && (
            <Badge tone="danger" className="shrink-0 text-xs">
              <Trash2 className="mr-0.5 h-2.5 w-2.5" />
              Papierkorb
            </Badge>
          )}
          {protectedProject && !trash && (
            <Badge tone="neutral" className="shrink-0 text-xs">
              geschützt
            </Badge>
          )}
        </span>
        <Badge tone="neutral" className="shrink-0 font-mono font-sans! text-xs">
          {files}
        </Badge>
      </button>

      {expanded && (
        <div className="ml-3 space-y-1 border-l border-[var(--border-subtle)] pb-1 pl-1.5">
          {rootFiles.length > 0 && (
            <div className="space-y-0.5">
              {rootFiles.map((entry) => (
                <FileRow
                  key={entry.path}
                  entry={entry}
                  selected={selectedPath === entry.path}
                  onSelect={() => onSelectFile(entry)}
                />
              ))}
            </div>
          )}

          {visibleSections.map(({ meta, entries }) => (
            <div key={meta.id} className="space-y-0.5">
              <p className="px-1.5 pt-0.5 font-mono font-sans! text-xs uppercase tracking-wide text-[var(--text-muted)]">
                {meta.folder}
              </p>
              {entries.map((entry) => (
                <FileRow
                  key={entry.path}
                  entry={entry}
                  selected={selectedPath === entry.path}
                  onSelect={() => onSelectFile(entry)}
                />
              ))}
            </div>
          ))}

          {rootFiles.length === 0 && visibleSections.length === 0 && (
            <p className="px-1.5 py-1 text-xs text-[var(--text-muted)]">
              Keine Treffer in diesem Projekt.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function FileTreePanel({
  controller,
  t,
}: {
  controller: ShowroomController;
  t: TFn;
}) {
  const [query, setQuery] = useState("");
  const projects = controller.projects;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-2.5">
      <div className="flex shrink-0 items-center justify-between gap-1 -mt-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--status-success)]" />
          <h2 className="truncate font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)] mt-2 h-6 w-[88px] text-[18px]/[24px] light:text-[var(--ds-label)]">
            {t("view.showroom.tree_title", "Projekt-Explorer")}
          </h2>
        </div>
        <Badge tone="success" className="shrink-0 font-mono font-sans! text-xs">
          {projects.length}
        </Badge>
      </div>

      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={t("view.showroom.ph_tree_search", "Dateien oder Projekte suchen…")}
        aria-label={t("view.showroom.ph_tree_search", "Dateien oder Projekte suchen…")}
        className="h-7 shrink-0 text-xs"
        leadingIcon={<Search className="h-3 w-3" />}
      />

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
        {controller.treeError ? (
          <GateHint error={controller.treeError} />
        ) : controller.treeLoading && projects.length === 0 ? (
          <div className="space-y-1.5">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-6 w-full" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <p className="px-1.5 py-3 text-center font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
            Keine Projekte unter <span className="font-semibold">01_PROJEKTE</span> gefunden.
          </p>
        ) : (
          projects.map((project) => (
            <ProjectNode
              key={projectKey(project)}
              project={project}
              query={query}
              selectedPath={controller.selectedPath}
              onSelectFile={(entry) => void controller.openFile(entry)}
            />
          ))
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-[var(--border-subtle)] pt-1.5 -mt-2">
        <Button
          variant="secondary"
          size="xs"
          onClick={() => void controller.reloadTree()}
          disabled={controller.treeLoading}
          title={t("view.showroom.title_refresh", "Projekt-Explorer aktualisieren")}
        >
          <RefreshCw
            className={cn("mr-1 h-3 w-3", controller.treeLoading && "animate-spin")}
          />
          {t("view.showroom.action_sync", "Sync")}
        </Button>
        <span className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
          {controller.treeCached ? "01_PROJEKTE · Cache" : "01_PROJEKTE"}
        </span>
      </div>

      {controller.notice && controller.notice.tone !== "success" && (
        <ShowroomBanner tone={controller.notice.tone} onDismiss={controller.clearNotice}>
          {controller.notice.message}
        </ShowroomBanner>
      )}
    </div>
  );
}
