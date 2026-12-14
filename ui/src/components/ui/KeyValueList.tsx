import React, { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/cn";

export interface KeyValueItem {
  label: React.ReactNode;
  value: React.ReactNode;
  /** Wert in Monospace rendern (IDs, Pfade, Hashes …). */
  mono?: boolean;
  /** Zusätzlicher Klartext für den Copy-Knopf (sonst: String-Wert selbst). */
  copyValue?: string;
}

export interface KeyValueListProps extends React.HTMLAttributes<HTMLDivElement> {
  items: ReadonlyArray<KeyValueItem>;
}

/** KeyValueList — Label/Wert-Zeilen (Detail-Ansichten), optional mono + Copy. */
export function KeyValueList({ items, className, ...props }: KeyValueListProps) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);

  const copy = async (item: KeyValueItem, index: number) => {
    const text = item.copyValue ?? (typeof item.value === "string" ? item.value : null);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(index);
      window.setTimeout(() => setCopiedIndex((cur) => (cur === index ? null : cur)), 1500);
    } catch {
      /* Zwischenablage nicht verfügbar */
    }
  };

  return (
    <div className={cn("os-kv-list", className)} {...props}>
      {items.map((item, index) => {
        const copyable = Boolean(item.copyValue || typeof item.value === "string");
        return (
          <div
            key={index}
            className="flex items-baseline gap-3 border-b border-[var(--ds-border)] py-1.5 last:border-b-0"
          >
            <span className="w-40 shrink-0 truncate text-[11px] font-medium text-[var(--ds-text-muted)]">{item.label}</span>
            <span
              className={cn(
                "min-w-0 flex-1 break-words text-xs text-[var(--ds-text-primary)]",
                item.mono && "font-mono text-[11px]",
              )}
            >
              {item.value}
            </span>
            {copyable ? (
              <button
                type="button"
                onClick={() => void copy(item, index)}
                aria-label="Wert kopieren"
                title="Wert kopieren"
                className="shrink-0 cursor-pointer rounded p-1 text-[var(--ds-text-muted)] transition hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)]"
              >
                {copiedIndex === index ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ds-success)]" aria-hidden />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                )}
              </button>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
