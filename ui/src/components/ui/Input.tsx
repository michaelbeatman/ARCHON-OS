import React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, leadingIcon, ...props }, ref) => {
    if (!leadingIcon) {
      return (
        <input
          ref={ref}
          className={cn(
            "os-input h-9 w-full rounded-[var(--ds-input-radius,var(--ds-radius-md))] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-surface))] px-3 text-sm text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] shadow-none transition-colors",
            "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-text-primary)] focus:outline-none",
            className,
          )}
          {...props}
        />
      );
    }

    return (
      <div className="relative flex items-center w-full">
        <span className="pointer-events-none absolute left-2.5 text-[var(--ds-text-muted)] flex items-center">
          {leadingIcon}
        </span>
        <input
          ref={ref}
          className={cn(
            "os-input h-9 w-full rounded-[var(--ds-input-radius,var(--ds-radius-md))] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-surface))] pl-8 pr-3 text-sm text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] shadow-none transition-colors",
            "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-text-primary)] focus:outline-none",
            className,
          )}
          {...props}
        />
      </div>
    );
  },
);
Input.displayName = "Input";
