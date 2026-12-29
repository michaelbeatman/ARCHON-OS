import React from "react";
import { cn } from "@/lib/cn";

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, children, ...props }, ref) => {
    return (
      <select
        ref={ref}
        className={cn(
          "os-select h-9 max-w-full rounded-[var(--ds-input-radius,var(--ds-radius-md))] border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-page))] px-2.5 text-[13px] text-[var(--ds-text-primary)] transition-colors cursor-pointer",
          "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-accent)] focus:outline-none",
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
