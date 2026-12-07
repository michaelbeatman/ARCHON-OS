import React from "react";
import { cn } from "@/lib/cn";

export interface FilterBarProps extends React.HTMLAttributes<HTMLDivElement> {
  actions?: React.ReactNode;
}

export function FilterBar({ className, actions, children, ...props }: FilterBarProps) {
  return (
    <div
      className={cn(
        "os-filter-bar shrink-0 px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--surface-card)]/90 flex items-center justify-between gap-2 flex-wrap",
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
      className={cn(
        "os-filter-pill px-3 py-1.5 rounded-[var(--radius-md)] text-xs transition cursor-pointer inline-flex items-center gap-1.5",
        active
          ? "is-active font-semibold bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] shadow-[var(--shadow-xs)]"
          : "font-medium border border-[var(--border-subtle)] bg-[var(--surface-card)] hover:bg-[var(--surface-muted)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
        className,
      )}
      {...props}
    >
      <span>{children}</span>
      {count !== undefined && (
        <span
          className={cn(
            "px-1.5 py-0.2 rounded-full text-[10px] font-mono",
            active ? "bg-white/20" : "bg-[var(--surface-muted)] text-[var(--text-muted)]",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
}
