import React from "react";
import { HelpCircle } from "lucide-react";
import { cn } from "@/lib/cn";

export type PageHeaderStatus = "success" | "warning" | "danger" | "info";

export interface PageHeaderProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  /** Statuspunkt vor dem Titel (farbiger Dot; ohne Wert kein Punkt). */
  statusDot?: PageHeaderStatus | boolean;
  /** Badge-Chip neben dem Titel (z. B. <Badge>). */
  badge?: React.ReactNode;
  /** Zeigt den ?-Hilfe-Button direkt neben dem Titel (16×16, Icon 14px). */
  onHelp?: () => void;
  helpTitle?: string;
  /** Optionaler Tab-Slot in DERSELBEN 80px-Zeile (klassische Kader-Kacheln, V1). */
  tabs?: React.ReactNode;
  /** Optionaler Media-/Avatar-Slot zwischen Titel und Tabs (z. B. Überhang-Avatar). */
  media?: React.ReactNode;
  /** Titel-Spalte fest/kompakt halten (für Views mit Header-Avatar wie Agentenkader). */
  compactTitle?: boolean;
  /** Titel fett (700) statt normal (500). */
  boldTitle?: boolean;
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
 * PageHeader — fester Seitenkopf in exakt klassischer Archon-Optik
 * (Maße aus shell/ViewHeader.tsx vermessen): 80px Höhe, Padding 0 20px,
 * Titel Outfit 28px/500 mit -0.7px Laufweite, ?-Button 16×16 direkt am
 * Titel, Untertitel als eigene 12px-Zeile. Alle Farben über die --ds-*-
 * Tokens (Hell/Dunkel-fähig, keine Rohwerte).
 */
export function PageHeader({
  title,
  subtitle,
  statusDot,
  badge,
  onHelp,
  helpTitle,
  tabs,
  media,
  compactTitle,
  boldTitle,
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
        "os-page-header box-border w-full shrink-0 bg-[var(--ds-bg-surface)] text-[var(--ds-text-primary)]",
        className,
      )}
      style={{
        height: "var(--ds-header-height)",
        paddingLeft: "var(--ds-header-px)",
        paddingRight: "var(--ds-header-px)",
      }}
      {...props}
    >
      <div className={cn("flex h-full items-center gap-2", compactTitle && "kader-zeile")}>
        <div className={compactTitle ? "w-[236px] shrink-0 overflow-hidden pr-2" : "min-w-[180px] flex-1 overflow-hidden pr-1"}>
          <div className="flex min-w-0 items-start gap-1.5">
            {dotClass ? (
              <span aria-hidden className={cn("mt-[11px] h-2.5 w-2.5 shrink-0 rounded-full", dotClass)} />
            ) : null}
            <h1
              className="min-w-0 truncate text-[var(--ds-text-primary)]"
              style={{
                fontFamily: "var(--ds-font-sans)",
                fontSize: compactTitle ? 27 : 28,
                fontWeight: boldTitle ? 700 : 500,
                lineHeight: 1.05,
                letterSpacing: "-0.7px",
              }}
            >
              {title}
            </h1>
            {onHelp ? (
              <button
                type="button"
                onClick={onHelp}
                title={helpTitle ?? "Hilfe"}
                aria-label={helpTitle ?? "Hilfe"}
                className="shrink-0 cursor-pointer text-[var(--ds-text-muted)] transition hover:text-[var(--ds-text-primary)]"
                style={{ width: 16, height: 16, marginTop: -2 }}
              >
                <HelpCircle className="h-[14px] w-[14px]" aria-hidden />
              </button>
            ) : null}
            {badge ? <span className="mt-1.5 shrink-0">{badge}</span> : null}
          </div>
          {subtitle ? (
            <p
              className="truncate text-xs font-medium text-[var(--ds-text-muted)]"
              style={{ marginTop: 3, lineHeight: "16px" }}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
        {media ? <div className={cn("flex shrink-0 items-center overflow-visible", compactTitle && "kader-media")}>{media}</div> : null}
        {tabs ? (
          <div className={cn("min-w-0 max-w-full overflow-x-auto overflow-y-hidden py-1 [&_[role=tab]:not(.os-tab-tile)]:px-2.5", compactTitle && "kader-tabs ml-auto")}>
            <div className="flex w-max items-center gap-1.5">{tabs}</div>
          </div>
        ) : null}
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
