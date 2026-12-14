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
    "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)] hover:opacity-90 border border-transparent shadow-[var(--shadow-xs)]",
  secondary:
    "bg-[var(--surface-card)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] border border-[var(--border-default)] shadow-[var(--shadow-xs)]",
  ghost:
    "bg-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-muted)] hover:text-[var(--text-primary)] border border-transparent",
  danger:
    "bg-[var(--ds-danger)] text-[var(--ds-on-accent)] hover:opacity-90 border border-transparent shadow-[var(--shadow-xs)]",
  success:
    "bg-[var(--ds-success)] text-[var(--ds-on-accent)] hover:opacity-90 border border-transparent shadow-[var(--shadow-xs)]",
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  xs: "h-7 px-2.5 text-xs rounded-[var(--radius-sm)] gap-1.5",
  sm: "h-8 px-3 text-xs rounded-[var(--radius-md)] gap-1.5",
  md: "h-9 px-4 text-sm rounded-[var(--radius-md)] gap-2",
  icon: "h-8 w-8 p-0 rounded-[var(--radius-md)] justify-center",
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
