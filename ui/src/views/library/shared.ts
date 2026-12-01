import type { BadgeTone } from "@/components/ui";
import type { LibraryBookEntry, VaultNode } from "@/lib/api";

/** `t(key, fallback?, params?)` signature shared by every panel. */
export type TFn = (
  key: string,
  fallback?: string,
  params?: Record<string, string | number>,
) => string;

export type LibraryTab = "vault" | "books" | "memory";

export const SUB_TABS: ReadonlyArray<{
  id: LibraryTab;
  labelKey: string;
  labelFallback: string;
}> = [
  // Existing keys from static/locales/*.json (`view.library.*`).
  { id: "vault", labelKey: "view.library.tab_vault", labelFallback: "Obsidian" },
  { id: "books", labelKey: "view.library.tab_erfasser", labelFallback: "Erfasser" },
  // No locale key exists for the memory tab — the fallback is the label.
  { id: "memory", labelKey: "view.library.subtab_memory", labelFallback: "Memory" },
];

export const TREE_TIMEOUT_MS = 45_000;
export const FILE_TIMEOUT_MS = 30_000;
export const BOOKS_TIMEOUT_MS = 30_000;
export const ACTION_TIMEOUT_MS = 30_000;
/** RAG ingest runs a full document pipeline server-side — allow it real time. */
export const INGEST_TIMEOUT_MS = 300_000;
export const UPLOAD_TIMEOUT_MS = 180_000;

/** Mirrors `_build_vault_tree_fast()` max_depth — shown as a hint in the tree. */
export const VAULT_MAX_DEPTH = 4;

/** Accepted upload types, matching the legacy `accept` attribute. */
export const UPLOAD_ACCEPT = ".pdf,.docx,.doc,.txt,.md,.epub";

/** Category preselects from the legacy dropzone (values are real vault folders). */
export const UPLOAD_CATEGORIES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "auto", label: "🤖 Automatisch erkennen" },
  { value: "06_Cannabis_Wirtschaft_Medizin", label: "🌿 06_Cannabis_Wirtschaft_Medizin" },
  { value: "07_Betriebswirtschaft_Finanzen", label: "💼 07_Betriebswirtschaft_Finanzen" },
  {
    value: "08_Projektmanagement_Organisation",
    label: "📋 08_Projektmanagement_Organisation",
  },
  { value: "01_Immobilien_Modulbau", label: "🏗️ 01_Immobilien_Modulbau" },
  { value: "02_Recht_Steuern", label: "⚖️ 02_Recht_Steuern" },
  { value: "03_Strategie_Markt", label: "📈 03_Strategie_Markt" },
  { value: "09_Tech_Software_KI", label: "💻 09_Tech_Software_KI" },
  { value: "10_Medizin_Gesundheit", label: "🩺 10_Medizin_Gesundheit" },
  { value: "04_Allgemein", label: "📚 04_Allgemein" },
];

/* ------------------------------------------------------------------ */
/* tree helpers                                                        */
/* ------------------------------------------------------------------ */

export function isDirectory(node: VaultNode): boolean {
  return node.type === "directory";
}

/** Files the backend can serve as text (`/vault/file` reads utf-8). */
const TEXT_EXTENSIONS = new Set([".md", ".txt", ".canvas", ".json"]);

export function isTextFile(node: VaultNode): boolean {
  if (isDirectory(node)) return false;
  return TEXT_EXTENSIONS.has((node.extension ?? "").toLowerCase());
}

export function isMarkdownFile(node: VaultNode): boolean {
  return (node.extension ?? "").toLowerCase() === ".md";
}

export function countFiles(nodes: ReadonlyArray<VaultNode>): number {
  let total = 0;
  for (const node of nodes) {
    if (isDirectory(node)) total += countFiles(node.children ?? []);
    else total += 1;
  }
  return total;
}

/**
 * Filters the tree like the legacy `filterNode()`: a directory survives when its
 * own name matches (then all children are kept) or when any descendant matches
 * (then only the matching branches are kept). Matching directories are flagged
 * with `forceOpen` so the result is visible without manual expansion.
 */
export interface FilteredNode extends VaultNode {
  forceOpen?: boolean;
}

export function filterTree(
  nodes: ReadonlyArray<VaultNode>,
  query: string,
): FilteredNode[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return nodes.map((node) => ({ ...node }));

  const walk = (node: VaultNode): FilteredNode | null => {
    if (isDirectory(node)) {
      const children = node.children ?? [];
      const matchedChildren: FilteredNode[] = [];
      for (const child of children) {
        const result = walk(child);
        if (result) matchedChildren.push(result);
      }
      const selfMatch = node.name.toLowerCase().includes(needle);
      if (selfMatch) return { ...node, forceOpen: true };
      if (matchedChildren.length > 0) {
        return { ...node, children: matchedChildren, forceOpen: true };
      }
      return null;
    }
    const hit =
      node.name.toLowerCase().includes(needle) ||
      (node.path ?? "").toLowerCase().includes(needle);
    return hit ? { ...node } : null;
  };

  const result: FilteredNode[] = [];
  for (const node of nodes) {
    const filtered = walk(node);
    if (filtered) result.push(filtered);
  }
  return result;
}

/** Collects every directory path — used for "expand all" / "collapse all". */
export function collectDirectoryPaths(
  nodes: ReadonlyArray<VaultNode>,
  into: Set<string> = new Set(),
): Set<string> {
  for (const node of nodes) {
    if (isDirectory(node)) {
      into.add(node.path);
      collectDirectoryPaths(node.children ?? [], into);
    }
  }
  return into;
}

/* ------------------------------------------------------------------ */
/* formatting helpers                                                  */
/* ------------------------------------------------------------------ */

export function formatBytes(bytes: number | undefined): string {
  if (bytes === undefined || bytes === null || Number.isNaN(bytes)) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unit]}`;
}

export function formatTimestamp(mtime: number | undefined): string {
  if (!mtime) return "—";
  const date = new Date(mtime * 1000);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1))}…`;
}

/** Badge tone for a file extension — purely presentational. */
export function extensionTone(node: VaultNode): BadgeTone {
  const ext = (node.extension ?? "").toLowerCase();
  if (ext === ".md") return "accent";
  if (ext === ".pdf") return "danger";
  if (ext === ".canvas") return "info";
  if (ext === ".json") return "warning";
  if (ext === ".epub") return "success";
  return "neutral";
}

export function fileExtensionLabel(node: VaultNode): string {
  const ext = (node.extension ?? "").toLowerCase();
  if (!ext) return isDirectory(node) ? "Ordner" : "Datei";
  return ext.replace(/^\./, "").toUpperCase();
}

/* ------------------------------------------------------------------ */
/* books helpers                                                       */
/* ------------------------------------------------------------------ */

/** Groups books by their `category` (= first path segment). */
export function booksByCategory(
  books: ReadonlyArray<LibraryBookEntry>,
): Array<{ category: string; count: number }> {
  const counts = new Map<string, number>();
  for (const book of books) {
    const key = book.category || "Hauptkatalog";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts, ([category, count]) => ({ category, count })).sort((a, b) =>
    a.category.localeCompare(b.category),
  );
}

export function matchesBookQuery(book: LibraryBookEntry, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return `${book.title} ${book.filename} ${book.rel_path} ${book.category}`
    .toLowerCase()
    .includes(needle);
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.className = "fixed left-[-9999px] top-0";
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
