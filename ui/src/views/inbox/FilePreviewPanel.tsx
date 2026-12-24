import { useMemo, useState } from "react";
import { Copy, FileCode2, FileText, X } from "lucide-react";
import { Badge, Button, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { InboxChannel, InboxItem } from "@/lib/api";
import { AdminGateHint } from "./Feedback";
import { Banner } from "@/components/ui";
import {
  type InboxAnnotation,
  type MarkerColor,
  type TFn,
  formatWhen,
  hasInlineBody,
  isPreviewablePath,
  itemBody,
  itemTitle,
  looksStructured,
} from "./shared";
import { MarkerDots, PinButton } from "./InboxItemRow";

type BodyMode = "formatted" | "raw";

/**
 * Safe preview. Never injects HTML: structured/console payloads go into a
 * `<pre class="select-text">`, everything else into a wrapping `<pre>` as well,
 * so no markup is ever interpreted.
 */
export function FilePreviewPanel({
  item,
  channel,
  annotation,
  fileBody,
  fileLoading,
  fileError,
  fileGate,
  onClose,
  onToggleColor,
  onTogglePin,
  onRemoveMarker,
  t,
}: {
  item: InboxItem | null;
  channel: InboxChannel | null;
  annotation?: InboxAnnotation;
  fileBody: string;
  fileLoading: boolean;
  fileError: string | null;
  fileGate: "unknown" | "ok" | "locked";
  onClose: () => void;
  onToggleColor: (color: MarkerColor) => void;
  onTogglePin: () => void;
  onRemoveMarker: () => void;
  t: TFn;
}) {
  const [mode, setMode] = useState<BodyMode>("formatted");
  const [copied, setCopied] = useState(false);

  const inlineBody = item ? itemBody(item) : "";
  const usesFile = Boolean(item && !hasInlineBody(item) && isPreviewablePath(item.path));
  const body = usesFile ? fileBody : inlineBody;
  const structured = useMemo(() => looksStructured(body), [body]);
  const effectiveMode: BodyMode = structured ? mode : "raw";

  if (!item || !channel) {
    return (
      <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-1 rounded-[var(--radius-md)] border border-dashed border-[var(--border-default)] p-6 text-center">
        <FileText className="h-7 w-7 text-[var(--text-muted)]" />
        <p className="text-xs font-semibold text-[var(--text-primary)]">
          {t("view.inbox.no_selection", "Keine Nachricht ausgewählt")}
        </p>
        <p className="max-w-xs text-xs leading-relaxed text-[var(--text-muted)]">
          {t(
            "view.inbox.no_selection_hint",
            "Wähle links eine Nachricht aus, um Inhalt und Metadaten zu sehen.",
          )}
        </p>
      </div>
    );
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone="accent">{channel}</Badge>
            {item.badge && (
              <Badge tone="neutral" className="font-mono font-sans! text-xs">
                {item.badge}
              </Badge>
            )}
            {item.security_status && (
              <Badge tone={item.security_status === "clean" ? "success" : "warning"}>
                {item.security_status}
              </Badge>
            )}
            <span className="font-mono font-sans! text-xs text-[var(--text-muted)]">{formatWhen(item)}</span>
          </div>
          <h3 className="break-words text-sm font-semibold text-[var(--text-primary)]">
            {itemTitle(item)}
          </h3>
          {item.sender && (
            <p className="text-xs text-[var(--text-secondary)]">
              <span className="text-[var(--text-muted)]">{t("view.inbox.from_label", "Von")}: </span>
              {item.sender}
            </p>
          )}
          {item.path && (
            <p className="break-all font-mono font-sans! text-xs text-[var(--text-muted)]">
              <span>{t("view.inbox.source_label", "Quelle")}: </span>
              {item.path}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <PinButton pinned={annotation?.pinned} onToggle={onTogglePin} />
          <Button variant="ghost" size="icon" onClick={onClose} title={t("view.inbox.close", "Schließen")}>
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--border-subtle)] py-1.5">
        <MarkerDots active={annotation?.color} onToggle={onToggleColor} />
        {annotation?.color && (
          <Button variant="ghost" size="xs" onClick={onRemoveMarker}>
            {t("view.inbox.color_reset", "Markierung entfernen")}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-1">
          {structured && (
            <div className="inline-flex items-center gap-0.5 rounded-[var(--radius-sm)] bg-[var(--surface-muted)] p-0.5">
              {(["formatted", "raw"] as BodyMode[]).map((option) => (
                <button
                  key={option}
                  type="button"
                  onClick={() => setMode(option)}
                  aria-pressed={effectiveMode === option}
                  className={cn(
                    "rounded-[var(--radius-xs)] px-2 py-0.5 text-xs transition-colors cursor-pointer",
                    effectiveMode === option
                      ? "bg-[var(--surface-card)] font-semibold text-[var(--text-primary)]"
                      : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                  )}
                >
                  {option === "formatted"
                    ? t("view.inbox.view_formatted", "Formatiert")
                    : t("view.inbox.view_raw", "Roh")}
                </button>
              ))}
            </div>
          )}
          <Button variant="secondary" size="xs" onClick={copy} disabled={!body}>
            <Copy className="mr-1 h-3 w-3" />
            {copied ? "kopiert" : t("view.inbox.copy_title", "Kopieren")}
          </Button>
        </div>
      </div>

      {fileGate === "locked" && fileError && (
        <AdminGateHint status={fileError.includes("503") ? 503 : 403} message={fileError} />
      )}
      {fileGate !== "locked" && fileError && (
        <Banner tone="danger" title="Datei nicht lesbar">
          {fileError}
        </Banner>
      )}
      {!usesFile && !isPreviewablePath(item.path) && !hasInlineBody(item) && (
        <Banner tone="info">
          Für diese Quelle gibt es keinen Dateiinhalt (Pseudopfad <code>{item.path ?? "—"}</code>).
        </Banner>
      )}

      <div className="min-h-0 flex-1 overflow-auto rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-3">
        {usesFile && fileLoading ? (
          <div className="space-y-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-5/6" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        ) : body ? (
          <pre
            className={cn(
              "select-text whitespace-pre-wrap break-words font-mono font-sans! text-xs leading-relaxed text-[var(--text-primary)]",
              !structured && "font-sans text-xs",
            )}
          >
            {effectiveMode === "formatted" && structured ? prettyJson(body) : body}
          </pre>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <FileCode2 className="h-3.5 w-3.5" />
            Kein Inhalt vorhanden.
          </div>
        )}
      </div>
    </div>
  );
}

/** Pretty-prints JSON when possible, otherwise returns the text unchanged. */
function prettyJson(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return text;
  try {
    return JSON.stringify(JSON.parse(trimmed), null, 2);
  } catch {
    return text;
  }
}
