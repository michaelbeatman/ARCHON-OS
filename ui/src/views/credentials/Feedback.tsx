import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { errorHint, type CredentialsError, type TFn } from "@/views/credentials/shared";

export type FeedbackTone = "success" | "danger" | "info" | "warning";

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Monospace body so API text stays copyable (`select-text`). */
  message?: string | null;
  hint?: string | null;
  className?: string;
}

const TONES: Record<FeedbackTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
    icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  },
  danger: {
    box: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
  },
  warning: {
    box: "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
    icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
  },
  info: {
    box: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
    icon: <Info className="w-4 h-4 shrink-0" />,
  },
};

export function FeedbackBanner({ tone, title, message, hint, className }: FeedbackBannerProps) {
  const toneStyle = TONES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 select-text",
        toneStyle.box,
        className,
      )}
    >
      {toneStyle.icon}
      <div className="min-w-0 space-y-0.5">
        <p className="text-[11.5px] font-semibold leading-tight">{title}</p>
        {message && <p className="text-[11px] font-mono leading-snug break-words opacity-90">{message}</p>}
        {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
      </div>
    </div>
  );
}

/**
 * Renders a classified credentials error. 503/401 (no admin session) and 403
 * (viewer blocked) must never look like a server crash, so they get the
 * warning tone and an actionable hint instead of red alarm styling.
 */
export function ErrorBanner({
  error,
  t,
  title,
  className,
}: {
  error: CredentialsError | null;
  t: TFn;
  title?: string;
  className?: string;
}) {
  if (!error) return null;
  const tone: FeedbackTone = error.kind === "session" || error.kind === "forbidden" ? "warning" : "danger";
  const heading =
    title ??
    (error.status
      ? t("view.api_credentials.err_with_status", "Fehler (HTTP {status})", { status: error.status })
      : t("view.api_credentials.err_generic_title", "Aktion fehlgeschlagen"));
  return (
    <FeedbackBanner
      tone={tone}
      title={heading}
      message={error.message}
      hint={errorHint(error.kind, t)}
      className={className}
    />
  );
}
