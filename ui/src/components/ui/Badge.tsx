import React from "react";
import { cn } from "@/lib/cn";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] border-[var(--ds-border)]",
  success:
    "bg-[var(--ds-success-soft)] text-[var(--ds-success)] border-[var(--ds-success-border)]",
  warning:
    "bg-[var(--ds-warning-soft)] text-[var(--ds-warning)] border-[var(--ds-warning-border)]",
  danger:
    "bg-[var(--ds-danger-soft)] text-[var(--ds-danger)] border-[var(--ds-danger-border)]",
  info:
    "bg-[var(--ds-info-soft)] text-[var(--ds-info)] border-[var(--ds-info-border)]",
  accent:
    "bg-[var(--ds-accent-soft)] text-[var(--ds-accent)] border-[var(--ds-accent)]/30",
};

export function Badge({ className, tone = "neutral", ...props }: BadgeProps) {
  return (
    <span
      data-testid="ui.badge"
      className={cn(
        "font-mono font-sans! os-badge inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--ds-badge-radius,var(--ds-radius-full))] border text-xs font-semibold leading-none whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}
