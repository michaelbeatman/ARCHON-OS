import { useState } from "react";
import { Button } from "./Button";
import { Modal } from "./Modal";

export interface ConfirmDialogProps {
  open: boolean;
  onClose: () => void;
  /** Darf asynchron sein — währenddessen Loading-Zustand (deaktivierte Knöpfe). */
  onConfirm: () => void | Promise<void>;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" färbt den Bestätigungs-Knopf rot (Löschen/Ausführen). */
  tone?: "default" | "danger";
  /** Externer Ladezustand (überschreibt den internen Promise-Zustand). */
  loading?: boolean;
}

/** ConfirmDialog — zentrales Bestätigungs-Modal (statt nativer confirm()). */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = "Bestätigen",
  cancelLabel = "Abbrechen",
  tone = "default",
  loading,
}: ConfirmDialogProps) {
  const [busy, setBusy] = useState(false);
  const effectiveLoading = loading ?? busy;

  const handleConfirm = async () => {
    try {
      const result = onConfirm();
      if (result instanceof Promise) {
        setBusy(true);
        await result;
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={effectiveLoading ? () => undefined : onClose}
      size="sm"
      title={title}
      subtitle={description}
      className="os-confirm-dialog"
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={onClose} disabled={effectiveLoading}>
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            size="sm"
            onClick={() => void handleConfirm()}
            disabled={effectiveLoading}
          >
            {effectiveLoading ? "Bitte warten…" : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-xs leading-relaxed text-[var(--ds-text-secondary)]">
        {description ?? "Bitte bestätige die Aktion."}
      </div>
    </Modal>
  );
}
