import { useRef, useState } from "react";
import { FileUp, Play, ScanText, UploadCloud } from "lucide-react";
import { Badge, Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { GateHint, LibraryBanner } from "./Feedback";
import type { LibraryBooksController } from "./useLibraryBooks";
import { type TFn, UPLOAD_ACCEPT, UPLOAD_CATEGORIES, formatBytes, truncate } from "./shared";

/**
 * Dropzone, upload queue and batch ingest.
 *
 * Uploads run one HTTP request per file, so a 413 only affects that single file
 * — the per-file verdicts are rendered in `progress.lines` instead of aborting
 * the whole queue.
 */
export function UploadSection({
  controller,
  t,
}: {
  controller: LibraryBooksController;
  t: TFn;
}) {
  const [uploadCategory, setUploadCategory] = useState("auto");
  const [queued, setQueued] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const busy = controller.progress.active || controller.ingesting;

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const incoming = Array.from(files);
    setQueued((previous) => {
      const seen = new Set(previous.map((file) => `${file.name}:${file.size}`));
      return [...previous, ...incoming.filter((file) => !seen.has(`${file.name}:${file.size}`))];
    });
  };

  const startUpload = async () => {
    if (queued.length === 0 || busy) return;
    const ok = await controller.uploadFiles(queued, uploadCategory);
    if (ok) setQueued([]);
  };

  const percent =
    controller.progress.total > 0
      ? Math.round((controller.progress.index / controller.progress.total) * 100)
      : 0;

  return (
    <section className="shrink-0 space-y-2.5 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <FileUp className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
          <div className="min-w-0">
            <h2 className="truncate text-xs font-bold text-[var(--text-primary)]">
              {t("view.library.upload_title", "PDF-Dokumente & Fachbücher erfassen")}
            </h2>
            <p className="truncate text-xs text-[var(--text-muted)]">
              {t("view.library.upload_hint", "Dateien hier ablegen oder durchsuchen.")}
            </p>
          </div>
          <Badge tone="neutral" className="shrink-0 font-mono font-sans! text-xs">
            {t("view.library.upload_badge", "Auto-OCR & Markdown")}
          </Badge>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <label
            htmlFor="library-upload-category"
            className="font-mono font-sans! text-xs text-[var(--text-muted)]"
          >
            {t("view.library.upload_category", "Kategorie:")}
          </label>
          <Select
            id="library-upload-category"
            value={uploadCategory}
            onChange={(event) => setUploadCategory(event.target.value)}
            disabled={busy}
            className="h-7 text-xs"
          >
            {UPLOAD_CATEGORIES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <input
        ref={inputRef}
        type="file"
        multiple
        accept={UPLOAD_ACCEPT}
        className="hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = "";
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          addFiles(event.dataTransfer.files);
        }}
        disabled={busy}
        className={cn(
          "flex w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border border-dashed px-3 py-5 text-center transition-colors",
          dragging
            ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
            : "border-[var(--border-strong)] bg-[var(--surface-canvas)] hover:border-[var(--accent-primary)]",
          busy && "cursor-not-allowed opacity-60",
        )}
      >
        <UploadCloud className="h-5 w-5 text-[var(--text-secondary)]" />
        <span className="text-xs font-semibold text-[var(--text-primary)]">
          {t(
            "view.library.dropzone_text",
            "Klicke hier zum Auswählen oder ziehe Dateien direkt in diesen Bereich",
          )}
        </span>
        <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
          {t(
            "view.library.dropzone_formats",
            "Unterstützt: PDF (mit Auto-OCR), EPUB, DOCX, TXT, MD",
          )}
        </span>
      </button>

      {queued.length > 0 && (
        <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1 font-mono font-sans! text-xs text-[var(--text-muted)]">
            <span>{queued.length} Datei(en) ausgewählt</span>
            <button
              type="button"
              onClick={() => setQueued([])}
              disabled={busy}
              className="cursor-pointer text-[var(--text-secondary)] underline hover:text-[var(--text-primary)] disabled:cursor-not-allowed"
            >
              {t("view.library.action_clear_selection", "Auswahl leeren")}
            </button>
          </div>
          <ul className="max-h-32 space-y-0.5 overflow-auto">
            {queued.map((file) => (
              <li
                key={`${file.name}:${file.size}`}
                className="flex items-center justify-between gap-2 font-mono font-sans! text-xs text-[var(--text-secondary)]"
              >
                <span className="truncate">{truncate(file.name, 60)}</span>
                <span className="shrink-0 text-[var(--text-muted)]">{formatBytes(file.size)}</span>
              </li>
            ))}
          </ul>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void startUpload()}
            disabled={busy}
            className="w-full"
          >
            <Play className="h-3.5 w-3.5" />
            {t("view.library.action_ingest", "Jetzt erfassen & in Vault einlesen")}
          </Button>
        </div>
      )}

      {(controller.progress.active || controller.progress.lines.length > 0) && (
        <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2.5">
          <div className="flex items-center justify-between gap-2 font-mono font-sans! text-xs">
            <span className="truncate font-semibold text-[var(--text-primary)]">
              {controller.progress.active
                ? `Verarbeite [${controller.progress.index}/${controller.progress.total}]: ${truncate(controller.progress.filename, 40)}`
                : `Fertig: ${controller.progress.done}/${controller.progress.total} erfasst`}
            </span>
            <span className="shrink-0 font-bold text-[var(--text-primary)]">{percent}%</span>
          </div>
          <progress
            className="library-upload-progress h-1.5 w-full overflow-hidden rounded-[var(--radius-full)]"
            value={controller.progress.index}
            max={Math.max(1, controller.progress.total)}
            aria-label="Upload-Fortschritt"
          />
          <ul className="max-h-32 space-y-0.5 overflow-auto">
            {controller.progress.lines.map((line, index) => (
              <li
                key={index}
                className={cn(
                  "font-mono font-sans! text-xs leading-relaxed",
                  line.tone === "success"
                    ? "text-[var(--status-success)]"
                    : line.tone === "danger"
                      ? "text-[var(--status-danger)]"
                      : "text-[var(--text-muted)]",
                )}
              >
                {line.text}
              </li>
            ))}
          </ul>
          {!controller.progress.active && (
            <Button variant="ghost" size="xs" onClick={controller.resetProgress}>
              Protokoll schließen
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-subtle)] pt-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void controller.runIngest()}
          disabled={busy}
          title="Batch-Ingest über alle Rohdokumente starten"
        >
          <ScanText className={cn("h-3.5 w-3.5", controller.ingesting && "animate-pulse")} />
          Batch-Ingest starten
        </Button>
        <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
          Läuft serverseitig über die OCR-/Markdown-Pipeline (kann einige Minuten dauern).
        </span>
      </div>
      {controller.ingestMessage && <LibraryBanner tone="success">{controller.ingestMessage}</LibraryBanner>}
      {controller.ingestError && <GateHint error={controller.ingestError} />}
    </section>
  );
}
