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
import { ensureHost } from "@/views/clearPlaceholder";
import type { LibraryBookEntry, VaultNode } from "@/lib/api";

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

/**
 * Tabellenkörper braucht einen echten <tbody> als Geschwister — ein <div>-Host
 * würde das Tabellenlayout zerlegen. Der Original-tbody bleibt verborgen.
 */
function useTbodyHost(id: string): HTMLTableSectionElement | null {
  const [host, setHost] = useState<HTMLTableSectionElement | null>(null);

  useEffect(() => {
    setHost(null);
    const find = () => {
      const el = document.getElementById(id);
      if (!el || el.tagName !== "TBODY") return false;
      const hostId = `${id}-host`;
      let tbody = document.getElementById(hostId) as HTMLTableSectionElement | null;
      if (!tbody) {
        tbody = document.createElement("tbody");
        tbody.id = hostId;
        tbody.setAttribute("data-archon-host", id);
        el.parentElement?.insertBefore(tbody, el.nextSibling);
      }
      (el as HTMLElement).style.display = "none";
      setHost(tbody);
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

/**
 * Text eines Capture-Elements nachziehen. Schreibt in den vorhandenen
 * Textknoten statt in `textContent` — Ersetzen würde den Knoten zerstören,
 * den React beim Unmount entfernen will.
 */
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

function categoryLabel(cat: string): string {
  const c = (cat || "").toLowerCase();
  if (c.includes("cannabis") || c.includes("hanf")) return "🌿 Cannabis & Agrar";
  if (c.includes("betriebswirtschaft") || c.includes("finanz")) return "💼 BWL & Finanzen";
  if (c.includes("projektmanagement") || c.includes("scrum")) return "📋 Projektmanagement";
  if (c.includes("immo") || c.includes("modul")) return "🏗️ Immo & Modulbau";
  if (c.includes("recht") || c.includes("steuer") || c.includes("gesetz")) return "⚖️ Recht & Steuern";
  if (c.includes("strategie") || c.includes("markt")) return "📈 Strategie";
  if (c.includes("tech") || c.includes("software")) return "💻 Tech & KI";
  if (c.includes("notebook")) return "✨ Synthesen";
  return cat || "Ohne Kategorie";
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
  const tbodyHost = useTbodyHost("library-books-table-body-sub");
  const filterHost = useHost("library-category-filter-container-sub");
  const treeHost = useHost("vault-tree-container");

  const [books, setBooks] = useState<LibraryBookEntry[] | null>(null);
  const [booksStatus, setBooksStatus] = useState<Status>("idle");
  const [booksError, setBooksError] = useState<string>("");
  const [cat, setCat] = useState<string>("ALL");
  const [search, setSearch] = useState<string>("");
  const [preview, setPreview] = useState<{ relPath: string; content: string | null; error: string | null } | null>(null);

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
      setBooksStatus("loading");
      try {
        const res = await fetch("/api/v1/library/books", { signal: ctl.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!alive) return;
        setBooks(Array.isArray(data?.books) ? data.books : []);
        setBooksStatus("ok");
      } catch (e) {
        if (!alive || (e instanceof DOMException && e.name === "AbortError")) return;
        setBooksStatus("error");
        setBooksError(e instanceof Error ? e.message : "Netzwerkfehler");
      }
    })();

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
    const input = document.getElementById("library-search-input-sub") as HTMLInputElement | null;
    if (!input) return;
    const onInput = () => setSearch(input.value || "");
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [tbodyHost]);

  useEffect(() => {
    const input = document.getElementById("vault-tree-search") as HTMLInputElement | null;
    if (!input) return;
    const onInput = () => setTreeFilter((input.value || "").trim().toLowerCase());
    input.addEventListener("input", onInput);
    return () => input.removeEventListener("input", onInput);
  }, [treeHost]);

  /* ----------------------------- Zähler ----------------------------- */

  useEffect(() => {
    if (booksStatus !== "ok" || !books) return;
    setText("lib-hub-books-count-sub", `${books.length} Dokumente & Werke`);
  }, [books, booksStatus]);

  const categories = useMemo<Array<{ cat: string; count: number }>>(() => {
    const map = new Map<string, number>();
    (books ?? []).forEach((b) => {
      const key = b.category || "04_Allgemein";
      map.set(key, (map.get(key) ?? 0) + 1);
    });
    return [...map.entries()]
      .map(([c, count]) => ({ cat: c, count }))
      .sort((a, b) => a.cat.localeCompare(b.cat));
  }, [books]);

  /* ----------------------------- Werk-Vorschau ----------------------------- */

  const openPreview = async (book: LibraryBookEntry) => {
    setPreview({ relPath: book.rel_path, content: null, error: null });
    try {
      const res = await fetch(
        `/api/v1/library/book-content?rel_path=${encodeURIComponent(book.rel_path)}`,
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (typeof data?.content !== "string") throw new Error("Antwort ohne Inhalt");
      setPreview((prev) =>
        prev && prev.relPath === book.rel_path ? { ...prev, content: data.content } : prev,
      );
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Netzwerkfehler";
      setPreview((prev) => (prev && prev.relPath === book.rel_path ? { ...prev, error: msg } : prev));
    }
  };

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

  const sichtbareBuecher = (books ?? []).filter((b) => {
    if (cat !== "ALL" && (b.category || "04_Allgemein") !== cat) return false;
    const q = search.toLowerCase().trim();
    if (!q) return true;
    return (
      b.title.toLowerCase().includes(q) ||
      b.filename.toLowerCase().includes(q) ||
      b.rel_path.toLowerCase().includes(q) ||
      b.category.toLowerCase().includes(q)
    );
  });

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

  if (tbodyHost) {
    portals.push({
      host: tbodyHost,
      node: (
        <>
          {booksStatus === "error" && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-xs text-rose-400">
                Bibliothek konnte nicht geladen werden ({booksError})
              </td>
            </tr>
          )}
          {booksStatus === "loading" && (
            <tr>
              <td colSpan={5} className="py-6 text-center text-xs text-[var(--muted-foreground)]">
                Lade Werke...
              </td>
            </tr>
          )}
          {booksStatus === "ok" && sichtbareBuecher.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-xs text-[var(--muted-foreground)]">
                Keine Dokumente in dieser Kategorie gefunden.
              </td>
            </tr>
          )}
          {sichtbareBuecher.map((b) => {
            const pages = b.total_pages || 1;
            const sizeKb = Math.round((b.size_bytes || 0) / 1024);
            return (
              <tr key={b.rel_path} className="hover:bg-[var(--secondary)] transition-colors">
                <td className="py-3 px-3">
                  <div className="font-bold text-xs flex items-center gap-2 text-[var(--foreground)]">
                    <span className="shrink-0">{b.is_index ? "📖" : "📄"}</span>
                    <span className="truncate max-w-[280px]" title={b.title}>
                      {b.title}
                    </span>
                  </div>
                  <div className="text-[10px] text-[var(--muted-foreground)] font-mono mt-0.5 truncate max-w-[280px]">
                    {b.filename}
                  </div>
                </td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded text-[10px] bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] font-mono">
                    {categoryLabel(b.category)}
                  </span>
                </td>
                <td className="py-3 px-3 text-[var(--muted-foreground)] text-xs">
                  {pages} Seite(n) <span className="text-[10px] opacity-70">({sizeKb} KB)</span>
                </td>
                <td className="py-3 px-3">
                  <span className="px-2 py-0.5 rounded bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] text-[10px] font-bold inline-flex items-center gap-1 w-max">
                    {b.ocr_used ? "OCR Scan" : "Markdown"}
                  </span>
                </td>
                <td className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => void openPreview(b)}
                    className="px-2.5 py-1 rounded-lg bg-[var(--secondary)] hover:bg-[var(--border)] text-[var(--foreground)] text-xs font-medium border border-[var(--border)] transition inline-flex items-center gap-1 cursor-pointer"
                  >
                    {preview?.relPath === b.rel_path ? "Schließen" : "Vorschau"}
                  </button>
                </td>
              </tr>
            );
          })}
          {preview && (
            <tr>
              <td colSpan={5} className="p-0">
                <div className="m-2 p-3 rounded-xl border border-[var(--border)] bg-[var(--background)] text-xs font-mono whitespace-pre-wrap break-words max-h-80 overflow-y-auto">
                  <div className="text-[10px] text-[var(--muted-foreground)] mb-1">
                    {preview.relPath}
                  </div>
                  {preview.error && (
                    <div className="text-rose-500">
                      Dokument konnte nicht geladen werden ({preview.error})
                    </div>
                  )}
                  {!preview.error && preview.content === null && (
                    <div className="text-[var(--muted-foreground)]">Lade Dokumentinhalt...</div>
                  )}
                  {preview.content !== null && preview.content}
                </div>
              </td>
            </tr>
          )}
        </>
      ),
    });
  }

  if (filterHost) {
    portals.push({
      host: filterHost,
      node: (
        <div data-library-filters="" className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => setCat("ALL")}
            className={`lib-filter-btn px-2.5 py-0.5 rounded-full transition cursor-pointer ${
              cat === "ALL"
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold"
                : "bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:opacity-80"
            }`}
          >
            Alle ({books?.length ?? 0})
          </button>
          {categories.map((c) => (
            <button
              key={c.cat}
              type="button"
              onClick={() => setCat(c.cat)}
              className={`lib-filter-btn px-2.5 py-0.5 rounded-full transition cursor-pointer flex items-center gap-1 ${
                cat === c.cat
                  ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900 font-bold"
                  : "bg-[var(--secondary)] text-[var(--foreground)] border border-[var(--border)] hover:opacity-80"
              }`}
            >
              <span>{categoryLabel(c.cat)}</span>
              <span className="opacity-75">({c.count})</span>
            </button>
          ))}
          {booksStatus === "error" && (
            <span className="text-rose-500 text-[10px] font-mono px-2">
              Kategorien nicht verfügbar
            </span>
          )}
        </div>
      ),
    });
  }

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
