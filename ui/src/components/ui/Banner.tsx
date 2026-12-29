import React from "react";
import { AlertOctagon, AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/lib/cn";

export type BannerTone = "info" | "success" | "warning" | "danger";

export interface BannerProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  tone?: BannerTone;
  title?: React.ReactNode;
  description?: React.ReactNode;
  /** Aktions-Slot rechts (Button/Link) — vor dem Dismiss-Knopf. */
  action?: React.ReactNode;
  /** Zeigt den Schließen-Knopf und ruft den Handler beim Klick auf. */
  onDismiss?: () => void;
  children?: React.ReactNode;
}

const TONE_CLASSES: Record<BannerTone, { box: string; icon: React.ReactNode }> = {
  info: {
    box: "border-[color-mix(in_srgb,var(--ds-info)_30%,transparent)] border-l-[3px] border-l-[var(--ds-info)] bg-[var(--ds-info-soft)] text-[var(--ds-info)]",
    icon: <Info className="h-4 w-4 shrink-0" aria-hidden />,
  },
  success: {
    box: "border-[color-mix(in_srgb,var(--ds-success)_30%,transparent)] border-l-[3px] border-l-[var(--ds-success)] bg-[var(--ds-success-soft)] text-[var(--ds-success)]",
    icon: <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />,
  },
  warning: {
    box: "border-[color-mix(in_srgb,var(--ds-warning)_30%,transparent)] border-l-[3px] border-l-[var(--ds-warning)] bg-[var(--ds-warning-soft)] text-[var(--ds-warning)]",
    icon: <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />,
  },
  danger: {
    box: "border-[color-mix(in_srgb,var(--ds-danger)_30%,transparent)] border-l-[3px] border-l-[var(--ds-danger)] bg-[var(--ds-danger-soft)] text-[var(--ds-danger)]",
    icon: <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden />,
  },
};

/**
 * Banner — zentrale Hinweiskarte für Statusmeldungen (ersetzt die
 * bisherigen Feedback-Komponenten, inkl. 503-Admin-Gate-Hinweisen).
 */
export function Banner({ tone = "info", title, description, action, onDismiss, className, children, ...props }: BannerProps) {
  const t = TONE_CLASSES[tone];
  return (
    <div
      role={tone === "danger" || tone === "warning" ? "alert" : "status"}
      className={cn("os-banner flex w-full items-start gap-2.5 rounded-[var(--ds-radius-md)] border p-3", t.box, className)}
      {...props}
    >
      <span className="mt-0.5">{t.icon}</span>
      <div className="min-w-0 flex-1">
        {title ? <p className="text-xs font-semibold leading-tight">{title}</p> : null}
        {description ? <p className="mt-0.5 text-xs leading-snug opacity-90">{description}</p> : null}
        {children}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-1.5">{action}</div> : null}
      {onDismiss ? (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Hinweis schließen"
          className="shrink-0 cursor-pointer rounded p-0.5 opacity-70 transition hover:opacity-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      ) : null}
    </div>
  );
}
