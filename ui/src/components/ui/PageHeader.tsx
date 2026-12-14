import React from "react";
import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export type PageHeaderStatus = "success" | "warning" | "danger" | "info";

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Statuspunkt vor dem Titel (farbiger Dot; ohne Wert kein Punkt). */
  statusDot?: PageHeaderStatus | boolean;
  /** Badge-Chip direkt neben dem Titel (z. B. <Badge>). */
  badge?: React.ReactNode;
  /** Zeigt den ?-Hilfe-Button und ruft den Handler beim Klick auf. */
  onHelp?: () => void;
  helpTitle?: string;
  /** Optionaler Tab-Slot unter der Titelzeile (z. B. Tabs variant="underline"). */
  tabs?: React.ReactNode;
  /** Aktionsbereich rechts (Buttons, Menüs). */
  actions?: React.ReactNode;
}

const STATUS_DOT_CLASSES: Record<PageHeaderStatus, string> = {
  success: "bg-[var(--ds-success)]",
  warning: "bg-[var(--ds-warning)]",
  danger: "bg-[var(--ds-danger)]",
  info: "bg-[var(--ds-info)]",
};

/**
 * PageHeader — fester Seitenkopf (80px via --ds-header-height) mit
 * 1px-Trennlinie unten. Dark-/light-mode-fähig über die DS-Tokens.
 * Ablösungsbereit für shell/ViewHeader.tsx (DS-2/DS-3).
 */
export function PageHeader({
  title,
  subtitle,
  statusDot,
  badge,
  onHelp,
  helpTitle,
  tabs,
  actions,
  className,
  ...props
}: PageHeaderProps) {
  const dotClass =
    statusDot === true
      ? STATUS_DOT_CLASSES.success
      : typeof statusDot === "string"
        ? STATUS_DOT_CLASSES[statusDot]
        : null;

  return (
    <header
      className={cn(
        "os-page-header w-full shrink-0 border-b border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)]",
        className,
      )}
      style={{
        minHeight: "var(--ds-header-height)",
        paddingLeft: "var(--ds-header-px)",
        paddingRight: "var(--ds-header-px)",
      }}
      {...props}
    >
      <div className="flex min-h-[var(--ds-header-height)] items-center justify-between gap-3 py-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2.5">
            {dotClass ? (
              <span
                aria-hidden
                className={cn("h-2.5 w-2.5 shrink-0 rounded-full", dotClass)}
              />
            ) : null}
            <h1 className="truncate text-xl font-bold leading-tight tracking-tight text-[var(--ds-text-primary)]">
              {title}
            </h1>
            {badge}
            {onHelp ? (
              <button
                type="button"
                onClick={onHelp}
                title={helpTitle ?? "Hilfe"}
                aria-label={helpTitle ?? "Hilfe"}
                className="shrink-0 cursor-pointer rounded-md p-0.5 text-[var(--ds-text-muted)] transition hover:text-[var(--ds-accent)]"
              >
                <HelpCircle className="h-4 w-4" aria-hidden />
              </button>
            ) : null}
          </div>
          {subtitle ? (
            <p className="mt-0.5 truncate text-xs leading-snug text-[var(--ds-text-muted)]">{subtitle}</p>
          ) : null}
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {tabs ? <div className="-mb-px pb-0">{tabs}</div> : null}
    </header>
  );
}
