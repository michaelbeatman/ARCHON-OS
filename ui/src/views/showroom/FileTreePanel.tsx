import { useMemo, useState } from "react";
import { AudioLines, ChevronRight, Code2, FileText, Film, Folder, FolderOpen, Globe, Image, Search } from "lucide-react";
import { EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomFileEntry, ShowroomProject } from "@/lib/api";
import { readableName } from "@/lib/readableName";
import { GateHint } from "./Feedback";
import type { ShowroomController } from "./useShowroom";
import {
  SECTION_ORDER,
  formatBytes,
  isFolderEntry,
  isImageEntry,
  isRunnable,
  isTrashProject,
  matchesTreeQuery,
  projectKey,
  sectionEntries,
  totalFiles,
} from "./shared";

function FileIcon({ entry }: { entry: ShowroomFileEntry }) {
  const ext = (entry.ext ?? "").toLowerCase();
  const Icon = isFolderEntry(entry)
    ? Folder
    : isImageEntry(entry)
      ? Image
      : isRunnable(entry)
        ? Code2
        : /\.(mp3|wav|ogg|m4a)$/.test(ext)
          ? AudioLines
          : /\.(mp4|mov|webm)$/.test(ext)
            ? Film
            : /\.html?$/.test(ext)
              ? Globe
              : FileText;
  return <Icon className="h-4 w-4 shrink-0 text-[var(--ds-text-muted)]" />;
}

function FileRow({ entry, selected, onSelect }: { entry: ShowroomFileEntry; selected: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      disabled={isFolderEntry(entry)}
      onClick={onSelect}
      title={`${entry.name} · ${formatBytes(entry.size)}`}
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-2 rounded-[10px] border-[1.5px] px-2.5 py-1.5 text-left text-[13px] enabled:cursor-pointer enabled:hover:bg-[var(--ds-bg-subtle)] disabled:text-[var(--ds-text-muted)]",
        selected ? "border-[var(--ds-text-primary)] font-medium" : "border-transparent",
      )}
    >
      <FileIcon entry={entry} />
      <span className="min-w-0 truncate">{readableName(entry.name)}</span>
    </button>
  );
}

function ProjectNode({ project, query, controller }: { project: ShowroomProject; query: string; controller: ShowroomController }) {
  const [open, setOpen] = useState(false);
  const groups = useMemo(
    () =>
      [{ id: "root", label: "", entries: project.root_files ?? [] }, ...SECTION_ORDER.map((s) => ({ id: s.id, label: s.label, entries: sectionEntries(project, s.id) }))]
        .map((group) => ({ ...group, entries: group.entries.filter((entry) => matchesTreeQuery(project, entry, query) || matchesTreeQuery(project, null, query)) }))
        .filter((group) => group.entries.length > 0),
    [project, query],
  );
  if (query && !groups.length && !matchesTreeQuery(project, null, query)) return null;

  const expanded = open || Boolean(query);
  const FolderIcon = expanded ? FolderOpen : Folder;
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={expanded}
        title={project.folder || project.id}
        className="flex w-full cursor-pointer items-center gap-2 rounded-[10px] px-1.5 py-2 text-left text-[13.5px] font-medium hover:bg-[var(--ds-bg-subtle)]"
      >
        <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 transition-transform", expanded && "rotate-90")} />
        <FolderIcon className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 truncate">{readableName(project.folder || project.title || project.id)}</span>
        <span className="text-xs text-[var(--ds-text-muted)]">{totalFiles(project)}</span>
      </button>
      {expanded ? (
        <div className="pb-1 pl-6">
          {groups.map((group) => (
            <div key={group.id}>
              {group.label ? <p className="px-2.5 pt-1.5 pb-0.5 text-xs text-[var(--ds-text-muted)]">{group.label}</p> : null}
              {group.entries.map((entry) => (
                <FileRow key={entry.path} entry={entry} selected={controller.selectedPath === entry.path} onSelect={() => void controller.openFile(entry)} />
              ))}
            </div>
          ))}
          {!groups.length ? <p className="px-2.5 py-1 text-xs text-[var(--ds-text-muted)]">Noch keine Dateien</p> : null}
        </div>
      ) : null}
    </div>
  );
}

/** Linke Spalte im Explorer: Projekte als Ordner, Dateien mit lesbaren Namen. */
export function FileTreePanel({ controller }: { controller: ShowroomController }) {
  const [query, setQuery] = useState("");
  const projects = controller.projects.filter((project) => !isTrashProject(project));
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Dateien und Projekte suchen"
        aria-label="Dateien und Projekte suchen"
        leadingIcon={<Search className="h-4 w-4" />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto pr-1">
        {controller.treeError ? (
          <GateHint error={controller.treeError} />
        ) : controller.treeLoading && projects.length === 0 ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4].map((row) => (
              <Skeleton key={row} className="h-8 w-full" />
            ))}
          </div>
        ) : projects.length === 0 ? (
          <EmptyState title="Noch keine Projekte" description="Sobald ein Agent etwas abliefert, liegt es hier." />
        ) : (
          projects.map((project) => <ProjectNode key={projectKey(project)} project={project} query={query.trim()} controller={controller} />)
        )}
      </div>
    </div>
  );
}
