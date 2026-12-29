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

const DOT_CLASSES: Record<BadgeTone, string> = {
  neutral: "bg-[var(--ds-text-muted)]",
  success: "bg-[var(--ds-success)]",
  warning: "bg-[var(--ds-warning)]",
  danger: "bg-[var(--ds-danger)]",
  info: "bg-[var(--ds-info)]",
  accent: "bg-[var(--ds-accent)]",
};

export function Badge({ className, tone = "neutral", children, ...props }: BadgeProps) {
  return (
    <span
      data-testid="ui.badge"
      className={cn(
        "os-badge inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[var(--ds-badge-radius,var(--ds-radius-full))] border text-xs font-medium leading-none whitespace-nowrap",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      <span className={cn("h-1.5 w-1.5 shrink-0 rounded-full", DOT_CLASSES[tone])} aria-hidden />
      {children}
    </span>
  );
}
