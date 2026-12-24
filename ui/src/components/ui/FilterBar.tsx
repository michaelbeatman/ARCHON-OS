import React from "react";
import { cn } from "@/lib/cn";

export interface FilterBarProps extends React.HTMLAttributes<HTMLDivElement> {
  actions?: React.ReactNode;
}

export function FilterBar({ className, actions, children, ...props }: FilterBarProps) {
  return (
    <div
      data-testid="ui.filter-bar"
      className={cn(
        "os-filter-bar shrink-0 px-4 py-2.5 border-b border-[var(--ds-border)] bg-[var(--ds-bg-surface)]/90 flex items-center justify-between gap-2 flex-wrap",
        className,
      )}
      {...props}
    >
      <div className="flex items-center gap-1.5 flex-wrap min-w-0">{children}</div>
      {actions ? <div className="flex items-center gap-2 shrink-0 flex-wrap">{actions}</div> : null}
    </div>
  );
}

export interface FilterPillProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean;
  count?: number | string;
}

export function FilterPill({ active, count, className, children, ...props }: FilterPillProps) {
  return (
    <button
      type="button"
      data-testid="ui.filter-pill"
      data-state={active ? "active" : "inactive"}
      className={cn(
        "os-filter-pill px-3 py-1.5 rounded-[var(--ds-filter-radius,var(--ds-radius-md))] text-xs transition cursor-pointer inline-flex items-center gap-1.5",
        active
          ? "is-active font-semibold bg-[var(--ds-accent)] text-[var(--ds-accent-fg)] shadow-[var(--ds-shadow-xs)]"
          : "font-medium border border-[var(--ds-border)] bg-[var(--ds-filter-bg,var(--ds-bg-surface))] hover:bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
        className,
      )}
      {...props}
    >
      <span>{children}</span>
      {count !== undefined && (
        <span
          className={cn(
            "font-mono font-sans! px-1.5 py-0.2 rounded-[var(--ds-radius-full)] text-xs",
            active
              ? "bg-[color-mix(in_srgb,var(--ds-on-accent)_20%,transparent)]"
              : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)]",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
