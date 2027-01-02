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
    "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)] hover:opacity-90 border border-transparent",
  secondary:
    "bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)] hover:bg-[var(--ds-bg-subtle)] border border-[var(--ds-border-strong)]",
  ghost:
    "bg-transparent text-[var(--ds-text-secondary)] hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)] border border-transparent",
  danger:
    "bg-[var(--ds-danger-solid,var(--ds-danger))] text-[var(--ds-on-danger,var(--ds-on-accent))] hover:bg-[var(--ds-danger-solid-hover,var(--ds-danger))] border border-transparent",
  success:
    "bg-[var(--ds-success-solid,var(--ds-success))] text-[var(--ds-on-success,var(--ds-on-accent))] hover:bg-[var(--ds-success-solid-hover,var(--ds-success))] border border-transparent",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-7 gap-1.5",
  sm: "h-8 gap-1.5",
  md: "h-9 gap-2",
  icon: "h-8 w-8 justify-center",
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = "secondary", size = "sm", type = "button", ...props }, ref) => {
    return (
      <button
        ref={ref}
        type={type}
        className={cn(
          "os-btn ml-0! mt-0! inline-flex items-center rounded-[12px]! p-2.5! text-[14px]! leading-[1.3333] font-medium shadow-[var(--ds-shadow-button)]! transition-colors cursor-pointer select-none",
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
