import { useMemo, useState } from "react";
import {
  Archive,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FolderSearch,
  MonitorDown,
  Play,
  Terminal,
  Trash2,
  XCircle,
} from "lucide-react";
import { Badge, Button, EmptyState, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { GateHint, ShowroomBanner } from "./Feedback";
import type { ShowroomController } from "./useShowroom";
import {
  type TFn,
  copyToClipboard,
  downloadText,
  extBadge,
  formatBytes,
  isRunnable,
} from "./shared";

type ViewMode = "rendered" | "raw";

export function FileInspectorPanel({
  controller,
  t,
  onRequestDelete,
  onRequestPurge,
}: {
  controller: ShowroomController;
  t: TFn;
  onRequestDelete: () => void;
  onRequestPurge: () => void;
}) {
  const [mode, setMode] = useState<ViewMode>("rendered");
  const [copied, setCopied] = useState(false);

  const entry = controller.selectedEntry;
  const content = controller.fileContent;
  const body = content?.content ?? "";
  const isMarkdown = content?.type === "markdown";
  const isImage = content?.type === "image";
  const isPdf = content?.type === "pdf";
  const isHtml = content?.type === "html";
  const runnable = isRunnable(entry);

  const effectiveMode: ViewMode = isMarkdown || content?.type === "text" ? mode : "raw";

  const copy = async () => {
    const ok = await copyToClipboard(body);
    setCopied(ok);
    window.setTimeout(() => setCopied(false), 1500);
  };

  const badge = useMemo(() => (entry ? extBadge(entry) : null), [entry]);

  if (!entry) {
    return (
      <div className="flex h-full min-h-0 min-w-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
        <EmptyState
          icon={<FolderSearch className="h-10 w-10" />}
          title={t("view.showroom.placeholder_no_file", "Keine Datei ausgewählt")}
          description={t(
            "view.showroom.placeholder_hint",
            "Klicke links auf ein Projekt und öffne Zwischenberichte, Medien oder Endprodukte, um die Vorschau zu laden.",
          )}
        />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col gap-2 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-3">
      {/* header */}
      <div className="flex shrink-0 flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
        <div className="flex min-w-0 items-start gap-2">
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
                {entry.name}
              </span>
              {badge && (
                <Badge tone={badge.tone} className="font-mono font-sans! text-xs">
                  {badge.label}
                </Badge>
              )}
              <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                {formatBytes(content?.size ?? entry.size)}
              </span>
              {(content?.mtime ?? entry.date) && (
                <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {content?.mtime ?? entry.date}
                </span>
              )}
            </div>
            <p className="truncate font-mono font-sans! text-xs text-[var(--text-muted)]" title={entry.path}>
              {entry.path}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1">
          {(isMarkdown || content?.type === "text") && (
            <div className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] p-0.5">
              {(["rendered", "raw"] as ViewMode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMode(option)}
                  aria-pressed={effectiveMode === option}
                  className={cn(
                    "cursor-pointer rounded-[var(--radius-xs)] px-2 py-0.5 font-mono font-sans! text-xs transition-colors",
                    effectiveMode === option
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
          )}

          {runnable && (
            <Button
              variant="success"
              size="xs"
              onClick={() => void controller.runCode(entry.path)}
              disabled={controller.running}
              title={t("view.showroom.title_sandbox_run", "Code in isolierter Sandbox ausführen")}
            >
              <Play className={cn("mr-1 h-3 w-3", controller.running && "animate-pulse")} />
              {controller.running
                ? "Läuft…"
                : t("view.showroom.action_sandbox_run", "Sandbox Run")}
            </Button>
          )}

          <Button
            variant="secondary"
            size="icon"
            onClick={() => void copy()}
            disabled={!body}
            title={t("view.showroom.title_copy", "Inhalt in Zwischenablage kopieren")}
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => downloadText(content?.name ?? entry.name, body)}
            disabled={!body}
            title={t("view.showroom.title_download", "Datei herunterladen")}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => void controller.exportToDesktop(entry.path)}
            disabled={controller.busy !== null}
            title="Auf den Desktop exportieren"
          >
            <MonitorDown className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            onClick={() => void controller.archiveToObsidian(entry.name)}
            disabled={controller.busy !== null}
            title="Nach Obsidian archivieren"
          >
            <Archive className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="danger"
            size="icon"
            onClick={onRequestDelete}
            disabled={controller.busy !== null}
            title={t("view.showroom.title_delete", "In den Papierkorb verschieben")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
          <Button
            variant="danger"
            size="icon"
            onClick={onRequestPurge}
            disabled={controller.busy !== null}
            title={t("view.showroom.title_purge", "Endgültig vernichten")}
          >
            <XCircle className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      {copied && <ShowroomBanner tone="success">Inhalt in die Zwischenablage kopiert.</ShowroomBanner>}

      {/* viewer */}
      <div className="min-h-0 flex-1 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
        {controller.fileError ? (
          <GateHint error={controller.fileError} />
        ) : controller.fileLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-3/4" />
          </div>
        ) : isImage && content?.data_url ? (
          <div className="flex flex-col items-center justify-center gap-2">
            <img
              src={content.data_url}
              alt={content.name ?? entry.name}
              className="max-h-[65vh] max-w-full rounded-[var(--radius-sm)] border border-[var(--border-subtle)] object-contain"
            />
            <p className="font-mono font-sans! text-xs text-[var(--text-muted)]">
              {t("view.showroom.image_hint", "Tipp: Doppelklick für Großansicht")}
            </p>
          </div>
        ) : isPdf && content?.data_url ? (
          <div className="flex min-h-[60vh] flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">PDF</span>
              <a
                href={content.data_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-mono font-sans! text-xs text-[var(--accent-primary)] underline"
              >
                <ExternalLink className="h-3 w-3" />
                In neuem Tab öffnen
              </a>
            </div>
            <iframe
              title={content.name ?? entry.name}
              src={content.data_url}
              sandbox=""
              className="min-h-[60vh] w-full flex-1 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)]"
            />
          </div>
        ) : isHtml ? (
          <div className="flex min-h-[60vh] flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                {t("view.showroom.html_source_title", "HTML-Quelltext (wird nicht ausgeführt)")}
              </span>
              <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">
                Quelltextansicht — kein iframe, kein HTML-Injection
              </span>
            </div>
            <pre className="select-text max-h-[60vh] overflow-auto whitespace-pre-wrap break-words rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-2 font-mono font-sans! text-xs leading-relaxed text-[var(--text-primary)]">
              {body || "—"}
            </pre>
            <p className="font-mono font-sans! text-xs leading-relaxed text-[var(--text-muted)]">
              HTML wird hier bewusst als Quelltext gezeigt (kein HTML-Injection im React-UI).
            </p>
          </div>
        ) : (
          <pre className="select-text whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-primary)]">
            {body || "(Datei ist leer)"}
          </pre>
        )}
      </div>

      {/* run-code output */}
      {(controller.runResult || controller.runError || controller.running) && (
        <div className="shrink-0 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-muted)] p-2">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1">
            <div className="flex items-center gap-1.5">
              <Terminal className="h-3 w-3 text-[var(--text-muted)]" />
              <span className="font-mono font-sans! text-xs font-bold text-[var(--text-primary)]">
                {t("view.showroom.sandbox_output_title", "Sandbox Terminal Output")}
              </span>
              {controller.runResult?.duration_ms !== undefined && (
                <Badge tone="neutral" className="font-mono font-sans! text-xs">
                  {controller.runResult.duration_ms} ms
                </Badge>
              )}
              {controller.runResult?.status && (
                <Badge
                  tone={
                    controller.runResult.status === "success"
                      ? "success"
                      : controller.runResult.status === "timeout"
                        ? "warning"
                        : "danger"
                  }
                  className="font-mono font-sans! text-xs"
                >
                  {controller.runResult.status}
                </Badge>
              )}
            </div>
            <Button variant="ghost" size="xs" onClick={controller.clearRunResult}>
              schließen
            </Button>
          </div>
          {controller.runError ? (
            <ShowroomBanner tone="warning" className="mt-1">
              {controller.runError}
            </ShowroomBanner>
          ) : (
            <pre className="select-text mt-1 max-h-48 overflow-auto whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-secondary)]">
              {formatRunOutput(controller)}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function formatRunOutput(controller: ShowroomController): string {
  if (controller.running) return "Sandbox startet…";
  const result = controller.runResult;
  if (!result) return "";
  const lines = [
    `Exit Code: ${result.exit_code ?? "—"} (${(result.status ?? "?").toUpperCase()}) — ${
      result.duration_ms ?? 0
    } ms`,
    `Engine: ${result.engine ?? "—"} · Sprache: ${result.language ?? "—"}`,
    "─".repeat(52),
  ];
  if (result.stdout) lines.push(`STDOUT:\n${result.stdout}`);
  if (result.stderr) lines.push(`STDERR:\n${result.stderr}`);
  if (!result.stdout && !result.stderr) lines.push("(Keine Ausgabe auf STDOUT/STDERR)");
  return lines.join("\n");
}
