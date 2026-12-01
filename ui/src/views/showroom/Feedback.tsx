import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Lock, XCircle } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { gateReason } from "./errors";
import type { ActionError } from "./errors";

type Tone = "info" | "success" | "warning" | "danger";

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

export function ShowroomBanner({
  tone = "info",
  title,
  children,
  onDismiss,
  className,
}: {
  tone?: Tone;
  title?: string;
  children?: React.ReactNode;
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
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold">{title}</p>}
        {children && <div className="break-words text-[var(--text-secondary)]">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 cursor-pointer rounded-[var(--radius-xs)] px-1 font-mono text-[10px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
        >
          schließen
        </button>
      )}
    </div>
  );
}

/**
 * Rendered for 401/403/503. These showroom endpoints are admin-gated
 * (`require_admin_or_503`), so a closed gate is a normal, expected state.
 */
export function GateHint({ error }: { error: ActionError }) {
  if (error.status !== 401 && error.status !== 403 && error.status !== 503) {
    return (
      <ShowroomBanner tone="danger" title="Fehler">
        {error.message}
      </ShowroomBanner>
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
 * Two-step confirmation for irreversible actions. The confirm button only
 * unlocks after the checkbox is ticked — required for `purge`.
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
  description: React.ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  requireAcknowledge?: boolean;
  acknowledgeLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  // Step 2 of the purge confirmation: the checkbox must be ticked first.
  const [acknowledged, setAcknowledged] = useState(false);

  useEffect(() => {
    if (!open) setAcknowledged(false);
  }, [open]);

  if (!open) return null;
  const confirmDisabled = busy || (requireAcknowledge && !acknowledged);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--surface-canvas)]/80 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md space-y-3 rounded-[var(--radius-lg)] border border-[var(--border-default)] bg-[var(--surface-card)] p-4 shadow-[var(--shadow-lg)]"
      >
        <div className="flex items-start gap-2">
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-danger)]"
            aria-hidden="true"
          />
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h2>
        </div>
        <div className="break-words text-xs leading-relaxed text-[var(--text-secondary)]">
          {description}
        </div>

        {requireAcknowledge && (
          <label className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.currentTarget.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--status-danger)]"
            />
            <span className="text-[11px] leading-relaxed text-[var(--text-primary)]">
              {acknowledgeLabel}
            </span>
          </label>
        )}

        <div className="flex items-center justify-end gap-1.5 pt-1">
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onConfirm}
            disabled={confirmDisabled}
            title={
              requireAcknowledge && !acknowledged
                ? "Bestätigungs-Häkchen zuerst setzen"
                : undefined
            }
          >
            {busy ? "…" : confirmLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
