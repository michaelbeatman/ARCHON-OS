import React from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/cn";
import { errorHint, type ApprovalError, type TFn } from "@/views/approvals/shared";

export type FeedbackTone = "success" | "danger" | "info" | "warning";

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Long form message, rendered in monospace so API text stays copyable. */
  message?: string | null;
  hint?: string | null;
  className?: string;
}

const FEEDBACK_STYLES: Record<FeedbackTone, { box: string; icon: React.ReactNode }> = {
  success: {
    box: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
    icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
  },
  danger: {
    box: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
    icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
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

/** Inline status banner used for both success confirmations and API errors. */
export function FeedbackBanner({ tone, title, message, hint, className }: FeedbackBannerProps) {
  const style = FEEDBACK_STYLES[tone];
  return (
    <div
      role={tone === "danger" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 select-text",
        style.box,
        className,
      )}
    >
      {style.icon}
      <div className="min-w-0 space-y-0.5">
        <p className="text-[11.5px] font-semibold leading-tight">{title}</p>
        {message && (
          <p className="text-[11px] font-mono leading-snug break-words opacity-90">{message}</p>
        )}
        {hint && <p className="text-[10.5px] leading-snug opacity-80">{hint}</p>}
      </div>
    </div>
  );
}

/**
 * Renders a classified API error with the tone matching its severity. The
 * passkey/four-eyes/session cases each get their own actionable hint so the
 * operator knows whether to re-authenticate, involve a second person, or login.
 */
export function ErrorBanner({
  error,
  t,
  title,
  className,
}: {
  error: ApprovalError | null;
  t: TFn;
  title?: string;
  className?: string;
}) {
  if (!error) return null;
  const tone: FeedbackTone =
    error.kind === "four_eyes" || error.kind === "passkey" ? "warning" : "danger";
  const heading =
    title ??
    (error.status
      ? t("view.approval_policies.err_with_status", "Fehler (HTTP {status})", {
          status: error.status,
        })
      : t("view.approval_policies.err_generic_title", "Aktion fehlgeschlagen"));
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

/** Non-error notices (e.g. "policy proposal created, waiting for 4 eyes"). */
export function NoticeBanner({
  tone,
  title,
  message,
  className,
}: {
  tone: FeedbackTone;
  title: string;
  message?: string | null;
  className?: string;
}) {
  return <FeedbackBanner tone={tone} title={title} message={message} className={className} />;
}
