import React from "react";
import { cn } from "@/lib/cn";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "os-select h-8 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2.5 text-xs text-[var(--text-primary)] transition-colors cursor-pointer",
          "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none",
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);
Select.displayName = "Select";
