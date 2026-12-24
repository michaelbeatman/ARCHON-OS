/* Shared presentational primitives for the Workflows view.
 *
 * DS-3: Rendering über die zentralen Bausteine (@/components/ui) —
 * Field→FormField, CheckRow→Switch, Banner→Banner, Panel→Card-Komposition,
 * LoadingBlock→Skeleton, StatusPill→Badge. Fachspezifisch bleiben:
 *   - `StatusPill`  — run/step/event status with a stable colour per state
 *   - `IdChip`      — monospace id with a copy affordance
 *   - Fehlerklassifikation aus ./errors (WfError → Titel/Hinweis/Ton)
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import React from "react";
import { Loader2 } from "lucide-react";
import {
  Badge,
  Banner as DsBanner,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Skeleton,
  Switch,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { errorHint, errorTone, errorTitle } from "./errors";
import type { WfError, WfTone } from "./errors";
import type { TFn } from "./types";

/* -------------------------------------------------------------------------- *
 * Field wrapper (zentral: FormField)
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
    <FormField label={label} hint={hint} htmlFor={htmlFor} className={cn("min-w-0", className)}>
      {children}
    </FormField>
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
    <Switch
      id={id}
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled}
      label={<span className="font-medium">{label}</span>}
      description={hint}
    />
  );
}

/* -------------------------------------------------------------------------- *
 * Banners (zentral: Banner)
 * -------------------------------------------------------------------------- */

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
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss}>
      {message && (
        <p className="mt-0.5 select-text break-words font-mono font-sans! text-xs leading-snug opacity-90">{message}</p>
      )}
      {details && details.length > 0 && (
        <ul className="mt-1 space-y-0.5">
          {details.map((d) => (
            <li key={d} className="select-text break-words font-mono font-sans! text-xs leading-snug opacity-90">
              · {d}
            </li>
          ))}
        </ul>
      )}
      {hint && <p className="text-xs leading-snug opacity-80">{hint}</p>}
    </DsBanner>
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
  return (
    <DsBanner tone={tone} onDismiss={onDismiss}>
      <p className="select-text break-words text-xs leading-snug">{message}</p>
    </DsBanner>
  );
}

/* -------------------------------------------------------------------------- *
 * Panel (zentral: Card-Komposition)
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
    <Card className={className}>
      <CardHeader>
        <div className="min-w-0">
          <CardTitle className="font-mono font-sans! text-xs uppercase tracking-wider">{title}</CardTitle>
          {description && <CardDescription className="mt-0.5 max-w-2xl text-xs leading-snug">{description}</CardDescription>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </CardHeader>
      <div className="space-y-3 p-4">{children}</div>
    </Card>
  );
}

/* -------------------------------------------------------------------------- *
 * Status pill (Fach-Mapping auf zentralen Badge)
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
    <Badge tone={tone} className={cn("font-mono font-sans! uppercase tracking-wide", className)}>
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
        "select-text break-all rounded-[var(--ds-radius-sm)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.5 font-mono font-sans! text-xs text-[var(--ds-text-secondary)]",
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
      <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
        {label}
      </span>
      <span
        className={cn(
          "select-text break-all text-xs text-[var(--ds-text-secondary)]",
          mono && "font-mono font-sans!",
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function LoadingBlock({ label }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-6 text-xs text-[var(--ds-text-muted)]">
      <Skeleton className="h-3.5 w-3.5 shrink-0 rounded-full" />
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
