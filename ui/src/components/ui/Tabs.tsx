import React from "react";
import { cn } from "@/lib/cn";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  title?: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export interface TabsProps<T extends string> {
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
}

export function Tabs<T extends string>({ items, value, onChange, className }: TabsProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        "os-tabs inline-flex items-center gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]",
        className,
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            role="tab"
            type="button"
            aria-selected={active}
            title={item.title}
            onClick={() => onChange(item.id)}
            className={cn(
              "os-tab inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-sm)] text-xs font-medium transition-all cursor-pointer select-none whitespace-nowrap",
              active
                ? "is-active bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] border border-[var(--border-subtle)] font-semibold"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={cn(
                  "px-1.5 py-0.2 rounded-[var(--radius-full)] text-[10px] font-mono",
                  active
                    ? "bg-[var(--accent-soft)] text-[var(--accent-primary)] font-bold"
                    : "bg-[var(--surface-subtle)]/70 text-[var(--text-muted)]",
                )}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
