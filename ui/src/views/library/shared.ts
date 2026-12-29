import type { VaultNode } from "@/lib/api";

export type LibraryTab = "vault" | "ask" | "books" | "memory";

export const TREE_TIMEOUT_MS = 45_000;
export const FILE_TIMEOUT_MS = 30_000;
export const BOOKS_TIMEOUT_MS = 30_000;
export const ACTION_TIMEOUT_MS = 30_000;
/** RAG ingest runs a full document pipeline server-side — allow it real time. */
export const INGEST_TIMEOUT_MS = 300_000;
export const UPLOAD_TIMEOUT_MS = 180_000;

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


export function countFiles(nodes: ReadonlyArray<VaultNode>): number {
  let total = 0;
  for (const node of nodes) {
    if (isDirectory(node)) total += countFiles(node.children ?? []);
    else total += 1;
  }
  return total;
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
