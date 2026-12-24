import { useMemo, useState } from "react";
import { BookOpen, BookText, Copy, FileSearch, RefreshCw, X } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MarkdownView } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { GateHint, LibraryBanner } from "./Feedback";
import { UploadSection } from "./UploadSection";
import type { LibraryBooksController } from "./useLibraryBooks";
import {
  type TFn,
  booksByCategory,
  copyToClipboard,
  formatBytes,
  matchesBookQuery,
  truncate,
} from "./shared";

export function BooksCatalogPanel({
  controller,
  t,
}: {
  controller: LibraryBooksController;
  t: TFn;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("ALL");
  const [copied, setCopied] = useState(false);

  const books = controller.books;
  const categories = useMemo(() => booksByCategory(books), [books]);

  const visible = useMemo(
    () =>
      books.filter(
        (book) =>
          matchesBookQuery(book, query) &&
          (category === "ALL" || book.category === category),
      ),
    [books, query, category],
  );

  const blocks = useMemo(
    () => (controller.bookContent ? parseMarkdownBlocks(controller.bookContent) : []),
    [controller.bookContent],
  );

  const copy = async () => {
    const ok = await copyToClipboard(controller.bookContent);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-auto">
      <UploadSection controller={controller} t={t} />

      {/* catalogue */}
      <section className="flex min-h-0 flex-1 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <FileSearch className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <h2 className="truncate text-xs font-bold text-[var(--text-primary)]">
              {t("view.library.works_title", "Erfasste Werke in 02_Wissensbibliothek")}
            </h2>
            <Badge tone="neutral" className="shrink-0 font-mono font-sans! text-xs">
              {visible.length}
            </Badge>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("view.library.ph_search", "Nach Titel suchen…")}
              aria-label={t("view.library.ph_search", "Nach Titel suchen…")}
              className="h-7 w-44 text-xs"
            />
            <Button
              variant="secondary"
              size="icon"
              onClick={() => void controller.loadBooks()}
              disabled={controller.booksLoading}
              title={t("view.library.action_sync", "Sync")}
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", controller.booksLoading && "animate-spin")}
              />
            </Button>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-[var(--border-subtle)] pb-2">
          <FilterPill
            active={category === "ALL"}
            label="Alle"
            count={books.length}
            onClick={() => setCategory("ALL")}
          />
          {categories.map((entry) => (
            <FilterPill
              key={entry.category}
              active={category === entry.category}
              label={truncate(entry.category, 28)}
              count={entry.count}
              onClick={() => setCategory(entry.category)}
            />
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto">
          {controller.booksError ? (
            <GateHint error={controller.booksError} />
          ) : controller.booksLoading && books.length === 0 ? (
            <div className="space-y-1.5">
              {[0, 1, 2, 3, 4].map((row) => (
                <Skeleton key={row} className="h-8 w-full" />
              ))}
            </div>
          ) : visible.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-8 w-8" />}
              title="Keine Werke gefunden"
              description="Lade Dokumente hoch oder passe Filter und Suche an."
            />
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)]">
              {visible.map((book) => (
                <li key={book.rel_path}>
                  <button
                    type="button"
                    onClick={() => void controller.openBook(book)}
                    title={book.rel_path}
                    className={cn(
                      "flex w-full cursor-pointer items-center gap-2 px-1.5 py-1.5 text-left transition-colors",
                      controller.activeBook?.rel_path === book.rel_path
                        ? "bg-[var(--accent-soft)]"
                        : "hover:bg-[var(--surface-muted)]",
                    )}
                  >
                    <BookText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-semibold text-[var(--text-primary)]">
                        {truncate(book.title, 70)}
                      </span>
                      <span className="block truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                        {book.category} · {book.rel_path}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1">
                      <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                        {book.total_pages ?? 1} S.
                      </span>
                      {book.ocr_used && (
                        <Badge tone="info" className="font-mono font-sans! text-xs leading-none">
                          OCR
                        </Badge>
                      )}
                      <Badge tone="neutral" className="font-mono font-sans! text-xs leading-none">
                        {formatBytes(book.size_bytes)}
                      </Badge>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* reader */}
      {controller.activeBook && (
        <section className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <div className="min-w-0">
              <p className="truncate font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
                {controller.activeBook.title}
              </p>
              <p className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                {controller.activeBook.rel_path}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <Button
                variant="secondary"
                size="icon"
                onClick={() => void copy()}
                disabled={!controller.bookContent}
                title="Inhalt kopieren"
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={controller.closeBook}
                title="Vorschau schließen"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {copied && <LibraryBanner tone="success">Inhalt kopiert.</LibraryBanner>}

          <div className="max-h-[60vh] min-h-0 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
            {controller.bookError ? (
              <GateHint error={controller.bookError} />
            ) : controller.bookLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-4/5" />
              </div>
            ) : (
              <MarkdownView blocks={blocks} />
            )}
          </div>
        </section>
      )}
    </div>
  );
}

function FilterPill({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "cursor-pointer rounded-[var(--radius-full)] border px-2 py-0.5 font-mono font-sans! text-xs transition-colors",
        active
          ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] font-bold text-[var(--accent-primary-fg)]"
          : "border-[var(--border-default)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
      )}
    >
      {label}
      <span className={cn("ml-1", active ? "opacity-80" : "text-[var(--text-muted)]")}>
        {count}
      </span>
    </button>
  );
}
