import { Fragment, type ReactNode } from "react";
import {
  Check,
  Copy,
  Cpu,
  Download,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Terminal,
  Trash2,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { ERROR_RE, PREFIX_TAG_RE, TIMESTAMP_RE, WARN_RE } from "./shared";
import type { LogStreamController } from "./useLogStream";

function renderHighlightedLine(line: string): ReactNode {
  const prefixMatch = PREFIX_TAG_RE.exec(line);
  const prefixTag = prefixMatch ? prefixMatch[1] : null;
  const body = prefixMatch ? (prefixMatch[2] ?? "") : line;

  const segments = body.split(TIMESTAMP_RE);
  return (
    <>
      {prefixTag && <span className="font-bold text-[var(--status-info)] mr-1">{prefixTag}</span>}
      {segments.map((seg, idx) =>
        idx % 2 === 1 ? (
          <span key={idx} className="text-[var(--text-muted)]">
            {seg}
          </span>
        ) : (
          <Fragment key={idx}>{seg}</Fragment>
        ),
      )}
    </>
  );
}

interface LogConsolePanelProps {
  title: string;
  stream: LogStreamController;
}

export function LogConsolePanel({ title, stream }: LogConsolePanelProps) {
  const { t } = useI18n();

  return (
    <Card className="flex-1 min-w-0 flex flex-col overflow-hidden">
      <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={cn(
              "w-2 h-2 rounded-full shrink-0",
              stream.isPaused ? "bg-[var(--status-warning)]" : "bg-[var(--status-success)] animate-pulse",
            )}
          />
          <h2 className="text-xs sm:text-sm font-mono font-bold truncate text-[var(--text-primary)]">
            {title}
          </h2>
          {stream.liveMode === "live" && (
            <Badge tone="success" title="SSE-Live-Stream aktiv">
              <Radio className="w-3 h-3" />
              SSE live
            </Badge>
          )}
          {stream.liveMode === "polling" && stream.liveReason && (
            <Badge tone="neutral" className="hidden md:inline-flex" title={stream.liveReason}>
              Polling 2.5s
            </Badge>
          )}
          {stream.metrics && (
            <Badge tone="info" className="hidden md:inline-flex">
              <Cpu className="w-3 h-3" />
              {(stream.metrics.cpu ?? 0).toFixed(1)}% · {(stream.metrics.memory_mb ?? 0).toFixed(0)} MB
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="w-40 sm:w-48">
            <Input
              value={stream.logSearch}
              onChange={(e) => stream.setLogSearch(e.target.value)}
              placeholder={t("view.log_stream.ph_log_filter", "In Logs filtern...")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="font-mono"
            />
          </div>

          <div className="inline-flex items-center p-0.5 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)] font-mono">
            {(["ALL", "ERROR", "WARN"] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => stream.setLogLevel(lvl)}
                className={cn(
                  "px-2 py-1 rounded-[var(--radius-xs)] text-[11px] font-bold transition-colors cursor-pointer",
                  stream.logLevel === lvl
                    ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                )}
              >
                {lvl === "ERROR" ? "ERR" : lvl}
              </button>
            ))}
          </div>

          <Select
            aria-label="Tail-Zeilen"
            value={String(stream.tailCount)}
            onChange={(e) => stream.setTailCount(Number(e.target.value) || 250)}
            className="font-mono"
          >
            <option value="100">100</option>
            <option value="250">250</option>
            <option value="500">500</option>
          </Select>

          <Button
            size="sm"
            variant="secondary"
            className={cn(
              stream.isPaused &&
                "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]",
            )}
            onClick={() => stream.setIsPaused((p) => !p)}
          >
            {stream.isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            {stream.isPaused ? "Fortsetzen" : "Live"}
          </Button>

          <Button
            size="icon"
            variant="secondary"
            title={t("view.log_stream.title_clear_logs", "Logs leeren")}
            onClick={() => stream.setRawLogs("")}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {!stream.autoScroll && stream.filteredLines.length > 0 && (
        <button
          type="button"
          onClick={() => {
            stream.setAutoScroll(true);
            if (stream.terminalRef.current) {
              stream.terminalRef.current.scrollTop = stream.terminalRef.current.scrollHeight;
            }
          }}
          className="w-full py-1 px-3 text-[11px] font-mono font-semibold bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-b border-[var(--status-warning-border)] cursor-pointer text-center shrink-0"
        >
          Auto-Scroll pausiert — klicken oder nach unten scrollen zum Fortsetzen
        </button>
      )}

      <div
        ref={stream.terminalRef}
        onScroll={stream.handleTerminalScroll}
        className="flex-1 min-h-0 overflow-y-auto archon-scroll bg-[var(--surface-canvas)] p-3 font-mono text-[11.5px] leading-relaxed select-text"
      >
        {stream.logsError && !stream.rawLogs && (
          <EmptyState
            icon={<ShieldAlert className="w-4 h-4 text-[var(--status-danger)]" />}
            title="Log-Stream nicht erreichbar"
            description={stream.logsError}
            action={
              <Button size="xs" onClick={() => void stream.fetchLogsOnce()}>
                <RefreshCw className="w-3 h-3" /> Erneut versuchen
              </Button>
            }
          />
        )}

        {stream.logsLoading && !stream.rawLogs && !stream.logsError && (
          <div className="space-y-2 p-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        )}

        {!stream.logsLoading && !stream.logsError && stream.filteredLines.length === 0 && (
          <EmptyState
            icon={<Terminal className="w-4 h-4" />}
            title={stream.rawLogs ? "Keine Zeilen passen zum Filter" : "Noch keine Log-Einträge vorhanden"}
            description={
              stream.rawLogs ? "Passe Suchbegriff oder Log-Level-Filter an." : "Warte auf eingehende Log-Zeilen..."
            }
          />
        )}

        {stream.filteredLines.length > 0 && (
          <div className="space-y-0.5">
            {stream.filteredLines.map((line, idx) => {
              const isErr = ERROR_RE.test(line);
              const isWarn = !isErr && WARN_RE.test(line);
              return (
                <div
                  key={idx}
                  className={cn(
                    "group flex items-start gap-2 px-2 py-0.5 rounded-[var(--radius-xs)] transition-colors",
                    isErr &&
                      "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-l-2 border-[var(--status-danger)] font-semibold",
                    isWarn &&
                      "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-l-2 border-[var(--status-warning)]",
                    !isErr && !isWarn && "text-[var(--text-primary)] hover:bg-[var(--surface-muted)]",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => void stream.handleCopyLine(line, idx)}
                    title="Zeile kopieren"
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0 mt-0.5 p-0.5 rounded hover:bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer select-none"
                  >
                    {stream.copiedLineIndex === idx ? (
                      <Check className="w-3 h-3 text-[var(--status-success)]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                  <span className="shrink-0 w-8 text-right text-[10px] text-[var(--text-muted)] select-none pt-0.5">
                    {String(idx + 1).padStart(3, "0")}
                  </span>
                  <span className="flex-1 whitespace-pre-wrap break-all">{renderHighlightedLine(line)}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="px-3.5 py-2 border-t border-[var(--border-subtle)] bg-[var(--surface-card)] flex items-center justify-between gap-3 text-xs font-mono text-[var(--text-muted)] shrink-0">
        <div className="flex items-center gap-4">
          <span>{stream.filteredLines.length} Zeilen angezeigt</span>
          <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={stream.autoScroll}
              onChange={(e) => stream.setAutoScroll(e.target.checked)}
              className="accent-[var(--accent-primary)] cursor-pointer"
            />
            <span>{t("view.log_stream.auto_scroll", "Auto-Scroll")}</span>
          </label>
        </div>
        <Button size="xs" variant="ghost" disabled={!stream.rawLogs} onClick={stream.handleDownloadLogs}>
          <Download className="w-3.5 h-3.5" />
          Export (.log)
        </Button>
      </div>
    </Card>
  );
}
