import type { ReactNode } from "react";
import { AlertTriangle, Info, ShieldAlert, X } from "lucide-react";
import { cn } from "@/lib/cn";
import type { KanbanError } from "@/views/operations/errors";
import { errorCopy } from "@/views/operations/errors";
import {
  type TFn,
} from "@/views/operations/shared";
import {
  assigneeAvatarUrl,
  initials,
} from "@/views/operations/format";

type Tone = "info" | "success" | "warning" | "danger";

const TONE_BORDER: Record<Tone, string> = {
  info: "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info)]",
  success: "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning: "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  danger: "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

const TONE_ICON: Record<Tone, ReactNode> = {
  info: <Info className="w-3.5 h-3.5 shrink-0" />,
  success: <Info className="w-3.5 h-3.5 shrink-0" />,
  warning: <AlertTriangle className="w-3.5 h-3.5 shrink-0" />,
  danger: <ShieldAlert className="w-3.5 h-3.5 shrink-0" />,
};

export interface BannerProps {
  tone: Tone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

/** Schmale Statusleiste — eine Zeile, optional mit Schliessen-Knopf. */
export function Banner({ tone, title, children, onDismiss, className }: BannerProps) {
  return (
    <div
      role="status"
      className={cn(
        "flex items-start gap-2 rounded-[var(--radius-sm)] border px-2.5 py-1.5 text-[11px]",
        TONE_BORDER[tone],
        className,
      )}
    >
      <span className="mt-px">{TONE_ICON[tone]}</span>
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold leading-tight">{title}</p>}
        {children && <div className="leading-snug opacity-90">{children}</div>}
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Schließen"
          className="shrink-0 rounded-[var(--radius-xs)] p-0.5 opacity-60 transition-opacity hover:opacity-100 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]"
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}

export interface ErrorBannerProps {
  error: KanbanError;
  t: TFn;
  onDismiss?: () => void;
}

/**
 * Fehleranzeige in zwei Ebenen: Klartext-Titel + Handlungshinweis, darunter
 * die technische Meldung. 503 heisst hier "keine Admin-Sitzung", nicht
 * "Server kaputt" — deshalb Warn- statt Gefahrenton.
 */
export function ErrorBanner({ error, t, onDismiss }: ErrorBannerProps) {
  const copy = errorCopy(error, t);
  const tone: Tone = error.kind === "session" ? "warning" : error.kind === "forbidden" ? "info" : "danger";
  return (
    <Banner tone={tone} title={copy.title} onDismiss={onDismiss}>
      <p>{copy.hint}</p>
      {error.message && (
        <p className="mt-0.5 select-text font-mono text-[10px] opacity-75">{error.message}</p>
      )}
    </Banner>
  );
}

export interface AssigneeAvatarProps {
  name: string;
  avatar?: unknown;
  size?: "xs" | "sm";
}

/** Avatar mit Initialen-Fallback (kein Bild-Fehler-Layout). */
export function AssigneeAvatar({ name, avatar, size = "xs" }: AssigneeAvatarProps) {
  const url = assigneeAvatarUrl(avatar);
  const box = size === "sm" ? "h-5 w-5 text-[8px]" : "h-4 w-4 text-[7.5px]";
  if (url) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        className={cn("shrink-0 rounded-[var(--radius-full)] object-cover", box)}
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-[var(--radius-full)] bg-[var(--surface-muted)] font-bold leading-none text-[var(--text-secondary)]",
        box,
      )}
    >
      {initials(name)}
    </span>
  );
}
