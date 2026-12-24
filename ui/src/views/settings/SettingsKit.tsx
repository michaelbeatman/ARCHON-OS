/* Small presentational helpers shared by the settings tabs.
 *
 * DS-3: Rendering über die zentralen Bausteine (@/components/ui) —
 * Field→FormField, CheckRow→Switch, Banner→Banner, Panel→Card-Komposition,
 * LoadingBlock→Skeleton. Hier bleibt nur die settings-spezifische
 * Fehlerklassifikation (errorTone/errorTitle/errorHint aus ./errors).
 *
 * All text goes through React — no HTML strings, no inline styles.
 */

import React from "react";
import { Loader2 } from "lucide-react";
import {
  Banner as DsBanner,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  FormField,
  Skeleton,
  Switch,
  type BannerTone as DsBannerTone,
} from "@/components/ui";
import { cn } from "@/lib/cn";
import { errorHint, errorTitle, errorTone } from "./errors";
import type { SettingsError, TFn } from "./shared";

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

/* -------------------------------------------------------------------------- *
 * Checkbox row (zentral: Switch)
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

export type BannerTone = DsBannerTone;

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
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss}>
      {message && <p className="mt-0.5 font-mono font-sans! text-xs leading-snug break-words opacity-90">{message}</p>}
      {hint && <p className="text-xs leading-snug opacity-80">{hint}</p>}
    </DsBanner>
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

/* -------------------------------------------------------------------------- *
 * Skeletons (zentral: Skeleton)
 * -------------------------------------------------------------------------- */

export function LoadingBlock({ t, label }: { t: TFn; label?: string }) {
  return (
    <div className="flex items-center gap-2 px-1 py-6 text-xs text-[var(--ds-text-muted)]">
      <Skeleton className="h-3.5 w-3.5 shrink-0 rounded-full" />
      <span>{label ?? t("settings.users.loading", "Lädt Konfiguration…")}</span>
    </div>
  );
}
