/** Zerlegt ein gespeichertes Dossier in Kopfangaben, Text und Quellenliste. */

export interface DossierSource {
  nr: number;
  title: string;
  rating: string;
  url: string;
}

export interface Dossier {
  title: string;
  meta: [string, string][];
  reliability: string;
  sourceCount: number;
  domainCount: number;
  agent: string;
  body: string;
  sources: DossierSource[];
}

/** Kurzer Titel aus dem Auftrag statt „Recherchiere zu …“. */
export function shortTitle(raw: string): string {
  const text = raw
    .replace(/^#+\s*/, "")
    .replace(/^Research Dossier:\s*/i, "")
    .replace(/^(bitte\s+)?(recherchiere|recherche|untersuche|analysiere|erstelle)(\s+(zu|über|zum|zur|das Thema|folgendes))?[:\s]+/i, "")
    .replace(/^(dem\s+)?Thema[:\s]+/i, "")
    .split(/(?<=[.?!])\s|\n/)[0]!
    .replace(/^["„]|["“.]$/g, "")
    .trim();
  const short = text.length > 70 ? `${text.slice(0, 67).replace(/\s+\S*$/, "")} …` : text;
  return short ? short[0]!.toUpperCase() + short.slice(1) : "Dossier";
}

const TABLE_HEAD = /^\|\s*#\s*\|.*Vertrauensstufe.*\|\s*$/m;

function parseSources(table: string): DossierSource[] {
  return table
    .split("\n")
    .map((line) => line.split("|").map((cell) => cell.trim()))
    .filter((cells) => /^\d+$/.test(cells[1] ?? ""))
    .map((cells) => {
      const link = /\((https?:\/\/[^\s]+)\)/.exec(cells.slice(6).join("|"));
      return { nr: Number(cells[1]), rating: (cells[3] ?? "").replace(/\s*\(Lvl \d+\)/, ""), title: cells[5] || cells[4] || "Quelle", url: link?.[1] ?? "" };
    });
}

export function parseDossier(markdown: string): Dossier {
  const lines = markdown.replace(/\r\n/g, "\n");
  const title = /^#\s+(.+)$/m.exec(lines)?.[1] ?? "";
  const headEnd = lines.indexOf("\n---\n");
  const head = headEnd > 0 ? lines.slice(0, headEnd) : "";
  const meta = [...head.matchAll(/^- \*\*(.+?):\*\*\s*(.*)$/gm)].map((m): [string, string] => [m[1]!, m[2]!]);
  let body = headEnd > 0 ? lines.slice(headEnd + 5) : lines.replace(/^#\s+.+\n/, "");
  const table = TABLE_HEAD.exec(body);
  const sources = table ? parseSources(body.slice(table.index)) : [];
  if (table) body = body.slice(0, table.index);
  body = body
    .replace(/\n---\s*$/, "")
    .replace(/\*Erstellt durch Archon OS Research Lab[^*]*\*/g, "")
    .trim()
    // „[2]“ wird zum Verweis auf die zweite Quelle.
    .replace(/\[(\d+)\](?!\()/g, (all, nr) => {
      const source = sources.find((s) => s.nr === Number(nr) && s.url);
      return source ? `[${nr}](${source.url.replace(/\)/g, "%29")})` : all;
    });
  const value = (name: string) => meta.find(([key]) => key === name)?.[1] ?? "";
  const counted = /^(\d+)\D+(\d+)/.exec(value("Gefundene Quellen"));
  return {
    title,
    meta,
    reliability: /Verlässlichkeit:\s*(\d+)\/10/.exec(value("Quality-Gate Status"))?.[1] ?? "",
    sourceCount: counted ? Number(counted[1]) : sources.length,
    domainCount: counted ? Number(counted[2]) : 0,
    agent: value("Lead-Agent"),
    body,
    sources,
  };
}
