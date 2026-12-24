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
  variant = "segmented",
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

  // Kacheln: ab 8 Tabs kompakte Breite (min-w-58/px-1.5), sonst klassisch 58px/px-1.
  const tileSizeClass = items.length >= 8 ? "min-w-[58px] px-1.5" : "min-w-[58px] px-1";

  return (
    <div
      role="tablist"
      id={id}
      aria-label={ariaLabel}
      onKeyDown={onKeyDown}
      className={cn(
        variant === "segmented" &&
          "os-tabs inline-flex items-center gap-1 p-1 rounded-[var(--ds-radius-md)] bg-[var(--ds-bg-subtle)] border border-[var(--ds-border)]",
        variant === "underline" && "os-tabs inline-flex items-end gap-4 border-b border-[var(--ds-border)]",
        variant === "tiles" && "os-tabs inline-flex flex-wrap items-stretch gap-2",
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
            title={item.title ?? (variant === "tiles" && typeof item.label === "string" ? item.label : undefined)}
            onClick={() => onChange(item.id)}
            className={cn(
              "os-tab transition-all cursor-pointer select-none whitespace-nowrap",
              ...(variant === "segmented"
                ? [
                    "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--ds-tab-radius,var(--ds-radius-sm))] text-xs font-medium",
                    active
                      ? "is-active bg-[var(--ds-tab-active-bg,var(--ds-bg-surface))] text-[var(--ds-text-primary)] shadow-[var(--ds-shadow-xs)] border border-[var(--ds-border)] font-semibold"
                      : "text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)] border border-transparent",
                  ]
                : variant === "underline"
                  ? [
                      "inline-flex items-center gap-1.5 px-1 py-2 text-xs font-medium border-b-2 -mb-px",
                      active
                        ? "is-active border-[var(--ds-accent)] text-[var(--ds-text-primary)] font-semibold"
                        : "border-transparent text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
                    ]
                  : [
                      // V1: klassische Kader-Kachel — 40px Icons + roter aktiver Text wie in /legacy.
                      "font-mono font-sans! os-tab-tile inline-flex h-[68px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[var(--ds-tab-radius,var(--ds-radius-md))] border-2 py-1 text-xs font-bold tracking-tight [&>img]:h-10 [&>img]:w-10 [&>svg]:h-6 [&>svg]:w-6",
                      tileSizeClass,
                      active
                        ? "is-active bg-[var(--ds-tab-active-bg,var(--ds-bg-surface))] text-[var(--ds-accent)] border-[var(--ds-text-primary)]"
                        : "bg-transparent text-[var(--ds-text-muted)] border-transparent hover:text-[var(--ds-text-primary)] hover:border-[var(--ds-border)]",
                    ]),
            )}
          >
            {item.icon}
            <span>{item.label}</span>
            {/* Kacheln im Kopf bleiben ohne Zähler, damit alle Icons auf gleicher Höhe sitzen. */}
            {item.badge !== undefined && variant !== "tiles" && (
              <span
                className={cn(
                  "font-mono font-sans! px-1.5 py-0.2 rounded-[var(--ds-badge-radius,var(--ds-radius-full))] text-xs",
                  active
                    ? "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] font-bold"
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
