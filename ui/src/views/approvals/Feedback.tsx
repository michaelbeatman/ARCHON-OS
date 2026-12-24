import { Banner as DsBanner, type BannerTone } from "@/components/ui";
import { errorHint, type ApprovalError, type TFn } from "@/views/approvals/shared";

export type FeedbackTone = BannerTone;

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Long form message, rendered in monospace so API text stays copyable. */
  message?: string | null;
  hint?: string | null;
  className?: string;
}

/** Inline status banner — DS-3: dünner Wrapper über dem zentralen Banner. */
export function FeedbackBanner({ tone, title, message, hint, className }: FeedbackBannerProps) {
  return (
    <DsBanner tone={tone} title={title} className={className}>
      {message && <p className="mt-0.5 font-mono font-sans! text-xs leading-snug break-words opacity-90">{message}</p>}
      {hint && <p className="text-xs leading-snug opacity-80">{hint}</p>}
    </DsBanner>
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
