import React, { useEffect, useId } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "3xl" | "xl" | "2xl";
  footer?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ModalProps["size"]>, string> = {
  sm: "max-w-sm",
  md: "max-w-lg",
  lg: "max-w-2xl",
  "3xl": "max-w-3xl",
  xl: "max-w-4xl archon-modal-size-xl",
  "2xl": "max-w-6xl archon-modal-size-2xl",
};

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  size = "lg",
  footer,
  children,
  className,
}: ModalProps) {
  const headingId = useId();

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={headingId}
      data-testid="ui.modal.backdrop"
      data-state="open"
      onClick={onClose}
      className="archon-modal-layer archon-modal-shade fixed inset-0 flex items-center justify-center p-4"
    >
      <div
        data-testid="ui.modal"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "os-modal archon-modal-surface w-full max-h-[88vh] flex flex-col overflow-hidden rounded-[var(--ds-modal-radius,var(--ds-radius-lg))] border border-[var(--ds-modal-border,var(--ds-border))] bg-[var(--ds-modal-bg,var(--ds-bg-surface))] text-[var(--ds-text-primary)] shadow-[var(--ds-shadow-lg)]",
          SIZE_CLASSES[size],
          className,
        )}
      >
        <div className="archon-modal-header px-5 py-3.5 border-b border-[var(--ds-border)] flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 id={headingId} className="archon-modal-title text-[17px]! leading-snug font-semibold! tracking-tight! normal-case! break-words">
              {title}
            </h3>
            {subtitle ? (
              <div className="font-mono font-sans! text-xs text-[var(--ds-text-muted)] mt-0.5 truncate">{subtitle}</div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Schließen"
            className="archon-modal-close p-1.5 rounded-[var(--ds-radius-md)] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)] transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-5 custom-scrollbar">{children}</div>

        {footer ? (
          <div className="px-5 py-3 border-t border-[var(--ds-border)] flex items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
