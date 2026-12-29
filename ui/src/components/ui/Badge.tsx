import React from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]",
  success:
    "bg-[var(--ds-success-soft)] text-[var(--ds-success)]",
  warning:
    "bg-[var(--ds-warning-soft)] text-[var(--ds-warning)]",
  danger:
    "bg-[var(--ds-danger-soft)] text-[var(--ds-danger)]",
  info:
    "bg-[var(--ds-info-soft)] text-[var(--ds-info)]",
  accent:
    "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)]",
};

export function Badge({ className, tone = "neutral", ...props }: BadgeProps) {
  return (
    <span
      data-testid="ui.badge"
      className={cn(
        "font-mono font-sans! os-badge inline-flex items-center gap-1 py-0.5 pr-2 pl-0! rounded-[64px] border-0! light:bg-white! text-xs font-semibold leading-none whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
