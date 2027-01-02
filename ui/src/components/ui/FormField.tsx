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

/** Native Elemente, die ein <label htmlFor> bedienen kann. */
const LABELABLE_HOSTS = new Set(["input", "select", "textarea", "button", "meter", "output", "progress"]);

interface ControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
}

/** Eigene Bausteine (Input, Select, Textarea …) reichen `id` weiter; fremde Hosts nur, wenn labelbar. */
function isLabelable(element: React.ReactElement): boolean {
  return typeof element.type !== "string" || LABELABLE_HOSTS.has(element.type);
}

/**
 * FormField — einheitlicher Wrapper für Label + Feld + Hint/Error.
 *
 * Ohne `htmlFor` wird per `useId()` eine stabile id erzeugt und an das einzelne
 * Kind-Control weitergereicht, damit `<label htmlFor>` automatisch verknüpft ist.
 * Hint/Error werden zusätzlich über `aria-describedby` (und `aria-invalid`)
 * mit dem Control verbunden.
 */
export function FormField({ label, htmlFor, hint, error, required, className, children, ...props }: FormFieldProps) {
  const generatedId = React.useId();
  const kids = React.Children.toArray(children);
  const child = kids.length === 1 && React.isValidElement(kids[0]) ? kids[0] : null;
  const childProps = (child?.props ?? {}) as ControlProps;
  const canLink = child !== null && isLabelable(child);

  // Bestehende Kind-id gewinnt vor der generierten; htmlFor hat Vorrang.
  const controlId = htmlFor ?? (canLink ? childProps.id : undefined) ?? (canLink ? generatedId : undefined);
  const descriptionId = error || hint ? `${controlId ?? generatedId}-${error ? "error" : "hint"}` : undefined;

  let control: React.ReactNode = children;
  if (child && canLink) {
    const patch: ControlProps = {};
    if (!childProps.id && controlId) patch.id = controlId;
    if (descriptionId) {
      patch["aria-describedby"] = childProps["aria-describedby"]
        ? `${childProps["aria-describedby"]} ${descriptionId}`
        : descriptionId;
    }
    if (error && childProps["aria-invalid"] === undefined) patch["aria-invalid"] = true;
    if (Object.keys(patch).length > 0) {
      control = React.cloneElement(child as React.ReactElement<ControlProps>, patch);
    }
  }

  return (
    <div data-testid="ui.form-field" className={cn("os-form-field space-y-1.5", className)} {...props}>
      {label ? (
        <label
          htmlFor={controlId}
          className={cn(
            "block text-xs font-semibold leading-tight",
            error ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-secondary)]",
          )}
        >
          {label}
          {required ? <span className="ml-0.5 text-[var(--ds-danger)]" aria-hidden> *</span> : null}
        </label>
      ) : null}
      {control}
      {error ? (
        <p id={descriptionId} role="alert" className="text-xs leading-snug text-[var(--ds-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p id={descriptionId} className="text-xs leading-snug text-[var(--ds-text-muted)]">{hint}</p>
      ) : null}
    </div>
  );
}
