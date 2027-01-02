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
          "os-textarea w-full resize-y border border-[var(--ds-border-strong)] bg-[var(--ds-bg-page)] px-3 py-2 text-xs text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] transition-colors rounded-[10px]! shadow-[var(--ds-shadow-inset)]",
          "hover:border-[var(--ds-accent)] focus:border-[var(--ds-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--ring-offset)]",
          mono && "font-mono text-xs leading-relaxed",
          className,
        )}
        {...props}
      />
    );
  },
);
Textarea.displayName = "Textarea";
