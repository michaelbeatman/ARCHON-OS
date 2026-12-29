import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** Beschriftetes Feld — dieselbe Optik fuer Input, Select und Textarea. */
export function Field({
  label,
  hint,
  htmlFor,
  required,
  children,
  className,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-0.5 min-w-0", className)}>
      <label
        htmlFor={htmlFor}
        className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-[var(--text-muted)] light:text-[var(--ds-label)]"
      >
        {label}
        {required && <span className="text-[var(--status-danger)]">*</span>}
      </label>
      {children}
      {hint && <p className="text-xs leading-snug text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

/** Formular-Select im Token-Look (das Primitiv `Select` bringt kein Label). */
export function FieldSelect({
  id,
  value,
  onChange,
  disabled,
  className,
  children,
}: {
  id?: string;
  className?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <select
      id={id}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "h-8 w-full rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] shadow-[var(--ds-shadow-raised)] px-2 text-xs text-[var(--text-primary)] transition-colors cursor-pointer",
        "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none",
        disabled && "opacity-60 cursor-not-allowed",
        className,
      )}
    >
      {children}
    </select>
  );
}

/**
 * Chip-Liste fuer Tools/Skills. Lange Listen werden eingeklappt, damit der
 * Editor nicht an einem Profil mit 30 Tools auseinanderfaellt.
 */
export function ChipList({
  items,
  emptyLabel,
  limit = 12,
  tone = "neutral",
}: {
  items: ReadonlyArray<string>;
  emptyLabel: string;
  limit?: number;
  tone?: "neutral" | "accent";
}) {
  if (items.length === 0) {
    return <p className="text-xs italic text-[var(--text-muted)] py-0.5">{emptyLabel}</p>;
  }
  const shown = items.slice(0, limit);
  const rest = items.length - shown.length;
  return (
    <div className="flex flex-wrap gap-1 py-0.5">
      {shown.map((item) => (
        <span
          key={item}
          className={cn(
            "font-mono font-sans! rounded-[var(--radius-xs)] border px-1.5 py-0.5 text-xs select-text",
            tone === "accent"
              ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
              : "border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
          )}
        >
          {item}
        </span>
      ))}
      {rest > 0 && (
        <span className="font-mono font-sans! rounded-[var(--radius-xs)] border border-dashed border-[var(--border-default)] px-1.5 py-0.5 text-xs text-[var(--text-muted)]">
          +{rest}
        </span>
      )}
    </div>
  );
}

/** Abschnittstrenner im Editor. */
export function SectionLabel({ children, className = "text-xs" }: { children: ReactNode; className?: string }) {
  return (
    <p className={cn("font-bold uppercase tracking-wider text-[var(--text-muted)]", className)}>
      {children}
    </p>
  );
}
