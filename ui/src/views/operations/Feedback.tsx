import type { ReactNode } from "react";
import { Banner as DsBanner, type BannerTone } from "@/components/ui";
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

type Tone = BannerTone;

export interface BannerProps {
  tone: Tone;
  title?: string;
  children?: ReactNode;
  onDismiss?: () => void;
  className?: string;
}

/** Schmale Statusleiste — DS-3: dünner Wrapper über dem zentralen Banner. */
export function Banner({ tone, title, children, onDismiss, className }: BannerProps) {
  return (
    <DsBanner tone={tone} title={title} onDismiss={onDismiss} className={className}>
      {children}
    </DsBanner>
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
        <p className="mt-0.5 select-text font-mono font-sans! text-xs opacity-75">{error.message}</p>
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
  const box = size === "sm" ? "h-5 w-5 text-xs" : "h-4 w-4 text-[7.5px]";
  if (url) {
    return (
      <img
        src={url}
        alt=""
        aria-hidden="true"
        className={cn("shrink-0 rounded-full object-cover", box)}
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
        "flex shrink-0 items-center justify-center rounded-full bg-[var(--ds-bg-subtle)] font-bold leading-none text-[var(--ds-text-secondary)]",
        box,
      )}
    >
      {initials(name)}
    </span>
  );
}
