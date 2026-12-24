/* Small presentational helpers shared by the boardroom panels.
 *
 * DS-3: Banner rendern über den zentralen Banner-Baustein; Markdown läuft
 * über die zentrale MarkdownView. Hier bleiben die boardroom-spezifische
 * Fehlerklassifikation (401/403/503-Split), der Copy-Knopf mit Label und
 * die Panel-Überschrift als Fach-Wrapper.
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import { useCallback, useState } from "react";
import { Check, Copy } from "lucide-react";
import { Banner as DsBanner, Button, MarkdownView } from "@/components/ui";
import { cn } from "@/lib/cn";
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
 * Markdown body (zentral: MarkdownView)
 * -------------------------------------------------------------------------- */

/** Renders markdown text through the shared, element-only renderer. */
export function MarkdownBody({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null;
  return <MarkdownView text={text} className={cn("select-text", className)} />;
}

/* -------------------------------------------------------------------------- *
 * Errors (zentral: Banner)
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
    <DsBanner
      tone={blocking ? "warning" : "danger"}
      title={KIND_LABEL[error.kind]}
      description={error.message}
      onDismiss={onDismiss}
    >
      {hint && <p className="mt-0.5 text-xs leading-snug opacity-80">{hint}</p>}
    </DsBanner>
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
  return (
    <DsBanner tone={tone} description={text} onDismiss={onDismiss} />
  );
}

/* -------------------------------------------------------------------------- *
 * Misc
 * -------------------------------------------------------------------------- */

export function FieldLabel({ children, htmlFor }: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <label
      htmlFor={htmlFor}
      className="mb-1 block font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]"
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
    <div className="mb-2 flex items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <h3 className="truncate font-mono font-sans! text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]">
          {title}
        </h3>
        {badge}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
    </div>
  );
}
