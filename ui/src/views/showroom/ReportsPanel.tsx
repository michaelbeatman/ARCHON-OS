import { useMemo, useState } from "react";
import { Copy, FileText, RefreshCw } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { ShowroomReportEntry } from "@/lib/api";
import { MarkdownView } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { GateHint, ShowroomBanner } from "./Feedback";
import type { ShowroomController } from "./useShowroom";
import { type TFn, copyToClipboard, formatBytes, truncate } from "./shared";

type ReportView = "rendered" | "raw";

export function ReportsPanel({
  controller,
  t,
}: {
  controller: ShowroomController;
  t: TFn;
}) {
  const [query, setQuery] = useState("");
  const [view, setView] = useState<ReportView>("rendered");
  const [copied, setCopied] = useState(false);

  const reports = controller.reports;

  const filtered = useMemo(() => {
    if (!query.trim()) return reports;
    const needle = query.toLowerCase();
    return reports.filter((report) =>
      `${report.filename} ${report.title ?? ""} ${report.path ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [reports, query]);

  const activeEntry = useMemo(
    () => reports.find((report) => report.filename === controller.activeReport) ?? null,
    [reports, controller.activeReport],
  );

  const blocks = useMemo(
    () => (controller.reportContent ? parseMarkdownBlocks(controller.reportContent) : []),
    [controller.reportContent],
  );

  const copy = async () => {
    const ok = await copyToClipboard(controller.reportContent);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="grid gap-2 xl:grid-cols-[minmax(0,340px)_minmax(0,1fr)]">
      {/* list */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-2.5">
        <div className="flex shrink-0 items-center justify-between gap-1">
          <div className="flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <h2 className="font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-primary)] mt-2 h-6 w-[88px] text-[18px]/[24px] light:text-[var(--ds-label)]">
              Berichte
            </h2>
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {filtered.length}
            </Badge>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void controller.loadReports()}
            disabled={controller.reportsLoading}
            title="Berichte neu laden"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", controller.reportsLoading && "animate-spin")}
            />
          </Button>
        </div>

        <Input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Berichte filtern…"
          aria-label="Berichte filtern"
          className="h-7 shrink-0 text-xs"
        />

        <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto pr-0.5">
          {controller.reportsError ? (
            <GateHint error={controller.reportsError} />
          ) : controller.reportsLoading && reports.length === 0 ? (
            <div className="space-y-1.5">
              {[0, 1, 2, 3, 4, 5].map((row) => (
                <Skeleton key={row} className="h-9 w-full" />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <p className="px-1.5 py-3 text-center font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
              Keine Berichte gefunden (03_Endprodukte &amp; builds/reports sind leer).
            </p>
          ) : (
            filtered.map((report) => (
              <ReportRow
                key={report.filename}
                report={report}
                active={controller.activeReport === report.filename}
                onSelect={() => void controller.openReport(report.filename)}
              />
            ))
          )}
        </div>
      </div>

      {/* reader */}
      <div className="flex min-h-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
          <div className="min-w-0">
            <p className="truncate font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
              {activeEntry?.title ?? activeEntry?.filename ?? "Kein Bericht gewählt"}
            </p>
            {activeEntry && (
              <p className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
                {activeEntry.filename} · {formatBytes(activeEntry.size)} · {activeEntry.date ?? "—"}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <div className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-0.5">
              {(["rendered", "raw"] as ReportView[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setView(option)}
                  aria-pressed={view === option}
                  className={cn(
                    "cursor-pointer rounded-[var(--radius-xs)] px-2 py-0.5 font-mono font-sans! text-xs transition-colors",
                    view === option
                      ? "bg-[var(--surface-card)] font-bold text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {option === "rendered"
                    ? t("view.showroom.md_mode_render", "Formatiert")
                    : t("view.showroom.md_mode_raw", "Quelltext")}
                </button>
              ))}
            </div>
            <Button
              variant="secondary"
              size="icon"
              onClick={() => void copy()}
              disabled={!controller.reportContent}
              title={t("view.showroom.title_copy", "Inhalt in Zwischenablage kopieren")}
            >
              <Copy className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="primary"
              size="xs"
              onClick={() =>
                activeEntry && void controller.archiveToObsidian(activeEntry.filename)
              }
              disabled={!activeEntry || controller.busy !== null}
              title="Nach Obsidian archivieren"
            >
              Archivieren
            </Button>
          </div>
        </div>

        {copied && <ShowroomBanner tone="success">Inhalt kopiert.</ShowroomBanner>}

        <div className="min-h-0 flex-1 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
          {!controller.activeReport ? (
            <EmptyState
              icon={<FileText className="h-8 w-8" />}
              title="Kein Bericht ausgewählt"
              description="Wähle links einen Bericht, um ihn hier zu lesen, zu kopieren oder nach Obsidian zu archivieren."
            />
          ) : controller.reportError ? (
            <GateHint error={controller.reportError} />
          ) : controller.reportLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-3 w-1/2" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-5/6" />
              <Skeleton className="h-3 w-2/3" />
            </div>
          ) : view === "rendered" ? (
            <div className="select-text">
              <MarkdownView blocks={blocks} />
            </div>
          ) : (
            <pre className="select-text whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-primary)]">
              {controller.reportContent || "(leer)"}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}

function ReportRow({
  report,
  active,
  onSelect,
}: {
  report: ShowroomReportEntry;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      title={report.path ?? report.filename}
      className={cn(
        "flex w-full cursor-pointer items-center justify-between gap-1.5 rounded-[var(--radius-xs)] px-1.5 py-1 text-left transition-colors",
        active
          ? "bg-[var(--accent-soft)] font-semibold text-[var(--accent-primary)]"
          : "text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)]",
      )}
    >
      <span className="min-w-0">
        <span className="block truncate font-mono font-sans! text-xs">
          {truncate(report.title ?? report.filename, 40)}
        </span>
        <span className="block truncate font-mono font-sans! text-xs text-[var(--text-muted)]">
          {report.date ?? "—"} · {formatBytes(report.size)}
        </span>
      </span>
    </button>
  );
}
