import { useMemo, useRef, useState } from "react";
import { ArrowLeft, BookOpen, ChevronRight, CircleHelp, Copy, FolderInput, Plus, Search } from "lucide-react";
import { Button, EmptyState, Input, MarkdownView, Skeleton } from "@/components/ui";
import { IconTile, ListRow, Meter, Pane } from "@/components/ui/Flat";
import { TaskSelect } from "@/views/operations/NewTaskParts";
import { GateHint } from "./Feedback";
import type { LibraryBooksController } from "./useLibraryBooks";
import { UPLOAD_ACCEPT, UPLOAD_CATEGORIES, copyToClipboard, formatBytes } from "./shared";
import { areaLabel, groupWorks, type BookRow, type Work } from "./works";

const PAGE = 100;

function workLine(work: Work): string {
  const extra = work.versions.length > 1 ? `${work.versions.length} Fassungen` : [`${work.pages} Seiten`, work.chapters.length ? `${work.chapters.length} Kapitel` : ""].filter(Boolean).join(", ");
  return `${areaLabel(work.category)}, ${extra}`;
}

function Detail({ work, onRead, onAsk }: { work: Work; onRead: (row: BookRow) => void; onAsk: (work: Work) => void }) {
  const [all, setAll] = useState(false);
  const chapters = all ? work.chapters : work.chapters.slice(0, 3);
  return (
    <Pane className="p-5">
      <h2 className="text-lg font-semibold">{work.title}</h2>
      <p className="text-[13px] text-[var(--ds-text-muted)]">
        {[`${work.pages} Seiten`, work.ocr ? "Text erkannt" : "", formatBytes(work.main.size_bytes)].filter(Boolean).join(", ")}
      </p>
      <div className="mt-3">
        {chapters.map((row) => (
          <ListRow key={row.rel_path} title={row.title} trail={<ChevronRight className="h-4 w-4" />} onClick={() => onRead(row)} />
        ))}
        {work.chapters.length > 3 ? (
          <button type="button" onClick={() => setAll((v) => !v)} className="cursor-pointer py-1 text-[13px] text-[var(--ds-text-muted)] hover:underline">
            {all ? "weniger zeigen" : `und ${work.chapters.length - 3} weitere`}
          </button>
        ) : null}
        {work.versions.length > 1
          ? work.versions.map((row) => <ListRow key={row.rel_path} title={row.filename.replace(/\.md$/i, "")} sub="Fassung" trail={<ChevronRight className="h-4 w-4" />} onClick={() => onRead(row)} />)
          : null}
      </div>
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => onRead(work.main)}>
          <BookOpen className="h-4 w-4" /> Lesen
        </Button>
        <Button variant="secondary" onClick={() => onAsk(work)}>
          <CircleHelp className="h-4 w-4" /> Fragen
        </Button>
      </div>
    </Pane>
  );
}

export function WorksTab({ books, onAsk }: { books: LibraryBooksController; onAsk: (work: Work) => void }) {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const [selected, setSelected] = useState("");
  const [queued, setQueued] = useState<File[]>([]);
  const [category, setCategory] = useState("auto");
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const input = useRef<HTMLInputElement | null>(null);
  const works = useMemo(() => groupWorks(books.books), [books.books]);
  const areas = useMemo(() => [...new Set(works.map((w) => w.category))].sort(), [works]);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () => works.filter((w) => (!area || w.category === area) && (!needle || [w.title, ...w.chapters.map((c) => c.title)].some((t) => t.toLowerCase().includes(needle)))),
    [works, area, needle],
  );
  const work = visible.find((w) => w.key === selected) ?? visible[0];
  const progress = books.progress;
  const busy = progress.active || books.ingesting;

  const add = (files: FileList | null) => {
    if (!files) return;
    const known = new Set(queued.map((f) => `${f.name}:${f.size}`));
    setQueued([...queued, ...Array.from(files).filter((f) => !known.has(`${f.name}:${f.size}`))]);
  };

  const upload = async () => {
    if (await books.uploadFiles(queued, category)) setQueued([]);
  };

  if (books.activeBook) {
    return (
      <Pane className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-[var(--ds-border)] px-4 py-3">
          <Button variant="secondary" onClick={books.closeBook}>
            <ArrowLeft className="h-4 w-4" /> Zu den Werken
          </Button>
          <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{books.activeBook.title}</h2>
          <Button variant="secondary" disabled={!books.bookContent} onClick={() => void copyToClipboard(books.bookContent).then(setCopied)}>
            <Copy className="h-4 w-4" /> {copied ? "Kopiert" : "Kopieren"}
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 py-4">
          {books.bookError ? <GateHint error={books.bookError} /> : books.bookLoading ? <Skeleton className="h-24 w-full" /> : <MarkdownView text={books.bookContent.replace(/^---\n[\s\S]*?\n---\n/, "")} />}
        </div>
      </Pane>
    );
  }

  return (
    <div
      className="flex min-h-0 flex-1 flex-col gap-3"
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(event) => {
        event.preventDefault();
        setDragging(false);
        add(event.dataTransfer.files);
      }}
    >
      <div className="flex shrink-0 flex-wrap items-end gap-3">
        <div className="w-80 max-w-full">
          <Input value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} placeholder="Titel suchen" aria-label="Titel suchen" leadingIcon={<Search className="h-4 w-4" />} />
        </div>
        <div className="w-60">
          <TaskSelect id="library-area" label="Fachgebiet" value={area} options={[{ id: "", label: "Alle Fachgebiete" }, ...areas.map((a) => ({ id: a, label: areaLabel(a) }))]} onChange={(value) => { setArea(value); setLimit(PAGE); }} />
        </div>
        <span className="ml-auto flex gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => void books.runIngest()} title="Liest alle Dateien im Eingangsordner der Bibliothek ein">
            <FolderInput className="h-4 w-4" /> {books.ingesting ? "Liest ein …" : "Ordner einlesen"}
          </Button>
          <Button variant="primary" disabled={busy} onClick={() => input.current?.click()}>
            <Plus className="h-4 w-4" /> Dateien hinzufügen
          </Button>
          <input ref={input} type="file" multiple accept={UPLOAD_ACCEPT} className="hidden" onChange={(event) => { add(event.target.files); event.target.value = ""; }} />
        </span>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className={dragging ? "min-h-[240px] overflow-y-auto rounded-[var(--ds-radius-lg)] outline-2 outline-dashed outline-[var(--ds-border-strong)]" : "min-h-[240px] overflow-y-auto"}>
          {books.booksError ? (
            <GateHint error={books.booksError} />
          ) : books.booksLoading && works.length === 0 ? (
            <Skeleton className="h-24 w-full" />
          ) : visible.length === 0 ? (
            <EmptyState icon={<BookOpen className="h-8 w-8" />} title="Keine Werke gefunden" description="Füge Dateien hinzu oder ändere Suche und Fachgebiet." />
          ) : (
            <div className="space-y-2">
              {visible.slice(0, limit).map((w) => (
                <ListRow key={w.key} bordered selected={w.key === work?.key} lead={<IconTile><BookOpen className="h-4 w-4" /></IconTile>} title={w.title} sub={workLine(w)} trail={<ChevronRight className="h-4 w-4" />} onClick={() => setSelected(w.key)} />
              ))}
              {visible.length > limit ? (
                <Button variant="secondary" onClick={() => setLimit((v) => v + PAGE)}>
                  Weitere {Math.min(PAGE, visible.length - limit)} zeigen
                </Button>
              ) : null}
            </div>
          )}
        </div>

        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto">
          {queued.length > 0 && !progress.active ? (
            <Pane className="p-4">
              <p className="text-[14px] font-semibold">{queued.length === 1 ? "1 Datei bereit" : `${queued.length} Dateien bereit`}</p>
              <p className="mb-3 truncate text-[13px] text-[var(--ds-text-muted)]">{queued.map((f) => f.name).join(", ")}</p>
              <TaskSelect id="library-upload-category" label="Fachgebiet" value={category} options={UPLOAD_CATEGORIES.map((c) => ({ id: c.value, label: c.value === "auto" ? "Automatisch erkennen" : areaLabel(c.value) }))} onChange={setCategory} />
              <div className="mt-3 flex gap-2">
                <Button variant="primary" onClick={() => void upload()}>Einlesen</Button>
                <Button variant="ghost" onClick={() => setQueued([])}>Verwerfen</Button>
              </div>
            </Pane>
          ) : null}
          {work ? <Detail key={work.key} work={work} onAsk={onAsk} onRead={(row) => { setCopied(false); void books.openBook(row as Parameters<typeof books.openBook>[0]); }} /> : null}
          {progress.active || progress.lines.length || books.ingestMessage || books.ingestError ? (
            <Pane className="p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-[14px] font-semibold">{progress.active ? "Wird eingelesen" : "Zuletzt eingelesen"}</p>
                {!busy ? <button type="button" onClick={books.resetProgress} className="cursor-pointer text-xs text-[var(--ds-text-muted)] hover:underline">ausblenden</button> : null}
              </div>
              {progress.active ? (
                <>
                  <p className="mb-1 flex justify-between gap-2 text-[13px]">
                    <span className="truncate">{progress.filename}</span>
                    <span className="shrink-0 text-[var(--ds-text-muted)]">Datei {progress.index} von {progress.total}</span>
                  </p>
                  <Meter percent={((progress.index - 1) / progress.total) * 100} />
                </>
              ) : null}
              {progress.lines.map((line, i) => (
                <p key={i} className="text-[13px]">{line.text}</p>
              ))}
              {books.ingestMessage ? <p className="text-[13px]">{books.ingestMessage.replace("Batch-Ingest", "Ordner einlesen")}</p> : null}
              {books.ingestError ? <GateHint error={books.ingestError} /> : null}
            </Pane>
          ) : null}
        </div>
      </div>
    </div>
  );
}
