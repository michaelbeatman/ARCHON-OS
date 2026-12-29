import React from "react";
import { cn } from "@/lib/cn";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "success";
export type ButtonSize = "xs" | "sm" | "md" | "icon";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  // V1-Farb-DNA: Primary ist tiefes Schwarz (Dark: helles Weiß) — das
  // Archon-Rot bleibt der Akzent (Links, aktive Tabs, Badges).
  primary:
    "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)] hover:opacity-90 border border-transparent shadow-[var(--ds-shadow-xs)]",
  secondary:
    "bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)] border border-[var(--ds-border-strong)] shadow-[var(--ds-shadow-xs)]",
  ghost:
    "bg-transparent text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)] border border-transparent",
  danger:
    "bg-[var(--ds-danger)] text-[var(--ds-on-accent)] hover:opacity-90 border border-transparent shadow-[var(--ds-shadow-xs)]",
  success:
    "bg-[var(--ds-success)] text-[var(--ds-on-accent)] hover:opacity-90 border border-transparent shadow-[var(--ds-shadow-xs)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-xs rounded-[var(--ds-btn-radius,var(--ds-radius-sm))] gap-1.5",
  sm: "h-8 px-3 text-xs rounded-[var(--ds-btn-radius,var(--ds-radius-md))] gap-1.5",
  md: "h-9 px-4 text-sm rounded-[var(--ds-btn-radius,var(--ds-radius-md))] gap-2",
  icon: "h-8 w-8 p-0 rounded-[var(--ds-btn-radius,var(--ds-radius-md))] justify-center",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size = "sm", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "os-btn inline-flex items-center font-medium transition-colors cursor-pointer select-none",
          "disabled:opacity-50 disabled:pointer-events-none",
          VARIANT_CLASSES[variant],
          SIZE_CLASSES[size],
          className,
        )}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";
