import React from "react";
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/cn";
import { errorHint, type ResearchError } from "@/views/research/errors";
import type { TFn } from "@/views/research/shared";

export type FeedbackTone = "success" | "danger" | "info" | "warning";

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Monospace body so API text stays copyable (`select-text`). */
  message?: string | null;
  hint?: string | null;
  className?: string;
  action?: React.ReactNode;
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

export function FeedbackBanner({
  tone,
  title,
  message,
  hint,
  className,
  action,
}: FeedbackBannerProps) {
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
      <div className="min-w-0 flex-1 space-y-0.5">
        <p className="text-[11.5px] font-semibold leading-tight">{title}</p>
        {message && <p className="text-[11px] font-mono leading-snug break-words opacity-90">{message}</p>}
        {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/**
 * Renders a classified research error. 403 (viewer) and 503 (no admin session)
 * must never look like a crash, so they get the warning tone.
 */
export function ResearchErrorBanner({
  error,
  t,
  title,
  className,
}: {
  error: ResearchError | null;
  t: TFn;
  title?: string;
  className?: string;
}) {
  if (!error) return null;
  const tone: FeedbackTone = error.kind === "forbidden" || error.kind === "session" ? "warning" : "danger";
  const heading =
    title ??
    (error.status
      ? t("ui.research_lab.err_with_status", "Fehler (HTTP {status})", { status: error.status })
      : t("ui.research_lab.err_title", "Fehler"));
  return (
    <FeedbackBanner
      tone={tone}
      title={heading}
      message={error.code ? `${error.code} — ${error.message}` : error.message}
      hint={errorHint(error.kind, t)}
      className={className}
    />
  );
}
