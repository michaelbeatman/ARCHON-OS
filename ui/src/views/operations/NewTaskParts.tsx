/** Kleine Bausteine des Dialogs „Neue Aufgabe“. */

import React from "react";
import { Switch } from "@/components/ui";
import { cn } from "@/lib/cn";

/** Eingaben im Dialog: gleiche Höhe und Schriftgröße für Felder und Auswahllisten. */
export const FIELD_CLASS =
  "os-input h-[38px]! w-full rounded-[10px]! border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3! text-[14px]! text-[var(--ds-text-primary)] shadow-[var(--ds-shadow-inset)] outline-none placeholder:text-[var(--ds-text-muted)] hover:border-[var(--ds-border-strong)] focus:border-[var(--ds-text-primary)]";

export interface TaskFieldProps {
  label: string;
  htmlFor?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

export function TaskField({ label, htmlFor, hint, className, children }: TaskFieldProps) {
  const labelClass = "mb-1.5 block text-[13px]! font-semibold text-[var(--ds-text-primary)]";
  return (
    <div className={cn("min-w-0", className)}>
      {htmlFor ? (
        <label htmlFor={htmlFor} className={labelClass}>
          {label}
        </label>
      ) : (
        <span className={labelClass}>{label}</span>
      )}
      {children}
      {hint ? <p className="mt-1.5 text-xs text-[var(--ds-text-muted)]">{hint}</p> : null}
    </div>
  );
}

export interface TaskSelectProps {
  id: string;
  label: string;
  value: string;
  options: ReadonlyArray<{ id: string; label: string }>;
  hint?: React.ReactNode;
  onChange: (value: string) => void;
}

export function TaskSelect({ id, label, value, options, hint, onChange }: TaskSelectProps) {
  return (
    <TaskField label={label} htmlFor={id} hint={hint}>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={cn(FIELD_CLASS, "cursor-pointer")}>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </TaskField>
  );
}

export interface TaskSwitchProps {
  label: string;
  description: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function TaskSwitch({ label, description, checked, onChange }: TaskSwitchProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <span className="block text-[13px] font-semibold text-[var(--ds-text-primary)]">{label}</span>
        <span className="block text-xs text-[var(--ds-text-muted)]">{description}</span>
      </div>
      <Switch
        checked={checked}
        onCheckedChange={onChange}
        aria-label={label}
        className="shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
      />
    </div>
  );
}
