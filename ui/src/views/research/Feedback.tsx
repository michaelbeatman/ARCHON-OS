import { Banner as DsBanner, type BannerTone } from "@/components/ui";
import { errorHint, type ResearchError } from "@/views/research/errors";
import type { TFn } from "@/views/research/shared";

export type FeedbackTone = BannerTone;

export interface FeedbackBannerProps {
  tone: FeedbackTone;
  title: string;
  /** Monospace body so API text stays copyable (`select-text`). */
  message?: string | null;
  hint?: string | null;
  className?: string;
  action?: React.ReactNode;
}

/** Inline status banner — DS-3: dünner Wrapper über dem zentralen Banner. */
export function FeedbackBanner({
  tone,
  title,
  message,
  hint,
  className,
  action,
}: FeedbackBannerProps) {
  return (
    <DsBanner tone={tone} title={title} action={action} className={className}>
      {message && <p className="mt-0.5 font-mono font-sans! text-xs leading-snug break-words opacity-90">{message}</p>}
      {hint && <p className="text-xs leading-snug opacity-80">{hint}</p>}
    </DsBanner>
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
