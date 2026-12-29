import React from "react";
import { cn } from "@/lib/cn";

export interface TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {
  /** Monospace-Schrift (z. B. für Code/JSON/YAML-Eingaben). */
  mono?: boolean;
}

/** Textarea — einheitliches mehrzeiliges Eingabefeld im Input-Styling. */
export const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, mono = false, rows = 4, ...props }, ref) => {
    return (
      <textarea
        ref={ref}
        rows={rows}
        className={cn(
          "os-textarea w-full resize-y rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-sm text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] shadow-none transition-colors",
          "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-text-primary)] focus:outline-none",
          mono && "font-mono text-xs leading-relaxed",
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";
