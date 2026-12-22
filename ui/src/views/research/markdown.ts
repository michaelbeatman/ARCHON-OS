/* Markdown parsing — pure functions, no HTML generation. */

import { safeExternalUrl } from "@/views/research/format";

/* Markdown rendering (no HTML, no dangerouslySetInnerHTML)                    */
/* -------------------------------------------------------------------------- */

export type MdBlock =
  | { kind: "heading"; level: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullet"; items: string[] }
  | { kind: "ordered"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "rule" }
  | { kind: "code"; text: string }
  | { kind: "table"; headers: string[]; rows: string[][] };

function splitTableRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith("|")) s = s.slice(1);
  if (s.endsWith("|")) s = s.slice(0, -1);
  return s.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|") || !trimmed.includes("-")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

/**
 * Splits a dossier into renderable blocks. Deliberately minimal and lossless:
 * inline `**bold**` / `` `code` `` / `[label](url)` stay in `text` and are
 * rendered by `InlineText`, so nothing is ever injected as HTML.
 */
export function parseMarkdownBlocks(source: string): MdBlock[] {
  const blocks: MdBlock[] = [];
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  let bullets: string[] = [];
  let ordered: string[] = [];
  let paragraph: string[] = [];
  let code: string[] | null = null;

  const flush = () => {
    if (code) {
      blocks.push({ kind: "code", text: code.join("\n") });
      code = null;
    }
    if (bullets.length) {
      blocks.push({ kind: "bullet", items: bullets });
      bullets = [];
    }
    if (ordered.length) {
      blocks.push({ kind: "ordered", items: ordered });
      ordered = [];
    }
    if (paragraph.length) {
      blocks.push({ kind: "paragraph", text: paragraph.join(" ") });
      paragraph = [];
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    if (code) {
      if (trimmed.startsWith("```")) {
        blocks.push({ kind: "code", text: code.join("\n") });
        code = null;
      } else {
        code.push(line);
      }
      continue;
    }
    if (trimmed.startsWith("```")) {
      flush();
      code = [];
      continue;
    }
    if (!trimmed) {
      flush();
      continue;
    }

    // Markdown pipe table: header row + separator row (|---|---|) + body rows
    const nextTrimmed = (lines[i + 1] ?? "").trim();
    if (trimmed.includes("|") && isTableSeparator(nextTrimmed)) {
      flush();
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? "").trim();
        if (!rowLine || !rowLine.includes("|")) {
          i -= 1;
          break;
        }
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({ kind: "table", headers, rows });
      continue;
    }

    const heading = /^(#{1,6})\s+(.*)$/.exec(trimmed);
    if (heading) {
      flush();
      blocks.push({ kind: "heading", level: (heading[1] ?? "#").length, text: (heading[2] ?? "").trim() });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flush();
      blocks.push({ kind: "rule" });
      continue;
    }
    if (trimmed.startsWith("> ")) {
      flush();
      blocks.push({ kind: "quote", text: trimmed.slice(2).trim() });
      continue;
    }
    const bullet = /^[-*+]\s+(.*)$/.exec(trimmed);
    if (bullet) {
      if (ordered.length || paragraph.length) flush();
      bullets.push((bullet[1] ?? "").trim());
      continue;
    }
    const numbered = /^\d+[.)]\s+(.*)$/.exec(trimmed);
    if (numbered) {
      if (bullets.length || paragraph.length) flush();
      ordered.push((numbered[1] ?? "").trim());
      continue;
    }
    if (bullets.length || ordered.length) flush();
    paragraph.push(trimmed);
  }
  flush();
  return blocks;
}

export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "bold"; text: string }
  | { kind: "code"; text: string }
  | { kind: "link"; text: string; url: string };

/**
 * Tokenises one line of inline markdown. Only `http(s)` targets become links;
 * every other URL shape degrades to plain text so no `javascript:` payload can
 * reach an `href`.
 */
export function parseInline(source: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  // Matches `**bold**`, `code`, or `[label](url)` left to right.
  const pattern = /\*\*([^*]+)\*\*|`([^`]+)`|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    if (match.index > last) {
      tokens.push({ kind: "text", text: source.slice(last, match.index) });
    }
    if (match[1] !== undefined) {
      tokens.push({ kind: "bold", text: match[1] });
    } else if (match[2] !== undefined) {
      tokens.push({ kind: "code", text: match[2] });
    } else if (match[3] !== undefined && match[4] !== undefined) {
      const url = safeExternalUrl(match[4]);
      if (url) tokens.push({ kind: "link", text: match[3], url });
      else tokens.push({ kind: "text", text: `${match[3]} (${match[4]})` });
    }
    last = pattern.lastIndex;
  }
  if (last < source.length) tokens.push({ kind: "text", text: source.slice(last) });
  return tokens;
}

/** First `# ` heading of a dossier, used as the reader headline. */
