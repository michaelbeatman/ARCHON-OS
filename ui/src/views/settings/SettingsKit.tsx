/* Small presentational helpers shared by the settings tabs.
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import React from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { errorHint, errorTitle, errorTone } from "./errors";
import type { SettingsError, TFn } from "./shared";

/* -------------------------------------------------------------------------- *
 * Field wrapper
 * -------------------------------------------------------------------------- */

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("min-w-0", className)}>
      <label
        htmlFor={htmlFor}
        className="mb-1 block text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]"
      >
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-[10.5px] leading-snug text-[var(--text-muted)]">{hint}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Checkbox row
 * -------------------------------------------------------------------------- */

export function CheckRow({
  id,
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  id: string;
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-2">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-3.5 w-3.5 shrink-0 cursor-pointer accent-[var(--accent-primary)] disabled:cursor-not-allowed"
      />
      <label
        htmlFor={id}
        className={cn(
          "min-w-0 cursor-pointer select-none text-[11.5px] leading-snug text-[var(--text-secondary)]",
          disabled && "cursor-not-allowed opacity-55",
        )}
      >
        <span className="font-medium text-[var(--text-primary)]">{label}</span>
        {hint && <span className="mt-0.5 block text-[10.5px] text-[var(--text-muted)]">{hint}</span>}
      </label>
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Banners
 * -------------------------------------------------------------------------- */

export type BannerTone = "success" | "danger" | "info" | "warning";

const TONES: Record<BannerTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
    icon: <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
  },
  danger: {
    box: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    icon: <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
  },
  warning: {
    box: "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    icon: <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
  },
  info: {
    box: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
    icon: <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />,
  },
};

export function Banner({
  tone,
  title,
  message,
  hint,
  onDismiss,
}: {
  tone: BannerTone;
  title: string;
  message?: string | null;
  hint?: string | null;
  onDismiss?: () => void;
}) {
  const palette = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2", palette.box)}
    >
      {palette.icon}
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[11.5px] font-semibold leading-tight">{title}</p>
        {message && (
          <p className="select-text break-words text-[11px] font-mono leading-snug opacity-90">{message}</p>
        )}
        {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 cursor-pointer opacity-60 hover:opacity-100"
          aria-label="Hinweis schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

/**
 * Classified HTTP error. 401/403/503 keep the warning palette so a permission
 * wall never reads like a server crash.
 */
export function ErrorBanner({
  error,
  t,
  onDismiss,
}: {
  error: SettingsError | null;
  t: TFn;
  onDismiss?: () => void;
}) {
  if (!error) return null;
  return (
    <Banner
      tone={errorTone(error.kind)}
      title={errorTitle(error.kind, t)}
      message={error.message}
      hint={errorHint(error.kind, t)}
      onDismiss={onDismiss}
    />
  );
}

/* -------------------------------------------------------------------------- *
 * Panel
 * -------------------------------------------------------------------------- */

/**
 * Server-reported outcome of an action (save / test mail / sync). Unlike
 * `ErrorBanner` the text comes straight from the backend, so it is rendered as
 * a single message line without a derived title.
 */
export function ResultBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: BannerTone;
  message: string;
  onDismiss?: () => void;
}) {
  const palette = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn("flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2", palette.box)}
    >
      {palette.icon}
      <p className="min-w-0 flex-1 select-text break-words text-[11px] leading-snug">{message}</p>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="shrink-0 cursor-pointer opacity-60 hover:opacity-100"
          aria-label="Hinweis schließen"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)]",
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
        <div className="min-w-0">
          <h2 className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-primary)]">
            {title}
          </h2>
          {description && (
            <p className="mt-0.5 max-w-2xl text-[10.5px] leading-snug text-[var(--text-muted)]">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </header>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

/* -------------------------------------------------------------------------- *
 * Inline spinner button label
 * -------------------------------------------------------------------------- */

export function Busy({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <>
      {pending && <Loader2 className="w-3 h-3 animate-spin" />}
      <span>{children}</span>
    </>
  );
}

/* -------------------------------------------------------------------------- *
 * Read-only info row
 * -------------------------------------------------------------------------- */

export function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">
        {label}
      </span>
      <span
        className={cn(
          "select-text break-all text-[11.5px] text-[var(--text-secondary)]",
          mono && "font-mono",
        )}
      >
        {value}
      </span>
    </div>
  );
}

/* -------------------------------------------------------------------------- *
 * Skeletons
 * -------------------------------------------------------------------------- */

export function LoadingBlock({ t, label }: { t: TFn; label?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-6 text-[11px] text-[var(--text-muted)]">
      <Loader2 className="w-3.5 h-3.5 animate-spin" />
      <span>{label ?? t("settings.users.loading", "Lädt Konfiguration…")}</span>
    </div>
  );
}
