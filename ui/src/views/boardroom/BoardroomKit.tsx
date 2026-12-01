/* Small presentational helpers shared by the boardroom panels.
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import { useCallback, useMemo, useState } from "react";
import { AlertTriangle, Check, Copy, Info, ShieldAlert, X } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { MarkdownView } from "@/views/research/MarkdownView";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import type { BoardroomError, BoardroomErrorKind } from "./contracts";

/* -------------------------------------------------------------------------- *
 * Copy
 * -------------------------------------------------------------------------- */

export function CopyButton({
  text,
  label,
  copiedLabel,
  disabled,
}: {
  text: string;
  label: string;
  copiedLabel: string;
  disabled?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const onCopy = useCallback(async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }, [text]);

  return (
    <Button
      size="xs"
      variant="secondary"
      onClick={() => void onCopy()}
      disabled={disabled || !text}
      title={label}
      aria-label={label}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
      <span>{copied ? copiedLabel : label}</span>
    </Button>
  );
}

/* -------------------------------------------------------------------------- *
 * Markdown body
 * -------------------------------------------------------------------------- */

/** Renders markdown text through the shared, element-only renderer. */
export function MarkdownBody({ text, className }: { text: string; className?: string }) {
  const blocks = useMemo(() => (text.trim() ? parseMarkdownBlocks(text) : []), [text]);
  if (blocks.length === 0) return null;
  return (
    <div className={cn("select-text", className)}>
      <MarkdownView blocks={blocks} />
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Errors
 * -------------------------------------------------------------------------- */

const KIND_LABEL: Record<BoardroomErrorKind, string> = {
  auth: "Sitzung abgelaufen (401)",
  forbidden: "Viewer-Rolle — Schreibzugriff gesperrt (403)",
  admin: "Admin-Rolle erforderlich (503)",
  notfound: "Nicht gefunden (404)",
  toolarge: "Datei zu groß (413)",
  network: "Netzwerk- oder Verbindungsfehler",
  unknown: "Fehler",
};

const KIND_HINT: Partial<Record<BoardroomErrorKind, string>> = {
  auth: "Bitte erneut anmelden und die Ansicht neu laden.",
  forbidden: "Diese Ansicht schreibt Daten. Die Rolle „Viewer“ ist schreibgeschützt.",
  admin: "Der Boardroom prüft die Admin-Rolle serverseitig (require_admin_or_503).",
  toolarge: "Anhänge sind auf 25 MB begrenzt.",
};

/** HTTP errors from the boardroom endpoints, with the 401/403/503 split. */
export function ErrorBanner({
  error,
  onDismiss,
}: {
  error: BoardroomError | null;
  onDismiss?: () => void;
}) {
  if (!error) return null;
  const blocking = error.kind === "admin" || error.kind === "forbidden" || error.kind === "auth";
  const hint = KIND_HINT[error.kind];

  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[11.5px]",
        blocking
          ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
          : "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
      )}
    >
      <ShieldAlert className="w-3.5 h-3.5 mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 space-y-0.5">
        <div className="font-semibold">{KIND_LABEL[error.kind]}</div>
        <div className="break-words opacity-90">{error.message}</div>
        {hint && <div className="opacity-75">{hint}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
          aria-label="Hinweis schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/** Non-blocking notice. `tone="warning"` is used for Zero-Egress blocks. */
export function NoticeBanner({
  text,
  tone = "info",
  onDismiss,
}: {
  text: string | null;
  tone?: "info" | "warning" | "success";
  onDismiss?: () => void;
}) {
  if (!text) return null;
  const palette =
    tone === "warning"
      ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
      : tone === "success"
        ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]"
        : "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]";
  const Icon = tone === "warning" ? AlertTriangle : Info;

  return (
    <div
      role="status"
      className={cn("flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-[11.5px]", palette)}
    >
      <Icon className="w-3.5 h-3.5 mt-0.5 shrink-0" />
      <div className="min-w-0 flex-1 break-words">{text}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
          aria-label="Hinweis schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Misc
 * -------------------------------------------------------------------------- */

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="block text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)] mb-1"
    >
      {children}
    </label>
  );
}

/** Section heading used by every panel. */
export function PanelHeading({
  title,
  badge,
  actions,
}: {
  title: string;
  badge?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 mb-2">
      <div className="flex items-center gap-2 min-w-0">
        <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-primary)] truncate">
          {title}
        </h3>
        {badge}
      </div>
      {actions && <div className="flex items-center gap-1.5 shrink-0">{actions}</div>}
    </div>
  );
}
