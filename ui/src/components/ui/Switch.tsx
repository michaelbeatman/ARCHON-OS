import React from "react";
import { cn } from "@/lib/cn";

export interface SwitchProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "value"> {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: React.ReactNode;
  description?: React.ReactNode;
}

/** Switch — zugänglicher Toggle (role="switch") mit Label/Description. */
export const Switch = React.forwardRef<HTMLButtonElement, SwitchProps>(
  ({ checked, onCheckedChange, label, description, disabled, className, id, ...props }, ref) => {
    const toggle = () => {
      if (!disabled) onCheckedChange(!checked);
    };
    return (
      <div data-testid="ui.switch" className={cn("os-switch flex items-center gap-2.5", className)}>
        <button
          ref={ref}
          type="button"
          role="switch"
          id={id}
          aria-checked={checked}
          disabled={disabled}
          onClick={toggle}
          className={cn(
            "relative h-5 w-9 shrink-0 cursor-pointer rounded-full border transition-colors",
            checked
              ? "border-transparent bg-[var(--ds-text-primary)]"
              : "border-[var(--ds-border-strong)] bg-[var(--ds-bg-subtle)]",
            disabled && "cursor-not-allowed opacity-50",
          )}
          {...props}
        >
          <span
            aria-hidden
            className={cn(
              "absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-[var(--ds-bg-surface)] shadow transition-all",
              checked ? "left-[18px]" : "left-[2px]",
            )}
          />
        </button>
        {(label || description) && (
          <div
            className={cn(
              "min-w-0",
              label ? "cursor-pointer" : undefined,
              disabled ? "cursor-not-allowed opacity-60" : undefined,
            )}
            onClick={toggle}
          >
            {label ? <div className="text-xs font-medium leading-tight text-[var(--ds-text-primary)]">{label}</div> : null}
            {description ? (
              <div className="text-xs leading-snug text-[var(--ds-text-muted)]">{description}</div>
            ) : null}
          </div>
        )}
      </div>
    );
  },
);
Switch.displayName = "Switch";
