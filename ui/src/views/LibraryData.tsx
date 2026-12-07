/**
 * LibraryData — füllt die Zentralbibliothek mit echten Daten.
 *
 * Warum: LibraryView.tsx ist ein Capture des ausgeloggten Zustands. Im Original
 * rendert static/js/wissensbibliothek.js die Werk-Tabelle
 * (#library-books-table-body-sub), die Kategorie-Filter
 * (#library-category-filter-container-sub) und den Obsidian-Baum
 * (#vault-tree-container) per innerHTML. Im Markup stehen nur Platzhalter
 * ("Lade Werke...", "Fehler beim Laden des Vaults").
 *
 * Endpunkte (gegen den laufenden Dienst geprüft, Cookie aus
 * scripts/parity/session.json):
 *   GET /api/v1/library/books?          200, {count, books:[{filename,title,rel_path,
 *                                            category,total_pages,ocr_used,is_index,size_bytes}]}
 *   GET /api/v1/library/book-content?rel_path=…   200, {content}
 *   GET /api/views/library/vault/tree   200, {vault_path, tree:[{name,path,type,children}]}
 *   GET /api/views/library/vault/file?path=…      200, {content}
 *
 * AnythingLLM (Port 3001) ist ein Drittanbieter-RAG und wird im Original als
 * <iframe> eingebettet — dieser iframe steht bereits unverändert im Markup und
 * wird hier NICHT ersetzt (dokumentierte Fremdsystem-Ausnahme).
 *
 * Die Komponente wird in LibraryView und in alle drei Unter-Ansichten
 * (AnythingLLM/Erfasser/Obsidian) gemountet, weil der SubStateSwitch die ganze
 * Ansicht austauscht und die Container dadurch neu entstehen.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { scriptLaden } from "@/lib/classicScripts";
import { ensureHost } from "@/views/clearPlaceholder";
import type { VaultNode } from "@/lib/api";

type Status = "idle" | "loading" | "ok" | "error";

/** Sucht einen Capture-Container (Lazy-Mount) und legt einen eigenen Host an. */
function useHost(id: string): HTMLElement | null {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(null);
    const find = () => {
      const el = document.getElementById(id);
      if (!el) return false;
      setHost(ensureHost(el));
      return true;
    };
    if (find()) return;
    const iv = window.setInterval(() => {
      if (find()) window.clearInterval(iv);
    }, 250);
    const to = window.setTimeout(() => window.clearInterval(iv), 8000);
    return () => {
      window.clearInterval(iv);
      window.clearTimeout(to);
    };
  }, [id]);

  return host;
}

function setText(id: string, text: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  if (el.childNodes.length === 0) {
    el.textContent = text;
    return;
  }
  const only = el.childNodes.length === 1 ? el.firstChild : null;
  if (only && only.nodeType === Node.TEXT_NODE) {
    if (only.nodeValue !== text) only.nodeValue = text;
  }
}

function countTree(nodes: VaultNode[]): { files: number; dirs: number } {
  let files = 0;
  let dirs = 0;
  const walk = (items: VaultNode[]) => {
    for (const item of items) {
      if (item.type === "directory") {
        dirs += 1;
        walk(item.children ?? []);
      } else {
        files += 1;
      }
    }
  };
  walk(nodes);
  return { files, dirs };
}

function filterTree(nodes: VaultNode[], needle: string): VaultNode[] {
  if (!needle) return nodes;
  const out: VaultNode[] = [];
  for (const node of nodes) {
    if (node.type === "directory") {
      const kids = filterTree(node.children ?? [], needle);
      if (kids.length > 0) out.push({ ...node, children: kids });
    } else if (node.name.toLowerCase().includes(needle) || node.path.toLowerCase().includes(needle)) {
      out.push(node);
    }
  }
  return out;
}

/* --------------------------- Vault-Baum --------------------------- */

function VaultTree({
  nodes,
  depth,
  expanded,
  onToggle,
  onOpen,
  activePath,
}: {
  nodes: VaultNode[];
  depth: number;
  expanded: Set<string>;
  onToggle: (path: string) => void;
  onOpen: (node: VaultNode) => void;
  activePath: string | null;
}) {
  return (
    <div className={depth === 0 ? "space-y-0.5" : "space-y-0.5"}>
      {nodes.map((node) => {
        const isDir = node.type === "directory";
        const open = expanded.has(node.path);
        if (isDir) {
          return (
            <div key={node.path} className="select-none">
              <button
                type="button"
                onClick={() => onToggle(node.path)}
                className="w-full flex items-center gap-1.5 py-1 px-1.5 rounded text-[var(--foreground)] hover:bg-[var(--secondary)] cursor-pointer transition-colors"
                style={{ paddingLeft: `${6 + depth * 12}px` }}
              >
                <span className="w-3 text-[var(--muted-foreground)]">{open ? "▾" : "▸"}</span>
                <span className="truncate font-semibold text-[11px]">{node.name}</span>
              </button>
              {open && (
                <VaultTree
                  nodes={node.children ?? []}
                  depth={depth + 1}
                  expanded={expanded}
                  onToggle={onToggle}
                  onOpen={onOpen}
                  activePath={activePath}
                />
              )}
            </div>
          );
        }
        const active = activePath === node.path;
        return (
          <button
            key={node.path}
            type="button"
            onClick={() => onOpen(node)}
            className={`w-full text-left flex items-center gap-1.5 py-1 px-1.5 rounded cursor-pointer transition-colors truncate ${
              active
                ? "bg-[var(--secondary)] text-[var(--foreground)] font-semibold"
                : "text-[var(--muted-foreground)] hover:bg-[var(--secondary)]"
            }`}
            style={{ paddingLeft: `${6 + depth * 12 + 14}px` }}
            title={node.path}
          >
            <span className="truncate text-[11px]">{node.name}</span>
          </button>
        );
      })}
    </div>
  );
}

/* --------------------------- Hauptkomponente --------------------------- */

export function LibraryData() {
  const treeHost = useHost("vault-tree-container");

  useEffect(() => {
    let active = true;
    const mountLibraryBooks = () => {
      const tbody = document.getElementById("library-books-table-body-sub") || document.getElementById("library-books-table-body");
      if (!tbody || tbody.dataset.wbMounted === "1") return;
      tbody.dataset.wbMounted = "1";
      void scriptLaden("/static/js/wissensbibliothek.js").then(() => {
        if (!active) return;
        const w = window as Window & { loadLibraryBooksList?: () => Promise<void> | void };
        void w.loadLibraryBooksList?.();
      });
    };
    mountLibraryBooks();
    const obs = new MutationObserver(() => mountLibraryBooks());
    obs.observe(document.body, { childList: true, subtree: true });
    return () => {
      active = false;
      obs.disconnect();
    };
  }, []);

  const [tree, setTree] = useState<VaultNode[] | null>(null);
  const [treeStatus, setTreeStatus] = useState<Status>("idle");
  const [treeError, setTreeError] = useState<string>("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [treeFilter, setTreeFilter] = useState<string>("");
  const [openFile, setOpenFile] = useState<{ name: string; path: string; content: string | null; error: string | null } | null>(null);

  /* ----------------------------- Laden ----------------------------- */

  useEffect(() => {
    let alive = true;
    const ctl = new AbortController();

    (async () => {
      setTreeStatus("loading");
      try {
        const res = await fetch("/api/views/library/vault/tree", { signal: ctl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;
        const nodes: VaultNode[] = Array.isArray(data?.tree) ? data.tree : [];
        setTree(nodes);
        setTreeStatus("ok");
        const counts = countTree(nodes);
        setText("vault-tree-count-label", `${counts.files} Notizen in ${counts.dirs} Ordnern`);
      } catch (e) {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setTreeStatus("error");
        setTreeError(e instanceof Error ? e.message : "Netzwerkfehler");
        setText("vault-tree-count-label", "Fehler");
      }
    })();

    return () => {
      alive = false;
      ctl.abort();
    };
  }, []);

  /* --------------------- Suche / Filter (Capture-Inputs) --------------------- */

  useEffect(() => {
    const input = document.getElementById("vault-tree-search") as HTMLInputElement | null;
    if (!input) return;
    const onInput = () => setTreeFilter((input.value || "").trim().toLowerCase());
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [treeHost]);

  /* ----------------------------- Vault-Datei ----------------------------- */

  const openVaultFile = async (node: VaultNode) => {
    setOpenFile({ name: node.name, path: node.path, content: null, error: null });
    setText("vault-viewer-filename", node.name);
    setText("vault-viewer-path", node.path);
    try {
      const res = await fetch(
        `/api/views/library/vault/file?path=${encodeURIComponent(node.path)}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (typeof data?.content !== "string") throw new Error("Antwort ohne Inhalt");
      setOpenFile((prev) =>
        prev && prev.path === node.path ? { ...prev, content: data.content } : prev,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Netzwerkfehler";
      setOpenFile((prev) => (prev && prev.path === node.path ? { ...prev, error: msg } : prev));
    }
  };

  /* ----------------------------- Ableitungen ----------------------------- */

  const gefilterterBaum = useMemo(
    () => filterTree(tree ?? [], treeFilter),
    [tree, treeFilter],
  );

  const toggleDir = (path: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });

  /* ----------------------------- Render ----------------------------- */

  const portals: Array<{ host: HTMLElement; node: ReactNode }> = [];

  if (treeHost) {
    portals.push({
      host: treeHost,
      node: (
        <div data-vault-tree="">
          {treeStatus === "error" && (
            <div className="text-rose-500 p-2 text-xs font-mono">
              Vault konnte nicht geladen werden ({treeError})
            </div>
          )}
          {treeStatus === "loading" && (
            <div className="text-[var(--muted-foreground)] p-2 text-xs font-mono">
              Lade Vault-Dateien...
            </div>
          )}
          {treeStatus === "ok" && (tree?.length ?? 0) === 0 && (
            <div className="text-[var(--muted-foreground)] p-2 text-xs font-mono">
              Keine Obsidian-Dateien gefunden
            </div>
          )}
          {treeStatus === "ok" && gefilterterBaum.length === 0 && (tree?.length ?? 0) > 0 && (
            <div className="text-[var(--muted-foreground)] p-3 text-xs font-mono italic">
              Keine Notiz für „{treeFilter}“ gefunden
            </div>
          )}
          {gefilterterBaum.length > 0 && (
            <VaultTree
              nodes={gefilterterBaum}
              depth={0}
              expanded={expanded}
              onToggle={toggleDir}
              onOpen={(n) => void openVaultFile(n)}
              activePath={openFile?.path ?? null}
            />
          )}
        </div>
      ),
    });
  }

  return (
    <>
      {portals.map((p) => createPortal(p.node, p.host))}
      {openFile ? <VaultFileSlot file={openFile} /> : null}
    </>
  );
}

/** Zeigt den Notizinhalt im Vault-Viewer; der Host entsteht erst bei Auswahl,
 *  damit der Capture-Hinweis „Wähle eine Notiz..." sichtbar bleibt. */
function VaultFileSlot({
  file,
}: {
  file: { name: string; path: string; content: string | null; error: string | null };
}) {
  const host = useHost("vault-viewer-content");
  if (!host) return null;
  return createPortal(
    <div data-vault-file="">
      {file.error && (
        <div className="text-rose-500">Fehler beim Laden des Inhalts ({file.error})</div>
      )}
      {!file.error && file.content === null && (
        <div className="text-[var(--muted-foreground)]">Lade Inhalt...</div>
      )}
      {file.content !== null && file.content}
    </div>,
    host,
  );
}
