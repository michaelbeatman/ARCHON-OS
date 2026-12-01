import type { BadgeTone } from "@/components/ui";
import type {
  ShowroomFileEntry,
  ShowroomProject,
  ShowroomSection,
} from "@/lib/api";

/** `t(key, fallback?, params?)` signature shared by every panel. */
export type TFn = (
  key: string,
  fallback?: string,
  params?: Record<string, string | number>,
) => string;

export type ShowroomTab = "files" | "reports" | "apps";

export const SUB_TABS: ReadonlyArray<{
  id: ShowroomTab;
  labelKey: string;
  labelFallback: string;
}> = [
  { id: "files", labelKey: "view.showroom.tab_all", labelFallback: "Explorer" },
  // No locale key exists for the reports/apps sub-tabs — the fallback is the label.
  { id: "reports", labelKey: "view.showroom.subtab_reports", labelFallback: "Berichte" },
  { id: "apps", labelKey: "view.showroom.tab_apps", labelFallback: "Web-Apps" },
];

export const TREE_TIMEOUT_MS = 30_000;
export const FILE_TIMEOUT_MS = 30_000;
export const ACTION_TIMEOUT_MS = 30_000;
export const RUN_TIMEOUT_MS = 60_000;

/** Sections in the order the backend/legacy UI shows them. */
export const SECTION_ORDER: ReadonlyArray<{
  id: ShowroomSection;
  label: string;
  folder: string;
}> = [
  { id: "zwischenberichte", label: "Zwischenberichte", folder: "01_Zwischenberichte" },
  { id: "medien", label: "Medien", folder: "02_Medien" },
  { id: "endprodukte", label: "Endprodukte", folder: "03_Endprodukte" },
  { id: "auftraege", label: "Aufträge", folder: "04_Auftraege" },
];

/** Folders the backend refuses to delete (400) — hidden from destructive actions. */
export const PROTECTED_PROJECT_IDS = new Set(["papierkorb", "einzelberichte"]);

export function isTrashProject(project: ShowroomProject): boolean {
  const id = (project.id ?? "").toLowerCase();
  const folder = (project.folder ?? "").toLowerCase();
  return id === "papierkorb" || folder.includes("papierkorb");
}

export function isProtectedProject(project: ShowroomProject): boolean {
  const id = (project.id ?? "").toLowerCase();
  const folder = (project.folder ?? "").toLowerCase();
  return (
    isTrashProject(project) ||
    PROTECTED_PROJECT_IDS.has(id) ||
    folder.includes("einzelberichte")
  );
}

export function isFolderEntry(entry: ShowroomFileEntry): boolean {
  return Boolean(entry.is_dir) || entry.ext === "[Ordner]";
}

export function sectionEntries(
  project: ShowroomProject,
  section: ShowroomSection,
): ShowroomFileEntry[] {
  const list = project.sections?.[section];
  return Array.isArray(list) ? list : [];
}

export function totalFiles(project: ShowroomProject): number {
  let count = project.root_files?.length ?? 0;
  for (const section of SECTION_ORDER) count += sectionEntries(project, section.id).length;
  return count;
}

/** Runnability is decided by extension only (backend maps `.py/.js/.sh`). */
const RUNNABLE_EXTENSIONS = new Set([".py", ".js", ".ts", ".sh", ".bash"]);

export function isRunnable(entry: ShowroomFileEntry | null | undefined): boolean {
  if (!entry) return false;
  return RUNNABLE_EXTENSIONS.has((entry.ext ?? "").toLowerCase());
}

export const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"]);

export function isImageEntry(entry: ShowroomFileEntry | null | undefined): boolean {
  if (!entry) return false;
  return IMAGE_EXTENSIONS.has((entry.ext ?? "").toLowerCase());
}

/** Extension → badge tone + short label for the tree rows. */
export function extBadge(entry: ShowroomFileEntry): {
  label: string;
  tone: BadgeTone;
} {
  if (isFolderEntry(entry)) return { label: "DIR", tone: "warning" };
  const ext = (entry.ext ?? "").toLowerCase();
  if (ext === ".md" || ext === ".markdown") return { label: "MD", tone: "accent" };
  if (ext === ".pdf") return { label: "PDF", tone: "danger" };
  if (IMAGE_EXTENSIONS.has(ext)) return { label: ext.replace(".", "").toUpperCase(), tone: "info" };
  if (ext === ".html") return { label: "HTML", tone: "success" };
  if (RUNNABLE_EXTENSIONS.has(ext)) return { label: ext.replace(".", "").toUpperCase(), tone: "neutral" };
  return { label: ext.replace(".", "").toUpperCase() || "FILE", tone: "neutral" };
}

export function formatBytes(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "—";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[unitIndex]}`;
}

/** Case-insensitive match over name/path — used by the tree search field. */
export function matchesTreeQuery(
  project: ShowroomProject,
  entry: ShowroomFileEntry | null,
  query: string,
): boolean {
  if (!query) return true;
  const needle = query.toLowerCase();
  const haystack = entry
    ? `${entry.name} ${entry.path}`.toLowerCase()
    : `${project.title ?? ""} ${project.id ?? ""} ${project.folder ?? ""}`.toLowerCase();
  return haystack.includes(needle);
}

/** Global selection identity: the absolute path is unique across projects. */
export function selectionKey(path: string): string {
  return path;
}

/** Stable key for a project row in the tree. */
export function projectKey(project: ShowroomProject): string {
  return project.id || project.folder || project.path || "project";
}

export const REPORT_PREVIEW_LIMIT = 400;

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** Copies text with a clipboard-API + execCommand fallback (legacy parity). */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.setAttribute("readonly", "");
      area.className = "sr-only";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

/** Triggers a browser download for text content (no blob leak). */
export function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
