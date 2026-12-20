import React, { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export interface ActionMenuItem {
  label: React.ReactNode;
  icon?: React.ReactNode;
  onClick?: () => void;
  danger?: boolean;
  disabled?: boolean;
  /** Trennlinie statt Eintrag. */
  divider?: boolean;
}

export interface ActionMenuProps {
  /** Auslöser-Element (z. B. <Button>…</Button>) — Klick öffnet/schließt. */
  trigger: React.ReactNode;
  items: ReadonlyArray<ActionMenuItem>;
  align?: "start" | "end";
  className?: string;
}

/**
 * ActionMenu — kompaktes Dropdown-Menü. Schließt bei Outside-Click und
 * Escape; Einträge mit Icon, Danger-Färbung und Trennlinien möglich.
 */
export function ActionMenu({ trigger, items, align = "end", className }: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} data-testid="ui.action-menu" className={cn("os-action-menu relative inline-block", className)}>
      <div
        onClick={() => setOpen((v) => !v)}
        role="presentation"
        className="[&>*]:cursor-pointer"
      >
        {trigger}
      </div>
      {open ? (
        <div
          role="menu"
          className={cn(
            "os-action-menu-panel absolute top-full z-50 mt-1 min-w-[180px] rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-elevated)] p-1 shadow-[var(--ds-shadow-md)] animate-[ds-pop-in_120ms_ease-out]",
            align === "end" ? "right-0" : "left-0",
          )}
        >
          {items.map((item, index) =>
            item.divider ? (
              <div key={index} className="my-1 border-t border-[var(--ds-border)]" role="separator" />
            ) : (
              <button
                key={index}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick?.();
                }}
                className={cn(
                  "flex w-full cursor-pointer items-center gap-2 rounded-[var(--ds-radius-sm)] px-2 py-1.5 text-left text-xs transition",
                  item.danger
                    ? "text-[var(--ds-danger)] hover:bg-[var(--ds-danger-soft)]"
                    : "text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]",
                  item.disabled && "cursor-not-allowed opacity-50",
                )}
              >
                {item.icon ? <span className="flex shrink-0 items-center">{item.icon}</span> : null}
                <span className="min-w-0 truncate">{item.label}</span>
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
