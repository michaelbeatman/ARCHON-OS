/* Formatting helpers — no React, no HTTP. */

import { DEFAULT_DEPTH, DEPTH_MAX, DEPTH_MIN } from "@/views/research/shared";


/** `12345` → `"12.1 KB"`, matching the legacy `(size / 1024).toFixed(1)`. */
export function formatBytes(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function clampDepth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_DEPTH;
  return Math.min(DEPTH_MAX, Math.max(DEPTH_MIN, Math.round(value)));
}

/**
 * Case-insensitive title/filename match — the exact predicate of
 * `filterResearchHistoryList()` in the legacy view.
 */
export function matchesDossierQuery(
  entry: { title?: string; filename?: string },
  term: string,
): boolean {
  const needle = term.toLowerCase().trim();
  if (!needle) return true;
  return (
    (entry.title ?? "").toLowerCase().includes(needle) ||
    (entry.filename ?? "").toLowerCase().includes(needle)
  );
}

/** Only `http(s)` becomes an anchor — anything else stays inert text. */
export function safeExternalUrl(value: string | undefined): string | null {
  if (!value) return null;
  const raw = value.trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  return raw;
}

/** Copies via the Clipboard API and reports success instead of throwing. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (!text) return false;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the execCommand path */
  }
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

/** `"dossier_2026-01-04_mcp.md"` → `"2026-01-04 mcp"` for a compact row hint. */
export function dossierSlug(filename: string): string {
  return filename.replace(/^dossier_/i, "").replace(/\.md$/i, "").replace(/_/g, " ");
}

/**
 * The two frontmatter lines the dossier writer emits. Used to label an
 * archived dossier whose JSON payload carries no metadata.
 */
export function readDossierMeta(content: string): { agent?: string; model?: string } {
  const agent = /\*\*Lead-Agent:\*\*\s*(.+)/.exec(content);
  const model = /\*\*Sprachmodell:\*\*\s*(.+)/.exec(content);
  return {
    agent: agent?.[1]?.trim() || undefined,
    model: model?.[1]?.trim() || undefined,
  };
}

/* -------------------------------------------------------------------------- */

export function firstHeading(source: string, fallback: string): string {
  for (const line of source.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) {
      return trimmed.replace(/^#+\s*/, "").trim() || fallback;
    }
  }
  return fallback;
}

/** Builds the `.md` blob download without touching the DOM tree. */
export function downloadMarkdown(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename.endsWith(".md") ? filename : `${filename}.md`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
