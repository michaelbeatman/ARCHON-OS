import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Info, Lock, X, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { gateReason, payloadTooLargeReason, type ActionError } from "./errors";

export type Tone = "info" | "success" | "warning" | "danger";

const TONE_CLASS: Record<Tone, string> = {
  info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
  success:
    "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  danger:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

const TONE_ICON: Record<Tone, typeof Info> = {
  info: Info,
  success: CheckCircle2,
  warning: AlertTriangle,
  danger: XCircle,
};

export function LibraryBanner({
  tone = "info",
  title,
  children,
  onDismiss,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}) {
  const Icon = TONE_ICON[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs leading-relaxed",
        TONE_CLASS[tone],
        className,
      )}
    >
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="text-[var(--text-secondary)]">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hinweis schließen"
          className="shrink-0 cursor-pointer rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Renders 401/403/503 as an actionable hint and 413 as a size explanation —
 * everything else falls back to a plain danger banner.
 */
export function GateHint({ error }: { error: ActionError }) {
  if (error.status === 413) {
    return (
      <LibraryBanner tone="warning" title="Datei zu groß (HTTP 413)">
        {payloadTooLargeReason(error.maxBytes)}
      </LibraryBanner>
    );
  }

  if (error.status !== 401 && error.status !== 403 && error.status !== 503) {
    return (
      <LibraryBanner tone="danger" title="Fehler">
        {error.message}
      </LibraryBanner>
    );
  }

  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-3 text-xs">
      <div className="flex items-start gap-2">
        <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]" aria-hidden="true" />
        <div className="min-w-0 space-y-1">
          <p className="font-semibold text-[var(--status-warning)]">
            Zugriff eingeschränkt (HTTP {error.status})
          </p>
          <p className="text-[var(--text-secondary)]">{gateReason(error.status)}</p>
          <p className="break-words font-mono text-[10px] text-[var(--text-muted)]">
            {error.message}
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Modal confirmation. `requireAcknowledge` adds a checkbox that must be ticked
 * before the destructive button becomes clickable (two-step confirmation).
 */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Abbrechen",
  requireAcknowledge = false,
  acknowledgeLabel = "Ich verstehe, dass diese Aktion nicht rückgängig gemacht werden kann.",
  busy = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  requireAcknowledge?: boolean;
  acknowledgeLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) setAcknowledged(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmDisabled = busy || (requireAcknowledge && !acknowledged);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        className="w-full max-w-md space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-lg)]"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warning)]"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
        </div>

        <div className="text-xs leading-relaxed text-[var(--text-secondary)]">{description}</div>

        {requireAcknowledge && (
          <label className="flex cursor-pointer items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-2 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--status-danger)]"
            />
            <span>{acknowledgeLabel}</span>
          </label>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onConfirm}
            disabled={confirmDisabled}
          >
            {busy ? "Läuft…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
