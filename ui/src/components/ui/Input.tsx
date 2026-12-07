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
            "os-input h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors",
            "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none",
            className,
          )}
          {...props}
        />
      );
    }

    return (
      <div className="relative flex items-center w-full">
        <span className="pointer-events-none absolute left-2.5 text-[var(--text-muted)] flex items-center">
          {leadingIcon}
        </span>
        <input
          ref={ref}
          className={cn(
            "os-input h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors",
            "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none",
            className,
          )}
          {...props}
        />
      </div>
    );
  },
);
Input.displayName = "Input";
