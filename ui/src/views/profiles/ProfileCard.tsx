import { Star, Cpu } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import {
  domainShortLabel,
  normalizeStatus,
  roleName,
  truncate,
  type ProfileStatus,
  type TFn,
} from "@/views/profiles/shared";

const STATUS_TONE: Record<ProfileStatus, BadgeTone> = {
  active: "success",
  standby: "warning",
  inactive: "neutral",
};

const STATUS_LABEL_KEY: Record<ProfileStatus, { key: string; fallback: string }> = {
  active: { key: "ui.agent_profiles.status_active", fallback: "Aktiv" },
  standby: { key: "ui.agent_profiles.status_ready_standby", fallback: "Bereit (Standby)" },
  inactive: { key: "ui.agent_profiles.status_inactive", fallback: "Inaktiv" },
};

export interface ProfileCardProps {
  profile: AgentProfile;
  active: boolean;
  busy: boolean;
  t: TFn;
  onSelect: () => void;
  onToggleFavorite: () => void;
}

/**
 * Kompakte Kaderkarte. Die ganze Karte ist klickbar, aber der Favoriten-Stern
 * liegt als eigenes `<button>` darueber (kein `<button>` im `<button>`).
 * Textselektion wird vor dem Auswahl-Klick abgefangen — derselbe Schutz wie
 * im Watchdog-UI, damit man Modellnamen markieren kann.
 */
export function ProfileCard({ profile, active, busy, t, onSelect, onToggleFavorite }: ProfileCardProps) {
  const status = normalizeStatus(profile.status);
  const role = roleName(profile);
  const person = (profile.person_name ?? "").trim();
  const description = (profile.description ?? "").trim();
  const favorite = Boolean(profile.is_favorite);

  const handleSelect = () => {
    if (window.getSelection()?.toString().trim()) return;
    onSelect();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={active}
      onClick={handleSelect}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect();
        }
      }}
      className={cn(
        "group relative flex w-full flex-col gap-2 rounded-[var(--radius-md)] border p-2.5 text-left transition-colors cursor-pointer",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
        active
          ? "border-[var(--accent-primary)] bg-[var(--accent-soft)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)]",
      )}
    >
      <div className="flex items-start gap-2">
        <ProfileAvatar profile={profile} size="md" />

        <div className="min-w-0 flex-1">
          <p className="truncate text-[11.5px] font-bold leading-tight text-[var(--text-primary)]">
            {person || role}
          </p>
          <p className="truncate text-[10.5px] leading-tight text-[var(--text-secondary)]">
            {person ? role : profile.id}
          </p>
          <p className="mt-0.5 truncate text-[9.5px] font-mono text-[var(--text-muted)]">{profile.id}</p>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            onToggleFavorite();
          }}
          title={
            favorite
              ? t("ui.agent_profiles.favorite_remove", "Aus Favoriten entfernen")
              : t("ui.agent_profiles.favorite_add", "Zu Favoriten hinzufügen")
          }
          aria-label={
            favorite
              ? t("ui.agent_profiles.favorite_remove", "Aus Favoriten entfernen")
              : t("ui.agent_profiles.favorite_add", "Zu Favoriten hinzufügen")
          }
          aria-pressed={favorite}
          className={cn(
            "shrink-0 rounded-[var(--radius-xs)] p-1 transition-colors cursor-pointer",
            "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
            busy && "opacity-40 cursor-not-allowed",
            favorite
              ? "text-[var(--status-warning)] hover:bg-[var(--surface-muted)]"
              : "text-[var(--text-muted)] hover:text-[var(--status-warning)] hover:bg-[var(--surface-muted)]",
          )}
        >
          <Star className={cn("w-3.5 h-3.5", favorite && "fill-current")} />
        </button>
      </div>

      {description && (
        <p className="text-[10px] leading-snug text-[var(--text-muted)] select-text">
          {truncate(description, 110)}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-1">
        <Badge tone={STATUS_TONE[status]} className="text-[9px]">
          {t(STATUS_LABEL_KEY[status].key, STATUS_LABEL_KEY[status].fallback)}
        </Badge>
        {(profile.category ?? "").trim() && (
          <Badge tone="neutral" className="text-[9px]">
            {domainShortLabel(profile.category ?? "")}
          </Badge>
        )}
      </div>

      {profile.model && (
        <p
          className="flex items-center gap-1 truncate text-[9.5px] font-mono text-[var(--text-muted)]"
          title={`${profile.provider ?? "—"} / ${profile.model}`}
        >
          <Cpu className="w-2.5 h-2.5 shrink-0" />
          <span className="truncate">{truncate(profile.model, 26)}</span>
        </p>
      )}
    </div>
  );
}
