import { useEffect, useState } from "react";
import { UserRound } from "lucide-react";
import type { AgentProfile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { profileAvatarUrl, profileInitials } from "@/views/profiles/shared";

export interface ProfileAvatarProps {
  profile: AgentProfile;
  /** Kantenlaenge in px — steuert nur die Utility-Klassen, kein Inline-Style. */
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
}

const SIZES: Record<NonNullable<ProfileAvatarProps["size"]>, { box: string; text: string }> = {
  sm: { box: "w-8 h-8", text: "text-[10px]" },
  md: { box: "w-11 h-11", text: "text-[13px]" },
  lg: { box: "w-20 h-20", text: "text-xl" },
  xl: { box: "w-[110px] h-[110px]", text: "text-2xl" },
};

/**
 * Avatar mit dreistufigem Fallback:
 *  1. echtes Bild (bzw. deterministisch gehashter Standard-Avatar)
 *  2. Initialen, wenn das Bild nicht laedt
 *  3. generisches Icon, wenn nicht einmal Initialen ableitbar sind
 *
 * Der `<img>`-Fehlerzustand wird pro URL zurueckgesetzt, damit ein neuer
 * Avatar nach dem Upload nicht dauerhaft als "kaputt" gilt.
 */
export function ProfileAvatar({ profile, size = "md", className }: ProfileAvatarProps) {
  const url = profileAvatarUrl(profile);
  const [failed, setFailed] = useState(false);
  const dims = SIZES[size];

  useEffect(() => {
    setFailed(false);
  }, [url]);

  const initials = profileInitials(profile);

  return (
    <span
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[var(--radius-full)]",
        "border border-[var(--border-subtle)] bg-[var(--surface-muted)]",
        dims.box,
        className,
      )}
      aria-hidden="true"
    >
      {url && !failed ? (
        <img
          src={url}
          alt=""
          loading="lazy"
          decoding="async"
          className="w-full h-full object-cover"
          onError={() => setFailed(true)}
        />
      ) : initials !== "?" ? (
        <span className={cn("font-bold text-[var(--text-secondary)] tracking-tight", dims.text)}>
          {initials}
        </span>
      ) : (
        <UserRound className="w-1/2 h-1/2 text-[var(--text-muted)]" />
      )}
    </span>
  );
}
