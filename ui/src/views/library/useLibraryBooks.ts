import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  LibraryBookContentResponse,
  LibraryBookEntry,
  LibraryBooksResponse,
  LibraryIngestResponse,
  LibraryUploadResponse,
} from "@/lib/api";
import { describeError, isAbort, type ActionError } from "./errors";
import {
  BOOKS_TIMEOUT_MS,
  FILE_TIMEOUT_MS,
  INGEST_TIMEOUT_MS,
  UPLOAD_TIMEOUT_MS,
} from "./shared";

export interface UploadLogLine {
  tone: "success" | "danger" | "info";
  text: string;
}

export interface UploadProgress {
  active: boolean;
  index: number;
  total: number;
  filename: string;
  done: number;
  lines: UploadLogLine[];
}

const EMPTY_PROGRESS: UploadProgress = {
  active: false,
  index: 0,
  total: 0,
  filename: "",
  done: 0,
  lines: [],
};

/**
 * Bücher-Katalog: listing, single-book preview, multipart upload and the
 * RAG batch ingest.
 *
 * Uploads are sent one request per file (same as the legacy loop), so a single
 * 413 only fail-softens that file while the rest of the queue still proceeds.
 */
export function useLibraryBooks() {
  const [books, setBooks] = useState<LibraryBookEntry[]>([]);
  const [booksLoading, setBooksLoading] = useState(false);
  const [booksError, setBooksError] = useState<ActionError | null>(null);
  const [loadedOnce, setLoadedOnce] = useState(false);

  const [activeBook, setActiveBook] = useState<LibraryBookEntry | null>(null);
  const [bookContent, setBookContent] = useState<string>("");
  const [bookLoading, setBookLoading] = useState(false);
  const [bookError, setBookError] = useState<ActionError | null>(null);

  const [progress, setProgress] = useState<UploadProgress>(EMPTY_PROGRESS);
  const [ingesting, setIngesting] = useState(false);
  const [ingestMessage, setIngestMessage] = useState<string | null>(null);
  const [ingestError, setIngestError] = useState<ActionError | null>(null);

  const bookAbort = useRef<AbortController | null>(null);

  /* ---------------- list ---------------- */

  const loadBooks = useCallback(async (signal?: AbortSignal) => {
    setBooksLoading(true);
    try {
      const data = await apiFetch<LibraryBooksResponse>("/api/v1/library/books", {
        signal,
        timeoutMs: BOOKS_TIMEOUT_MS,
      });
      setBooks(Array.isArray(data?.books) ? data.books : []);
      setBooksError(null);
    } catch (error) {
      if (isAbort(error)) return;
      setBooksError(describeError(error));
    } finally {
      setBooksLoading(false);
      setLoadedOnce(true);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadBooks(controller.signal);
    return () => controller.abort();
  }, [loadBooks]);

  /* ---------------- single book preview ---------------- */

  const openBook = useCallback(async (book: LibraryBookEntry) => {
    bookAbort.current?.abort();
    const controller = new AbortController();
    bookAbort.current = controller;

    setActiveBook(book);
    setBookContent("");
    setBookError(null);
    setBookLoading(true);
    try {
      const data = await apiFetch<LibraryBookContentResponse>(
        `/api/v1/library/book-content?rel_path=${encodeURIComponent(book.rel_path)}`,
        { signal: controller.signal, timeoutMs: FILE_TIMEOUT_MS },
      );
      setBookContent(data?.content ?? "");
    } catch (error) {
      if (isAbort(error)) return;
      setBookError(describeError(error));
    } finally {
      setBookLoading(false);
    }
  }, []);

  const closeBook = useCallback(() => {
    bookAbort.current?.abort();
    bookAbort.current = null;
    setActiveBook(null);
    setBookContent("");
    setBookError(null);
    setBookLoading(false);
  }, []);

  useEffect(() => () => bookAbort.current?.abort(), []);

  /* ---------------- upload ---------------- */

  const uploadFiles = useCallback(
    async (files: File[], category: string): Promise<boolean> => {
      if (files.length === 0) return false;
      const total = files.length;
      let done = 0;
      const lines: UploadLogLine[] = [];

      setProgress({ active: true, index: 0, total, filename: "", done: 0, lines: [] });

      for (let index = 0; index < total; index += 1) {
        const file = files[index];
        if (!file) continue;

        setProgress({
          active: true,
          index: index + 1,
          total,
          filename: file.name,
          done,
          lines: [...lines],
        });

        const form = new FormData();
        form.append("files", file);
        form.append("category", category || "auto");
        // Per-file ingest so the response carries the page/chapter summary.
        form.append("auto_ingest", "true");

        try {
          const data = await apiFetch<LibraryUploadResponse>("/api/v1/library/upload", {
            method: "POST",
            body: form,
            timeoutMs: UPLOAD_TIMEOUT_MS,
          });
          const item = data?.items?.[0];
          const ingest = item?.ingest;
          if (ingest?.status === "error") {
            lines.unshift({
              tone: "danger",
              text: `✗ [${index + 1}/${total}] ${file.name}: ${ingest.error ?? "Ingest fehlgeschlagen"}`,
            });
          } else {
            done += 1;
            const pages = ingest?.total_pages ?? 1;
            const chapters = ingest?.chapters_count ?? 1;
            const target = ingest?.category ?? category ?? "Wissen";
            lines.unshift({
              tone: "success",
              text: `✓ [${index + 1}/${total}] ${file.name} (${pages} Seiten, ${chapters} Kapitel → ${target})`,
            });
          }
        } catch (error) {
          const info = describeError(error);
          // 413 is a per-file condition, not a transport failure — keep going.
          const hint =
            info.status === 413
              ? "zu groß für den Upload (HTTP 413)"
              : info.status === 503
                ? "Admin-Session fehlt (HTTP 503)"
                : info.message;
          lines.unshift({
            tone: "danger",
            text: `✗ [${index + 1}/${total}] ${file.name}: ${hint}`,
          });
        }

        setProgress({
          active: true,
          index: index + 1,
          total,
          filename: file.name,
          done,
          lines: [...lines],
        });
      }

      setProgress({ active: false, index: total, total, filename: "", done, lines });
      await loadBooks();
      return done > 0;
    },
    [loadBooks],
  );

  const resetProgress = useCallback(() => {
    setProgress(EMPTY_PROGRESS);
    setIngestMessage(null);
    setIngestError(null);
  }, []);

  /* ---------------- batch ingest ---------------- */

  const runIngest = useCallback(async () => {
    setIngesting(true);
    setIngestError(null);
    setIngestMessage(null);
    try {
      const data = await apiFetch<LibraryIngestResponse>("/api/v1/library/ingest", {
        method: "POST",
        timeoutMs: INGEST_TIMEOUT_MS,
      });
      const summary = data?.summary ?? {};
      const count =
        typeof summary.total_files === "number"
          ? summary.total_files
          : typeof summary.processed === "number"
            ? summary.processed
            : undefined;
      setIngestMessage(
        count !== undefined
          ? `Batch-Ingest abgeschlossen (${count} Dateien).`
          : "Batch-Ingest abgeschlossen.",
      );
      await loadBooks();
      return true;
    } catch (error) {
      setIngestError(describeError(error));
      return false;
    } finally {
      setIngesting(false);
    }
  }, [loadBooks]);

  return {
    // list
    books,
    booksLoading,
    booksError,
    loadedOnce,
    loadBooks,
    // preview
    activeBook,
    bookContent,
    bookLoading,
    bookError,
    openBook,
    closeBook,
    // upload
    progress,
    uploadFiles,
    resetProgress,
    // ingest
    ingesting,
    ingestMessage,
    ingestError,
    runIngest,
  };
}

export type LibraryBooksController = ReturnType<typeof useLibraryBooks>;
