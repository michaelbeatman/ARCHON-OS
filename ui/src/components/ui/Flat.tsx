import React, { useState } from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/cn";

/* Ruhige Bausteine für alle Ansichten (Umbau 29.12.2026): weiße Fläche mit feiner Linie,
 * Zeilen statt Kästen, Farbe nur für Zustände. */

export type Tone = "neutral" | "ok" | "warn" | "bad";

const TONE_CLASSES: Record<Tone, string> = {
  neutral: "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)]",
  ok: "bg-emerald-100 text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200",
  warn: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
  bad: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
};

const DOT_CLASSES: Record<Tone, string> = {
  neutral: "bg-[var(--ds-border-strong)]",
  ok: "bg-emerald-600",
  warn: "bg-amber-500",
  bad: "bg-red-600",
};

/** Weiße Fläche mit feiner Linie. */
export function Pane({ className, ...props }: React.HTMLAttributes<HTMLElement>) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)]",
        className,
      )}
      {...props}
    />
  );
}

/** Überschrift einer Fläche: Titel, Zusatz, Aktion rechts. */
export function PaneHead({
  title,
  hint,
  action,
  className,
}: {
  title: React.ReactNode;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 items-center gap-2", className)}>
      <h2 className="shrink-0 text-[14px] font-semibold">{title}</h2>
      {hint ? <span className="min-w-0 truncate text-xs text-[var(--ds-text-muted)]">{hint}</span> : null}
      {action ? <span className="ml-auto flex shrink-0 items-center gap-2">{action}</span> : null}
    </div>
  );
}

export function Chip({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1 self-center whitespace-nowrap rounded-[7px] px-2 py-0.5 text-[11.5px] font-medium",
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    />
  );
}

/** Zustandspunkt: grün arbeitet, grau wartet, gelb Hinweis, rot hängt oder Fehler. */
export function Dot({ tone = "neutral", className, title }: { tone?: Tone; className?: string; title?: string }) {
  return (
    <span
      title={title}
      aria-hidden={title ? undefined : true}
      className={cn("inline-block h-2 w-2 shrink-0 rounded-full", DOT_CLASSES[tone], className)}
    />
  );
}

/** Rundes Profilbild mit Anfangsbuchstaben als Ersatz. */
export function Avatar({ src, name, size = 28, className }: { src?: string | null; name: string; size?: number; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const box = { width: size, height: size };
  if (src && failed !== src) {
    return (
      <img
        src={src}
        alt=""
        style={box}
        onError={() => setFailed(src)}
        className={cn("shrink-0 rounded-full border border-[var(--ds-border)] bg-white object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{ ...box, fontSize: Math.max(10, size * 0.4) }}
      className={cn(
        "grid shrink-0 place-items-center rounded-full bg-[var(--ds-bg-subtle)] font-semibold text-[var(--ds-text-secondary)]",
        className,
      )}
    >
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/** Quadratisches Symbolfeld vor einer Zeile. */
export function IconTile({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] [&>svg]:h-4 [&>svg]:w-4",
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Auswählbare Zeile: links Bild oder Symbol, Titel und Zusatz, rechts Zustand. */
export function ListRow({
  title,
  sub,
  lead,
  trail,
  selected,
  bordered = true,
  className,
  ...props
}: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "title"> & {
  title: React.ReactNode;
  sub?: React.ReactNode;
  lead?: React.ReactNode;
  trail?: React.ReactNode;
  selected?: boolean;
  /** Ohne Rahmen für dichte Listen; die Auswahl bleibt umrandet. */
  bordered?: boolean;
}) {
  return (
    <button
      type="button"
      aria-current={selected ? "true" : undefined}
      className={cn(
        "flex w-full min-w-0 cursor-pointer items-center gap-2.5 rounded-[10px] border-[1.5px] px-2.5 py-2 text-left transition-colors hover:bg-[var(--ds-bg-subtle)]",
        selected ? "border-[var(--ds-text-primary)]" : bordered ? "border-[var(--ds-border)]" : "border-transparent",
        className,
      )}
      {...props}
    >
      {lead}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold text-[var(--ds-text-primary)]">{title}</span>
        {sub ? <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">{sub}</span> : null}
      </span>
      {trail}
    </button>
  );
}

/** Zeile einer Einstellung: Name und Erklärung links, Bedienung rechts. */
export function SettingRow({
  title,
  sub,
  children,
  className,
}: {
  title: React.ReactNode;
  sub?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--ds-border)] py-3 last:border-b-0", className)}>
      <div className="min-w-[180px] flex-1">
        <div className="text-[13px] font-semibold text-[var(--ds-text-primary)]">{title}</div>
        {sub ? <div className="text-xs leading-snug text-[var(--ds-text-muted)]">{sub}</div> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </div>
  );
}

/** Aufklappbarer Bereich für Technik und seltene Werte. */
export function Fold({
  label,
  hint,
  defaultOpen = false,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-1.5 py-1 text-left text-[13px] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
      >
        <ChevronRight className={cn("h-3.5 w-3.5 shrink-0 transition-transform", open && "rotate-90")} />
        {label}
        {hint ? <span className="text-xs">{hint}</span> : null}
      </button>
      {open ? <div className="pt-2">{children}</div> : null}
    </div>
  );
}

/** Hinweis mit Symbol, in ruhiger Fläche oder Warnfarbe. */
export function Hint({ tone = "neutral", icon, children, className }: { tone?: Tone; icon?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5 rounded-[10px] px-3 py-2.5 text-[13px] leading-snug [&>svg]:mt-0.5 [&>svg]:h-4 [&>svg]:w-4 [&>svg]:shrink-0", TONE_CLASSES[tone], className)}>
      {icon}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

/** Umschalter aus runden Marken, die gewählte in Schwarz. */
export function PillFilter<T extends string>({
  items,
  value,
  onChange,
  className,
  "aria-label": ariaLabel,
}: {
  items: ReadonlyArray<{ id: T; label: React.ReactNode; count?: number }>;
  value: T;
  onChange: (value: T) => void;
  className?: string;
  "aria-label"?: string;
}) {
  return (
    <div role="group" aria-label={ariaLabel} className={cn("flex flex-wrap items-center gap-1.5", className)}>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={item.id === value}
          onClick={() => onChange(item.id)}
          className={cn(
            "cursor-pointer whitespace-nowrap rounded-[8px] px-2.5 py-1 text-[12.5px] font-medium transition-colors",
            item.id === value
              ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)]"
              : "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)]",
          )}
        >
          {item.label}
          {item.count !== undefined ? <span className="ml-1.5 opacity-70">{item.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Schmaler Fortschrittsbalken; ohne Messwert wird nichts gezeichnet. */
export function Meter({ percent, tone, className }: { percent: number | null; tone?: Tone; className?: string }) {
  if (percent === null || !Number.isFinite(percent)) return null;
  const p = Math.max(0, Math.min(100, percent));
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-[var(--ds-bg-subtle)]", className)}>
      <div
        className={cn("h-full rounded-full", tone && tone !== "neutral" ? DOT_CLASSES[tone] : "bg-[var(--ds-text-primary)]")}
        style={{ width: `${p}%` }}
      />
    </div>
  );
}

/** Kleiner Textlink als Knopf. */
export function TextLink({ className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={cn("cursor-pointer whitespace-nowrap text-xs font-semibold text-[var(--ds-text-primary)] hover:underline", className)}
      {...props}
    />
  );
}
