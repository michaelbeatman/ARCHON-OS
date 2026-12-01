import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { TFn } from "@/views/credentials/shared";

export interface ConfirmDialogProps {
  t: TFn;
  tone: "danger" | "warning";
  title: string;
  body: string;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

/**
 * Two-step confirmation instead of `window.confirm`, so destructive actions
 * follow the design tokens and stay keyboard/AT accessible.
 */
export function ConfirmDialog({
  t,
  tone,
  title,
  body,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  const danger = tone === "danger";
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--surface-canvas)]/80 backdrop-blur-sm"
    >
      <Card className="w-full max-w-md shadow-[var(--shadow-lg)]">
        <div
          className={cn(
            "px-4 py-3 border-b flex items-center gap-2",
            danger
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]"
              : "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]",
          )}
        >
          <AlertTriangle
            className={cn(
              "w-4 h-4 shrink-0",
              danger ? "text-[var(--status-danger)]" : "text-[var(--status-warning)]",
            )}
          />
          <h2
            id="confirm-dialog-title"
            className={cn(
              "text-sm font-semibold",
              danger ? "text-[var(--status-danger)]" : "text-[var(--status-warning)]",
            )}
          >
            {title}
          </h2>
        </div>
        <p className="p-4 text-xs leading-relaxed text-[var(--text-secondary)] select-text">{body}</p>
        <div className="px-4 py-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={onCancel} disabled={busy}>
            {t("common.cancel", "Abbrechen")}
          </Button>
          <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} disabled={busy} autoFocus>
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {confirmLabel}
          </Button>
        </div>
      </Card>
    </div>
  );
}
