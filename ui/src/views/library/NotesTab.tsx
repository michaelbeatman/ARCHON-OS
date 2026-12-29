import { useEffect, useMemo, useState } from "react";
import { ChevronRight, ChevronsDownUp, ChevronsUpDown, CornerDownLeft, Copy, ExternalLink, FileText, Folder, FolderOpen, MessageSquare, Search } from "lucide-react";
import { Button, EmptyState, Input, MarkdownView, Skeleton, Tabs } from "@/components/ui";
import { ListRow, Pane } from "@/components/ui/Flat";
import { cn } from "@/lib/cn";
import { shortWhen } from "@/lib/messageTime";
import { goTo } from "@/lib/navigate";
import type { VaultNode } from "@/lib/api";
import { libraryApi, type FoundNote } from "./api";
import { GateHint } from "./Feedback";
import type { LibraryVaultController } from "./useLibraryVault";
import { copyToClipboard, isDirectory, isTextFile } from "./shared";
import { NOTE_LINK, areaLabel, linkWikilinks, noteTitle } from "./works";

type Links = { targets: Record<string, string>; backlinks: FoundNote[] };

const asNode = (path: string): VaultNode => ({ path, name: path.split("/").pop() ?? path, type: "file" }) as VaultNode;

function obsidianUri(rel: string): string {
  const vault = localStorage.getItem("archon_obsidian_vault_path") || "";
  if (vault && vault !== "./obsidian_vault") return `obsidian://open?path=${encodeURIComponent(`${vault}/${rel}`)}`;
  return `obsidian://open?file=${encodeURIComponent(rel)}`;
}

function TreeRows({ nodes, depth, open, selected, onToggle, onSelect }: {
  nodes: ReadonlyArray<VaultNode>;
  depth: number;
  open: Set<string>;
  selected: string | null;
  onToggle: (path: string) => void;
  onSelect: (node: VaultNode) => void;
}) {
  return (
    <>
      {nodes.map((node) => {
        const dir = isDirectory(node);
        const isOpen = dir && open.has(node.path);
        const Icon = dir ? (isOpen ? FolderOpen : Folder) : FileText;
        return (
          <div key={node.path}>
            <button
              type="button"
              title={dir || isTextFile(node) ? node.path : `${node.path} · keine Textvorschau`}
              onClick={() => (dir ? onToggle(node.path) : onSelect(node))}
              style={{ paddingLeft: 10 + Math.min(depth, 5) * 18 }}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-[var(--ds-radius-md)] py-1.5 pr-2 text-left text-[13px] hover:bg-[var(--ds-bg-subtle)]",
                selected === node.path && "bg-[var(--ds-bg-subtle)] font-semibold",
                !dir && !isTextFile(node) && "opacity-55",
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", dir ? "text-amber-600" : "text-[var(--ds-text-muted)]")} />
              <span className="min-w-0 flex-1 truncate">{dir ? areaLabel(node.name) : noteTitle(node.name)}</span>
              {dir ? <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{node.children?.length ?? 0}</span> : null}
            </button>
            {isOpen ? <TreeRows nodes={node.children ?? []} depth={depth + 1} open={open} selected={selected} onToggle={onToggle} onSelect={onSelect} /> : null}
          </div>
        );
      })}
    </>
  );
}

export function NotesTab({ vault }: { vault: LibraryVaultController }) {
  const [query, setQuery] = useState("");
  const [list, setList] = useState<"tree" | "recent">("tree");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [found, setFound] = useState<FoundNote[] | null>(null);
  const [links, setLinks] = useState<Links>({ targets: {}, backlinks: [] });
  const [mode, setMode] = useState<"read" | "raw">("read");
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState("");
  const path = vault.selectedPath;
  const content = vault.fileContent?.content ?? "";
  const markdown = vault.selectedName.toLowerCase().endsWith(".md");
  const rendered = useMemo(() => (markdown ? linkWikilinks(content.replace(/^---\n[\s\S]*?\n---\n/, "")) : ""), [content, markdown]);
  const searching = query.trim().length > 1;

  useEffect(() => {
    if (!searching && list !== "recent") return setFound(null);
    const abort = new AbortController();
    setFound(null);
    setFailed("");
    const timer = window.setTimeout(
      () => {
        const request = searching ? libraryApi.search(query.trim(), abort.signal) : libraryApi.recent(abort.signal);
        request.then((data) => setFound(data.results)).catch((error: unknown) => !abort.signal.aborted && setFailed(error instanceof Error ? error.message : "Die Suche hat nicht geklappt."));
      },
      searching ? 300 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query, searching, list]);

  useEffect(() => {
    setMode("read");
    setCopied(false);
    setLinks({ targets: {}, backlinks: [] });
    if (!path) return;
    const abort = new AbortController();
    libraryApi.links(path, abort.signal).then(setLinks).catch(() => undefined);
    return () => abort.abort();
  }, [path]);

  const toggle = (dir: string) =>
    setOpen((previous) => {
      const next = new Set(previous);
      if (!next.delete(dir)) next.add(dir);
      return next;
    });

  const followLink = (event: React.MouseEvent) => {
    const href = (event.target as HTMLElement).closest("a")?.getAttribute("href") ?? "";
    if (!href.startsWith(NOTE_LINK)) return;
    event.preventDefault();
    const target = links.targets[decodeURIComponent(href.slice(NOTE_LINK.length))];
    if (target) void vault.openFile(asNode(target));
    else setFailed("Diese Notiz gibt es im Vault nicht.");
  };

  const toChat = () => {
    const text = [`Notiz: ${noteTitle(vault.selectedName)}`, `Quelle: ${path}`, "", content.slice(0, 12000)].join("\n");
    try {
      sessionStorage.setItem("archon:inbox-analyze-pending", text);
    } catch {
      /* das Ereignis unten reicht, wenn der Chat schon offen ist */
    }
    window.dispatchEvent(new CustomEvent("archon:inbox-to-chat", { detail: { content: text } }));
    goTo("/app/operations?tab=chat");
  };

  const shown = searching || list === "recent";

  return (
    <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_minmax(0,2.3fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <Pane className="flex min-h-[260px] flex-col gap-2 p-3">
        <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Titel oder Inhalt suchen" aria-label="Titel oder Inhalt suchen" leadingIcon={<Search className="h-4 w-4" />} />
        <div className="flex items-center justify-between">
          <Tabs variant="segmented" aria-label="Liste" items={[{ id: "tree", label: "Ordner" }, { id: "recent", label: "Zuletzt" }]} value={list} onChange={setList} />
          {list === "tree" && !searching ? (
            <Button
              variant="ghost"
              size="icon"
              title={open.size ? "Alle zuklappen" : "Alle aufklappen"}
              aria-label={open.size ? "Alle zuklappen" : "Alle aufklappen"}
              onClick={() => setOpen(open.size ? new Set() : new Set(vault.allDirectoryPaths))}
            >
              {open.size ? <ChevronsDownUp className="h-4 w-4" /> : <ChevronsUpDown className="h-4 w-4" />}
            </Button>
          ) : null}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {vault.treeError ? (
            <GateHint error={vault.treeError} />
          ) : shown ? (
            found === null ? (
              failed ? <p className="p-2 text-[13px]">{failed}</p> : <Skeleton className="h-10 w-full" />
            ) : found.length === 0 ? (
              <p className="p-2 text-[13px] text-[var(--ds-text-muted)]">Nichts gefunden.</p>
            ) : (
              found.map((note) => (
                <ListRow
                  key={note.path}
                  selected={note.path === path}
                  title={note.title}
                  sub={searching ? note.snippet : `${areaLabel(note.area) || "Vault"} · ${shortWhen(note.mtime * 1000)}`}
                  onClick={() => void vault.openFile(asNode(note.path))}
                />
              ))
            )
          ) : vault.treeLoading && vault.tree.length === 0 ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <TreeRows nodes={vault.tree} depth={0} open={open} selected={path} onToggle={toggle} onSelect={(node) => void vault.openFile(node)} />
          )}
        </div>
      </Pane>

      <Pane className="flex min-h-[360px] flex-col overflow-hidden">
        {!path ? (
          <EmptyState icon={<FileText className="h-8 w-8" />} title="Keine Notiz ausgewählt" description="Wähle links eine Notiz, um sie hier zu lesen." />
        ) : (
          <>
            <div className="flex shrink-0 flex-wrap items-start justify-between gap-3 px-5 pt-4">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold">{noteTitle(vault.selectedName)}</h2>
                <p className="text-xs text-[var(--ds-text-muted)]" title={path}>
                  {[path.includes("/") ? areaLabel(path.split("/")[0]!) : "Vault", vault.fileContent?.mtime ? `geändert ${shortWhen(vault.fileContent.mtime * 1000)}` : "", vault.fileContent?.truncated ? "gekürzt" : ""].filter(Boolean).join(" · ")}
                </p>
              </div>
              {markdown ? <Tabs variant="segmented" aria-label="Darstellung" items={[{ id: "read", label: "Lesen" }, { id: "raw", label: "Rohtext" }]} value={mode} onChange={setMode} /> : null}
            </div>
            <div className="min-h-0 flex-1 overflow-auto px-5 py-4" onClickCapture={followLink}>
              {vault.fileError ? (
                <GateHint error={vault.fileError} />
              ) : vault.fileLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : mode === "read" && markdown ? (
                <MarkdownView text={rendered} />
              ) : (
                <pre className="select-text whitespace-pre-wrap break-words text-xs leading-relaxed">{content || "(leer)"}</pre>
              )}
              {failed ? <p className="mt-3 text-xs text-[var(--ds-text-muted)]">{failed}</p> : null}
              {links.backlinks.length ? (
                <div className="mt-6">
                  <p className="mb-2 text-[13px] font-semibold">Darauf verweisen</p>
                  {links.backlinks.map((note) => (
                    <button
                      key={note.path}
                      type="button"
                      onClick={() => void vault.openFile(asNode(note.path))}
                      className="mb-1 flex w-full cursor-pointer items-center gap-2 rounded-[var(--ds-radius-md)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-left text-[13px]"
                    >
                      <CornerDownLeft className="h-4 w-4 shrink-0" /> {note.title}
                      <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-[var(--ds-text-muted)]" />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
              <Button variant="secondary" disabled={!content} onClick={() => void copyToClipboard(content).then(setCopied)}>
                <Copy className="h-4 w-4" /> {copied ? "Kopiert" : "Kopieren"}
              </Button>
              <Button variant="secondary" disabled={!content} onClick={toChat}>
                <MessageSquare className="h-4 w-4" /> Im Chat klären
              </Button>
              <span className="ml-auto">
                <Button variant="primary" onClick={() => window.open(obsidianUri(path))}>
                  <ExternalLink className="h-4 w-4" /> In Obsidian öffnen
                </Button>
              </span>
            </div>
          </>
        )}
      </Pane>
    </div>
  );
}
