import React from "react";
import { cn } from "@/lib/cn";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "os-select h-9 rounded-[var(--ds-input-radius,var(--ds-radius-md))] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-surface))] px-2.5 text-sm text-[var(--ds-text-primary)] shadow-none transition-colors cursor-pointer",
          "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-text-primary)] focus:outline-none",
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
