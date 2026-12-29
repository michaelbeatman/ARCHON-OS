import { useEffect, useMemo, useState } from "react";
import {
  ChevronRight,
  ChevronsDown,
  ChevronsUp,
  Copy,
  FileQuestion,
  FileText,
  Folder,
  FolderOpen,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MarkdownView } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { GateHint, LibraryBanner } from "./Feedback";
import type { LibraryVaultController } from "./useLibraryVault";
import {
  type FilteredNode,
  type TFn,
  copyToClipboard,
  extensionTone,
  fileExtensionLabel,
  filterTree,
  formatBytes,
  formatTimestamp,
  isDirectory,
  isTextFile,
  truncate,
} from "./shared";

type ViewMode = "rendered" | "raw";

export function VaultExplorerPanel({
  controller,
  t,
}: {
  controller: LibraryVaultController;
  t: TFn;
}) {
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [mode, setMode] = useState<ViewMode>("rendered");
  const [copied, setCopied] = useState(false);

  const filtered = useMemo(() => filterTree(controller.tree, query), [controller.tree, query]);
  const searching = query.trim().length > 0;

  /* Markdown files start in the rendered view; everything else is raw text. */
  const selectedIsMarkdown = controller.selectedName.toLowerCase().endsWith(".md");
  useEffect(() => {
    setMode("rendered");
  }, [controller.selectedPath]);

  const toggleDir = (path: string) => {
    setExpanded((previous) => {
      const next = new Set(previous);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const expandAll = () => setExpanded(new Set(controller.allDirectoryPaths));
  const collapseAll = () => setExpanded(new Set());

  const content = controller.fileContent?.content ?? "";
  const blocks = useMemo(
    () => (selectedIsMarkdown && content ? parseMarkdownBlocks(content) : []),
    [content, selectedIsMarkdown],
  );

  const copy = async () => {
    const ok = await copyToClipboard(content);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid min-h-0 flex-1 gap-2 md:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      {/* tree column */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-2.5">
        <div className="flex shrink-0 items-center justify-between gap-1 border-b border-[var(--border-subtle)] pb-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
            <h2 className="truncate font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)] mt-2 h-6 text-[18px]/[24px] light:text-[var(--ds-label)]">
              {t("view.library.tree_title", "Dateien & Notizen")}
            </h2>
          </div>
          <div className="flex shrink-0 items-center gap-0.5">
            <Button
              variant="ghost"
              size="icon"
              onClick={expandAll}
              title={t("view.library.title_expand_all", "Alle aufklappen")}
            >
              <ChevronsDown className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={collapseAll}
              title={t("view.library.title_collapse_all", "Alle zuklappen")}
            >
              <ChevronsUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void controller.reloadTree(true)}
              disabled={controller.treeLoading}
              title={t("view.library.title_rescan", "Vault frisch vom Dateisystem scannen")}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", controller.treeLoading && "animate-spin")}
              />
            </Button>
          </div>
        </div>

        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("view.library.ph_tree_search", "Notiz filtern…")}
          aria-label={t("view.library.ph_tree_search", "Notiz filtern…")}
          leadingIcon={<Search className="h-3.5 w-3.5" />}
          className="h-7 shrink-0 text-xs"
        />

        <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
          {controller.treeError ? (
            <GateHint error={controller.treeError} />
          ) : controller.treeLoading && controller.tree.length === 0 ? (
            <div className="space-y-1">
              {[0, 1, 2, 3, 4, 5, 6].map((row) => (
                <Skeleton key={row} className="h-5 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-1.5 py-3 text-center font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
              {searching
                ? `Keine Notiz für „${truncate(query, 30)}“ gefunden.`
                : "Der Vault ist leer."}
            </p>
          ) : (
            <div className="pb-2">
              <TreeNodeList
                nodes={filtered}
                depth={0}
                expanded={expanded}
                searching={searching}
                selectedPath={controller.selectedPath}
                onToggle={toggleDir}
                onSelect={(node) => void controller.openFile(node)}
              />
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-between gap-1 border-t border-[var(--border-subtle)] pt-1.5 font-mono font-sans! text-xs text-[var(--text-muted)]">
          <span className="truncate">
            {controller.treeCached ? "Cache" : "Live"}
            {controller.treeSource ? ` · ${controller.treeSource}` : ""}
          </span>
          <span className="shrink-0">{t("view.library.tree_footer", "Obsidian Vault")}</span>
        </div>
      </div>

      {/* reader column */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
          <div className="min-w-0">
            <p className="truncate font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
              {controller.selectedName || "Keine Datei ausgewählt"}
            </p>
            <p className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
              {controller.selectedPath ??
                (truncate(controller.vaultPath, 60) || "—")}
              {controller.fileContent?.truncated ? " · gekürzt" : ""}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {selectedIsMarkdown && controller.selectedPath && (
              <div className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-0.5">
                {(["rendered", "raw"] as ViewMode[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setMode(option)}
                    aria-pressed={mode === option}
                    className={cn(
                      "cursor-pointer rounded-[var(--radius-xs)] px-2 py-0.5 font-mono font-sans! text-xs transition-colors",
                      mode === option
                        ? "bg-[var(--surface-card)] font-bold text-[var(--text-primary)]"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                    )}
                  >
                    {option === "rendered"
                      ? t("view.library.subtab_md_rendered", "Formatiert")
                      : t("view.library.subtab_md_raw", "Quelltext")}
                  </button>
                ))}
              </div>
            )}
            <Button
              variant="secondary"
              size="icon"
              onClick={() => void copy()}
              disabled={!content}
              title="Inhalt in Zwischenablage kopieren"
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        {copied && <LibraryBanner tone="success">Inhalt kopiert.</LibraryBanner>}

        <div className="min-h-0 flex-1 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
          {!controller.selectedPath ? (
            <EmptyState
              icon={<FileText className="h-8 w-8" />}
              title="Keine Notiz ausgewählt"
              description="Wähle links eine Notiz aus dem Vault, um sie hier zu lesen."
            />
          ) : controller.fileError ? (
            <GateHint error={controller.fileError} />
          ) : controller.fileLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ) : mode === "rendered" && selectedIsMarkdown ? (
            <MarkdownView blocks={blocks} />
          ) : (
            <pre className="select-text whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-primary)]">
              {content || "(leer)"}
            </pre>
          )}
        </div>

        {controller.fileContent && (
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-1.5 font-mono font-sans! text-xs text-[var(--text-muted)]">
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {content.length} Zeichen
            </Badge>
            <span>{formatTimestamp(controller.fileContent.mtime)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* recursive tree                                                      */
/* ------------------------------------------------------------------ */

function TreeNodeList({
  nodes,
  depth,
  expanded,
  searching,
  selectedPath,
  onToggle,
  onSelect,
}: {
  nodes: ReadonlyArray<FilteredNode>;
  depth: number;
  expanded: Set<string>;
  searching: boolean;
  selectedPath: string | null;
  onToggle: (path: string) => void;
  onSelect: (node: FilteredNode) => void;
}) {
  return (
    <div className={cn("space-y-0.5", depth > 0 && "border-l border-[var(--border-subtle)]", depth > 0 && (depth <= 3 ? "ml-2.5 pl-2" : "ml-0.5 pl-1"))}>
      {nodes.map((node) => (
        <TreeRow
          key={node.path}
          node={node}
          depth={depth}
          expanded={expanded}
          searching={searching}
          selectedPath={selectedPath}
          onToggle={onToggle}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

function TreeRow({
  node,
  depth,
  expanded,
  searching,
  selectedPath,
  onToggle,
  onSelect,
}: {
  node: FilteredNode;
  depth: number;
  expanded: Set<string>;
  searching: boolean;
  selectedPath: string | null;
  onToggle: (path: string) => void;
  onSelect: (node: FilteredNode) => void;
}) {
  const dir = isDirectory(node);
  const children = node.children ?? [];
  const isOpen = searching || node.forceOpen ? true : expanded.has(node.path);
  const readable = isTextFile(node);

  if (dir) {
    return (
      <div>
        <button
          type="button"
          onClick={() => onToggle(node.path)}
          title={node.path}
          className="flex w-full cursor-pointer items-center gap-1 rounded-[var(--radius-xs)] px-1 py-0.5 text-left text-[var(--text-secondary)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]"
        >
          <ChevronRight
            className={cn(
              "h-3 w-3 shrink-0 text-[var(--text-muted)] transition-transform",
              isOpen && "rotate-90",
            )}
          />
          {isOpen ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
          )}
          <span className="min-w-0 truncate font-mono font-sans! text-xs font-semibold">{node.name}</span>
          <span className="ml-auto shrink-0 pl-1 font-mono font-sans! text-xs text-[var(--text-muted)]">
            {children.length}
          </span>
        </button>
        {isOpen &&
          (children.length > 0 ? (
            <TreeNodeList
              nodes={children}
              depth={depth + 1}
              expanded={expanded}
              searching={searching}
              selectedPath={selectedPath}
              onToggle={onToggle}
              onSelect={onSelect}
            />
          ) : (
            <p className="ml-4 py-0.5 font-mono font-sans! text-xs italic text-[var(--text-muted)]">
              Leer
            </p>
          ))}
      </div>
    );
  }

  const active = selectedPath === node.path;
  return (
    <button
      type="button"
      onClick={() => onSelect(node)}
      title={readable ? node.path : `${node.path} · Binärformat, keine Textvorschau`}
      className={cn(
        "flex w-full items-center gap-1 rounded-[var(--radius-xs)] px-1 py-0.5 text-left transition-colors",
        active
          ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]"
          : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]",
        !readable && "opacity-60",
      )}
    >
      {readable ? (
        <FileText className="h-3 w-3 shrink-0" />
      ) : (
        <FileQuestion className="h-3 w-3 shrink-0" />
      )}
      <span className="min-w-0 truncate font-mono font-sans! text-xs">{node.name}</span>
      <span className="ml-auto flex shrink-0 items-center gap-1 pl-1">
        {node.size !== undefined && (
          <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
            {formatBytes(node.size)}
          </span>
        )}
        <Badge tone={extensionTone(node)} className="font-mono font-sans! text-xs leading-none">
          {fileExtensionLabel(node)}
        </Badge>
      </span>
    </button>
  );
}
