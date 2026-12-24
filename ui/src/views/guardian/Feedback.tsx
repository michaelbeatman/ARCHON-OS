import { Banner as DsBanner, type BannerTone } from "@/components/ui";
import { errorHint, type GuardianError, type TFn } from "@/views/guardian/shared";

export type FeedbackTone = BannerTone;

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Monospace body so API text stays copyable (`select-text`). */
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
 * Renders a classified Guardian error. 503 (missing admin session) and 403
 * (viewer) are the two cases that must never look like a server crash.
 */
export function ErrorBanner({
  error,
  t,
  title,
  className,
}: {
  error: GuardianError | null;
  t: TFn;
  title?: string;
  className?: string;
}) {
  if (!error) return null;
  const tone: FeedbackTone = error.kind === "session" ? "warning" : "danger";
  const heading =
    title ??
    (error.status
      ? t("view.guardian.err_with_status", "Fehler (HTTP {status})", { status: error.status })
      : t("ui.guardian.error_title", "Fehler"));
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
