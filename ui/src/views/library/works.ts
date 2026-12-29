/** Reine Helfer der Zentralbibliothek: Namen, Verweise und das Zusammenfassen der Werke. */

export interface BookRow {
  filename: string;
  title: string;
  rel_path: string;
  category: string;
  total_pages?: number;
  ocr_used?: boolean;
  is_index?: boolean;
  size_bytes?: number;
}

export interface Work {
  key: string;
  title: string;
  category: string;
  pages: number;
  ocr: boolean;
  main: BookRow;
  chapters: BookRow[];
  versions: BookRow[];
}

export function noteTitle(name: string): string {
  const base = name.split("/").pop() ?? name;
  return base.replace(/\.(md|txt|canvas|json)$/i, "").replace(/^_Index_/, "").replace(/_/g, " ").trim() || base;
}

/** „06_Cannabis_Wirtschaft“ wird „Cannabis Wirtschaft“. */
export function areaLabel(folder: string): string {
  return folder.replace(/^\d+[_-]/, "").replace(/_/g, " ").trim() || folder;
}

/** [[Ziel|Text]] wird zu einem Verweis, den die Ansicht selbst abfängt. */
export const NOTE_LINK = "https://note.invalid/";

export function linkWikilinks(markdown: string): string {
  return markdown.replace(/!?\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]*))?\]\]/g, (_all, target: string, alias?: string) => {
    const name = target.trim();
    const label = (alias || name).replace(/[[\]]/g, "");
    return `[${label}](${NOTE_LINK}${encodeURIComponent(name).replace(/\(/g, "%28").replace(/\)/g, "%29")})`;
  });
}

const versionKey = (title: string) =>
  title
    .toLowerCase()
    .replace(/\((\d+|kopie|copy)\)/g, "")
    .replace(/[\s_-]+(v\d+|kopie|copy)$/g, "")
    .replace(/[\s_-]+/g, " ")
    .trim();

const slugOf = (row: BookRow) => row.filename.replace(/\.md$/i, "").replace(/^_Index_/, "");

/** Kapitel wandern zu ihrem Werk, gleichnamige Fassungen werden eine Zeile. */
export function groupWorks(rows: ReadonlyArray<BookRow>): Work[] {
  const folders = new Map<string, BookRow>();
  for (const row of rows) {
    if (!row.is_index) continue;
    const dir = row.rel_path.split("/").slice(0, -1);
    folders.set([...dir, slugOf(row)].join("/"), row);
  }
  const chapters = new Map<BookRow, BookRow[]>();
  const mains: BookRow[] = [];
  for (const row of rows) {
    const parent = folders.get(row.rel_path.split("/").slice(0, -1).join("/"));
    if (parent && parent !== row) chapters.set(parent, [...(chapters.get(parent) ?? []), row]);
    else mains.push(row);
  }
  const works = new Map<string, Work>();
  for (const row of mains) {
    const key = `${row.category}|${versionKey(row.title)}`;
    const own = (chapters.get(row) ?? []).sort((a, b) => a.filename.localeCompare(b.filename, "de", { numeric: true }));
    const known = works.get(key);
    if (known) {
      known.versions.push(row);
      if (own.length > known.chapters.length) Object.assign(known, { main: row, chapters: own, pages: row.total_pages ?? 1, ocr: Boolean(row.ocr_used) });
    } else {
      works.set(key, { key, title: row.title, category: row.category, pages: row.total_pages ?? 1, ocr: Boolean(row.ocr_used), main: row, chapters: own, versions: [row] });
    }
  }
  return [...works.values()].sort((a, b) => a.title.localeCompare(b.title, "de"));
}

/** Bereich für „Fragen“: der Kapitelordner, sonst die Datei. */
export function workScope(work: Work): string {
  const dir = work.main.rel_path.split("/").slice(0, -1);
  const tail = work.chapters.length ? slugOf(work.main) : work.main.filename;
  return ["02_Wissensbibliothek", ...dir, tail].join("/");
}
