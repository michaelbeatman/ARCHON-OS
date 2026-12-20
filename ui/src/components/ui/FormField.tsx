import React from "react";
import { cn } from "@/lib/cn";

export interface FormFieldProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: React.ReactNode;
  /** `id` des zugehörigen Eingabefelds (für htmlFor). */
  htmlFor?: string;
  /** Hilfetext unter dem Feld (nur ohne error). */
  hint?: React.ReactNode;
  /** Fehlermeldung unter dem Feld (ersetzt den Hint, färbt die Label-Zeile). */
  error?: React.ReactNode;
  /** Pflichtfeld-Markierung (roter Stern am Label). */
  required?: boolean;
  children: React.ReactNode;
}

/** FormField — einheitlicher Wrapper für Label + Feld + Hint/Error. */
export function FormField({ label, htmlFor, hint, error, required, className, children, ...props }: FormFieldProps) {
  return (
    <div data-testid="ui.form-field" className={cn("os-form-field space-y-1.5", className)} {...props}>
      {label ? (
        <label
          htmlFor={htmlFor}
          className={cn(
            "block text-[11px] font-semibold leading-tight",
            error ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-secondary)]",
          )}
        >
          {label}
          {required ? <span className="ml-0.5 text-[var(--ds-danger)]" aria-hidden> *</span> : null}
        </label>
      ) : null}
      {children}
      {error ? (
        <p role="alert" className="text-[11px] leading-snug text-[var(--ds-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-[10.5px] leading-snug text-[var(--ds-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
