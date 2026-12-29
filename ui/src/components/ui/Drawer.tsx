import React, { useEffect } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";

export interface DrawerProps {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Aktionen in der Kopfzeile rechts (vor dem Schließen-Knopf). */
  headerActions?: React.ReactNode;
  /** Optionaler Footer (z. B. Aktions-Knöpfe) mit oberer Trennlinie. */
  footer?: React.ReactNode;
  children: React.ReactNode;
  /** Breitenklasse des Panels. Default: w-[420px] (max 92vw). */
  widthClassName?: string;
  className?: string;
}

/** Drawer — einheitlicher rechter Slide-Over (Detail-Ansichten). */
export function Drawer({ open, onClose, title, subtitle, headerActions, footer, children, widthClassName = "w-[420px]", className }: DrawerProps) {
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
      aria-label={typeof title === "string" ? title : "Detailansicht"}
      data-testid="ui.drawer.backdrop"
      data-state="open"
      className="archon-modal-layer archon-modal-shade fixed inset-0"
      onClick={onClose}
    >
      <aside
        data-testid="ui.drawer"
        onClick={(e) => e.stopPropagation()}
        className={cn(
          "os-drawer absolute right-0 top-0 flex h-full max-w-[92vw] flex-col border-l border-[var(--ds-border)] bg-[var(--ds-drawer-bg,var(--ds-bg-elevated))] text-[var(--ds-text-primary)] shadow-[var(--ds-shadow-lg)] animate-[ds-drawer-in_180ms_ease-out]",
          widthClassName,
          className,
        )}
      >
        {(title || subtitle || headerActions) && (
          <div className="flex items-start justify-between gap-3 border-b border-[var(--ds-border)] px-4 py-3 shrink-0">
            <div className="min-w-0">
              {title ? <h3 className="truncate text-base font-semibold tracking-tight">{title}</h3> : null}
              {subtitle ? <p className="mt-0.5 truncate text-xs text-[var(--ds-text-muted)]">{subtitle}</p> : null}
            </div>
            {headerActions ? <div className="flex shrink-0 items-center gap-0.5">{headerActions}</div> : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Schließen"
              className="shrink-0 cursor-pointer rounded-[var(--ds-radius-md)] p-1.5 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        <div className="flex-1 min-h-0 overflow-y-auto p-4">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-[var(--ds-border)] px-4 py-3 shrink-0">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}
