/* Shared presentational primitives for the Workflows view.
 *
 * Same shape as `views/settings/SettingsKit.tsx`, trimmed to what this view
 * actually needs plus two workflow-specific pieces:
 *   - `StatusPill`  — run/step/event status with a stable colour per state
 *   - `IdChip`      — monospace id with a copy affordance
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import React from "react";
import { AlertTriangle, CheckCircle2, Info, Loader2, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Badge } from "@/components/ui";
import { errorHint, errorTone, errorTitle } from "./errors";
import type { WfError, WfTone } from "./errors";
import type { TFn } from "./types";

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

const TONE_BOX: Record<WfTone, { box: string; icon: React.ReactNode }> = {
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
  details,
  onDismiss,
}: {
  tone: WfTone;
  title: string;
  message?: string | null;
  hint?: string | null;
  /** Field-level messages from a 422 body. */
  details?: string[];
  onDismiss?: () => void;
}) {
  const palette = TONE_BOX[tone];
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
        {details && details.length > 0 && (
          <ul className="mt-1 space-y-0.5">
            {details.map((d) => (
              <li key={d} className="select-text break-words text-[10.5px] font-mono leading-snug opacity-90">
                · {d}
              </li>
            ))}
          </ul>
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

/** Classified HTTP error. 401/403/503 keep the warning palette. */
export function ErrorBanner({
  error,
  onDismiss,
}: {
  error: WfError | null;
  /** Kept in the signature so callers can pass the shared translator uniformly. */
  t?: TFn;
  onDismiss?: () => void;
}) {
  if (!error) return null;
  return (
    <Banner
      tone={errorTone(error.kind)}
      title={errorTitle(error.kind)}
      message={error.message}
      hint={errorHint(error.kind)}
      details={error.fields}
      onDismiss={onDismiss}
    />
  );
}

/** Server-reported outcome of an action (run started, event emitted, …). */
export function ResultBanner({
  tone,
  message,
  onDismiss,
}: {
  tone: WfTone;
  message: string;
  onDismiss?: () => void;
}) {
  const palette = TONE_BOX[tone];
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

/* -------------------------------------------------------------------------- *
 * Panel
 * -------------------------------------------------------------------------- */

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
 * Status pill
 * -------------------------------------------------------------------------- */

type PillTone = "neutral" | "success" | "warning" | "danger" | "info" | "accent";

/**
 * One colour per backend status. The vocabulary covers three namespaces that
 * share a pill on purpose (run status, node status, event/policy outcome), so
 * unknown values degrade to `neutral` instead of disappearing.
 */
const STATUS_TONE: Record<string, PillTone> = {
  // runs (durable_execution_kernel + dag_run final_status)
  running: "accent",
  paused: "warning",
  suspended: "warning",
  completed: "success",
  failed: "danger",
  cancelled: "danger",
  canceled: "danger",
  pending: "neutral",
  queued: "neutral",
  skipped: "neutral",
  skipped_cached: "neutral",
  blocked: "warning",
  already_running: "warning",
  resume_scheduled: "info",
  resumed: "info",
  // node states
  done: "success",
  error: "danger",
  awaiting_gate: "warning",
  success: "success",
  rejected: "danger",
  // schedules
  disabled: "neutral",
  enabled: "success",
  // event dispatch outcomes (_dispatch_workflow_event_impl)
  ok: "success",
  triggered: "success",
  no_match: "neutral",
  matched_skipped: "neutral",
  blocked_policy: "warning",
  awaiting_hitl: "warning",
  hitl_approved: "success",
  hitl_decision_failed: "danger",
  trigger_failed: "danger",
  rate_limited: "warning",
  skipped_loop: "neutral",
  circuit_open: "danger",
  // resume portals
  already_terminal: "neutral",
  not_suspended: "neutral",
  resume_blocked: "warning",
};

export function StatusPill({ status, className }: { status?: string | null; className?: string }) {
  const value = (status ?? "").trim();
  if (!value) {
    return (
      <Badge tone="neutral" className={className}>
        —
      </Badge>
    );
  }
  const tone = STATUS_TONE[value.toLowerCase()] ?? "neutral";
  return (
    <Badge tone={tone} className={cn("font-mono uppercase tracking-wide", className)}>
      {value}
    </Badge>
  );
}

/* -------------------------------------------------------------------------- *
 * Id chip
 * -------------------------------------------------------------------------- */

/** Monospace identifier, selectable, truncated from the middle by `break-all`. */
export function IdChip({ value, className }: { value: string; className?: string }) {
  return (
    <code
      className={cn(
        "select-text break-all rounded-[var(--radius-sm)] bg-[var(--surface-sunken)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-secondary)]",
        className,
      )}
    >
      {value}
    </code>
  );
}

/* -------------------------------------------------------------------------- *
 * Misc
 * -------------------------------------------------------------------------- */

export function Busy({ pending, children }: { pending: boolean; children: React.ReactNode }) {
  return (
    <>
      {pending && <Loader2 className="w-3 h-3 animate-spin" />}
      <span>{children}</span>
    </>
  );
}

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

export function LoadingBlock({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-6 text-[11px] text-[var(--text-muted)]">
      <Loader2 className="w-3.5 h-3.5 animate-spin" />
      <span>{label ?? "Lädt…"}</span>
    </div>
  );
}

/** Locale-aware timestamp, `—` for missing values. */
export function formatTimestamp(value?: string | null, lang?: string): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString(lang === "en" ? "en-GB" : "de-DE", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Short relative age for run lists ("vor 4 Min."). */
export function relativeAge(value: string | undefined, lang: string | undefined, now: number): string {
  if (!value) return "—";
  const parsed = new Date(value).getTime();
  if (Number.isNaN(parsed)) return value;
  const diffMin = Math.round((now - parsed) / 60000);
  if (diffMin < 1) return lang === "en" ? "just now" : "gerade eben";
  if (diffMin < 60) return lang === "en" ? `${diffMin} min ago` : `vor ${diffMin} Min.`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return lang === "en" ? `${diffH} h ago` : `vor ${diffH} Std.`;
  const diffD = Math.round(diffH / 24);
  return lang === "en" ? `${diffD} d ago` : `vor ${diffD} T.`;
}
