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
  /**
   * DOM id of the tablist. When set, every tab gets an `id` and an
   * `aria-controls` pointing at its panel (see `tabPanelProps`). Without it the
   * markup is unchanged.
   */
  id?: string;
  /** Accessible name of the tablist. */
  "aria-label"?: string;
}

/** Index the key moves to, or `-1` when the key is not a tablist key. */
export function nextTabIndex(key: string, current: number, count: number): number {
  if (count <= 0 || current < 0 || current >= count) return -1;
  switch (key) {
    case "ArrowRight":
      return (current + 1) % count;
    case "ArrowLeft":
      return (current - 1 + count) % count;
    case "Home":
      return 0;
    case "End":
      return count - 1;
    default:
      return -1;
  }
}

function safeIdPart(value: string): string {
  return value.replace(/[^A-Za-z0-9_-]/g, "_");
}

/** DOM id of one tab button. */
export function tabDomId(baseId: string, tabId: string): string {
  return `${baseId}-tab-${safeIdPart(tabId)}`;
}

/** DOM id of the panel belonging to one tab. */
export function tabPanelDomId(baseId: string, tabId: string): string {
  return `${baseId}-panel-${safeIdPart(tabId)}`;
}

/**
 * Props for the `<div role="tabpanel">` that belongs to one tab. Inactive
 * panels stay in the DOM as empty hidden elements so `aria-controls` always
 * resolves; mount the content only while active.
 */
export function tabPanelProps(baseId: string, tabId: string, active: boolean) {
  return {
    role: "tabpanel",
    id: tabPanelDomId(baseId, tabId),
    "aria-labelledby": tabDomId(baseId, tabId),
    hidden: !active,
  } as const;
}

export function Tabs<T extends string>({
  items,
  value,
  onChange,
  className,
  id,
  "aria-label": ariaLabel,
}: TabsProps<T>) {
  // Roving tabindex: ArrowLeft/ArrowRight/Home/End move selection and focus.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const current = items.findIndex((item) => item.id === value);
    const next = nextTabIndex(event.key, current, items.length);
    if (next < 0) return;
    event.preventDefault();
    const target = items[next];
    if (!target) return;
    if (target.id !== value) onChange(target.id);
    event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  };

  return (
    <div
      role="tablist"
      id={id}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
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
            id={id ? tabDomId(id, item.id) : undefined}
            aria-selected={active}
            aria-controls={id ? tabPanelDomId(id, item.id) : undefined}
            tabIndex={active ? 0 : -1}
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
