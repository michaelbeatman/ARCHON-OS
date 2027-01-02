import React from "react";
import { cn } from "@/lib/cn";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  leadingIcon?: React.ReactNode;
  /** Nur für das eigene Anmeldekennwort: der Passwortmanager darf das neue Passwort speichern. */
  savable?: boolean;
}

/** Hält Passwortmanager aus Feldern heraus, die keine Anmeldung sind (API-Keys, Tokens, Suche). */
export const noPasswordManager = {
  "data-1p-ignore": true,
  "data-bwignore": true,
  "data-lpignore": "true",
  "data-form-type": "other",
} as const;

/* Chrome ignoriert autocomplete="off" bei Passwortfeldern und trägt dann die gespeicherten
   Zugangsdaten ein, samt E-Mail ins nächste Textfeld davor. "new-password" verhindert das.
   Nur `current-password` (echte Anmeldung) und `savable` bleiben für den Manager offen. */
function managerProps({ type, autoComplete }: React.InputHTMLAttributes<HTMLInputElement>, savable?: boolean) {
  if (savable || autoComplete === "current-password" || autoComplete === "username") return {};
  if (type === "password") return { ...noPasswordManager, autoComplete: "new-password" };
  if (type === "search") return { ...noPasswordManager, autoComplete: "off" };
  return {};
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, leadingIcon, savable, ...props }, ref) => {
    const guard = managerProps(props, savable);
    if (!leadingIcon) {
      return (
        <input
          ref={ref}
          className={cn(
            "os-input h-8 w-full border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-page))] px-3 text-xs text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] transition-colors rounded-[10px]! shadow-[var(--ds-shadow-inset)]",
            "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--ring-offset)]",
            className,
          )}
          {...props}
          {...guard}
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
            "os-input h-8 w-full border border-[var(--ds-input-border,var(--ds-border))] bg-[var(--ds-input-bg,var(--ds-bg-page))] pl-8 pr-3 text-xs text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)] transition-colors rounded-[10px]! shadow-[var(--ds-shadow-inset)]",
            "hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-accent)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ds-ring)] focus-visible:ring-offset-1 focus-visible:ring-offset-[var(--ring-offset)]",
            className,
          )}
          {...props}
          {...guard}
        />
      </div>
    );
  },
);
Input.displayName = "Input";
