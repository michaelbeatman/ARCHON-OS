import React from "react";
import { cn } from "@/lib/cn";

export interface TabItem<T extends string> {
  id: T;
  label: string;
  title?: string;
  icon?: React.ReactNode;
  badge?: string | number;
}

export type TabsVariant = "segmented" | "underline" | "tiles";

export interface TabsProps<T extends string> {
  items: ReadonlyArray<TabItem<T>>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /**
   * Darstellungsvariante (DS-1). Default "segmented" = bisheriges Aussehen
   * (rueckwaertskompatibel). "underline" = klassische Text-Tabs mit
   * Akzentlinie; "tiles" = kartenartige Auswahl-Kacheln.
   */
  variant?: TabsVariant;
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
  variant: _variant = "underline",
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

  // C7: Einheitlicher ruhiger Unterstrich-Stil fuer alle Reiter (segmented/underline/tiles).
  return (
    <div
      role="tablist"
      id={id}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        "os-tabs inline-flex items-end gap-4 border-b border-[var(--ds-border)]",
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
            title={item.title ?? (typeof item.label === "string" ? item.label : undefined)}
            onClick={() => onChange(item.id)}
            className={cn(
              "os-tab inline-flex items-center gap-1.5 px-1 py-2 text-sm font-medium border-b-2 -mb-px transition-colors cursor-pointer select-none whitespace-nowrap [&>img]:h-4 [&>img]:w-4 [&>svg]:h-4 [&>svg]:w-4",
              active
                ? "is-active border-[var(--ds-text-primary)] text-[var(--ds-text-primary)] font-semibold"
                : "border-transparent text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {item.badge !== undefined && (
              <span
                className={cn(
                  "px-1.5 py-0.5 rounded-[var(--ds-badge-radius,var(--ds-radius-full))] text-xs tabular-nums",
                  active
                    ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-primary)] font-semibold"
                    : "bg-[var(--ds-bg-subtle)]/70 text-[var(--ds-text-muted)]",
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
