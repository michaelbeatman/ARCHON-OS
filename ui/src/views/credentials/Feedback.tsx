import { Banner as DsBanner, type BannerTone } from "@/components/ui";
import { errorHint, type CredentialsError, type TFn } from "@/views/credentials/shared";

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
