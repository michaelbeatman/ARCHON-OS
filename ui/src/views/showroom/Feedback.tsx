import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Banner as DsBanner, Button, Modal, type BannerTone } from "@/components/ui";
import { gateReason } from "./errors";
import type { ActionError } from "./errors";

type Tone = BannerTone;

/** DS-3: dünner Wrapper über dem zentralen Banner. */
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
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {children}
    </DsBanner>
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
 * Two-step confirmation for irreversible actions (Fach-Wrapper auf dem
 * zentralen Modal, DS-3). The confirm button only unlocks after the
 * checkbox is ticked — required for `purge`.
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
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--ds-danger)]" aria-hidden="true" />
          {title}
        </span>
      }
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </Button>
          <Button
            variant="danger"
            size="sm"
            onClick={onConfirm}
            disabled={confirmDisabled}
            title={requireAcknowledge && !acknowledged ? "Bestätigungs-Häkchen zuerst setzen" : undefined}
          >
            {busy ? "…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <div className="break-words text-xs leading-relaxed text-[var(--ds-text-secondary)]">{description}</div>
        {requireAcknowledge && (
          <label className="flex items-start gap-2 rounded-[var(--ds-radius-sm)] border border-[color-mix(in_srgb,var(--ds-danger)_40%,transparent)] bg-[var(--ds-danger-soft)] p-2">
            <input
              type="checkbox"
              checked={acknowledged}
              onChange={(event) => setAcknowledged(event.currentTarget.checked)}
              className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--ds-danger)]"
            />
            <span className="text-xs leading-relaxed text-[var(--ds-text-primary)]">{acknowledgeLabel}</span>
          </label>
        )}
      </div>
    </Modal>
  );
}
