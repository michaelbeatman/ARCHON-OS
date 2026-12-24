import { useEffect, useState, type ReactNode } from "react";
import { AlertTriangle } from "lucide-react";
import { Banner as DsBanner, Button, Modal, type BannerTone } from "@/components/ui";
import { gateReason, payloadTooLargeReason, type ActionError } from "./errors";

export type Tone = BannerTone;

/** DS-3: dünner Wrapper über dem zentralen Banner. */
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
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {children}
    </DsBanner>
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
    <DsBanner
      tone="warning"
      title={`Zugriff eingeschränkt (HTTP ${error.status})`}
      description={gateReason(error.status)}
    >
      <p className="break-words font-mono font-sans! text-xs">{error.message}</p>
    </DsBanner>
  );
}

/**
 * Modal confirmation (Fach-Wrapper auf dem zentralen Modal, DS-3).
 * `requireAcknowledge` adds a checkbox that must be ticked before the
 * destructive button becomes clickable (two-step confirmation).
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

  const confirmDisabled = busy || (requireAcknowledge && !acknowledged);

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!busy) onCancel();
      }}
      size="sm"
      title={
        <span className="inline-flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--ds-warning)]" aria-hidden="true" />
          {title}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button variant="danger" size="sm" onClick={onConfirm} disabled={confirmDisabled}>
            {busy ? "Läuft…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="text-xs leading-relaxed text-[var(--ds-text-secondary)]">{description}</div>
        {requireAcknowledge && (
          <label className="flex cursor-pointer items-start gap-2 rounded-[var(--ds-radius-sm)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-2 text-xs leading-relaxed text-[var(--ds-text-secondary)]">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--ds-danger)]"
            />
            <span>{acknowledgeLabel}</span>
          </label>
        )}
      </div>
    </Modal>
  );
}
