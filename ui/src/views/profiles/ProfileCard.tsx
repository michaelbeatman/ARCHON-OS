import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { ProfileAvatar } from "@/views/profiles/ProfileAvatar";
import {
  normalizeStatus,
  roleName,
  type ProfileStatus,
  type TFn,
} from "@/views/profiles/shared";

const STATUS_DOT: Record<ProfileStatus, string> = {
  active: "bg-[var(--ds-success)]",
  standby: "bg-[var(--ds-warning)]",
  inactive: "bg-[var(--ds-text-muted)]",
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
  onToggleFavorite?: () => void;
  onActivate?: () => void;
}

/**
 * Kompakte Kaderkarte. Die ganze Karte ist klickbar, aber der Favoriten-Stern
 * liegt als eigenes `<button>` darueber (kein `<button>` im `<button>`).
 * Textselektion wird vor dem Auswahl-Klick abgefangen — derselbe Schutz wie
 * im Watchdog-UI, damit man Modellnamen markieren kann.
 */
export function ProfileCard({ profile, active, busy, t, onSelect, onActivate }: ProfileCardProps) {
  const status = normalizeStatus(profile.status);
  const role = roleName(profile);
  const person = (profile.person_name ?? "").trim();
  const name = person || (profile.name ?? "").trim() || role;
  const handle = (profile.callsign ?? "").trim() || profile.id;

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
      title={`${name} · ${profile.id}`}
      className={cn(
        "agent-card group relative flex w-full items-center border text-left transition-colors cursor-pointer my-1 h-14 grow gap-3 rounded-[12px] p-1.5 shadow-[var(--ds-shadow-raised)] hover:shadow-[var(--ds-shadow-hover)] active:shadow-[var(--ds-shadow-hover)] light:active:border-black light:active:bg-white light:focus-visible:border-black",
        "focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-color)]",
        active
          ? "border-[var(--nav-active-line)] bg-[var(--nav-active-bg)]"
          : "border-[var(--border-subtle)] bg-[var(--surface-card)] hover:border-[var(--border-strong)] light:border-[#b8b8b8] light:hover:border-[#b8b8b8]",
      )}
    >
      <ProfileAvatar profile={profile} size="sm" className="shrink-0" />

      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5">
          <span
            aria-hidden
            title={t(STATUS_LABEL_KEY[status].key, STATUS_LABEL_KEY[status].fallback)}
            className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT[status])}
          />
          <span className="min-w-0 truncate text-xs font-bold leading-tight text-[var(--text-primary)]">
            {name}
          </span>
        </p>
        <p className="mt-0.5 truncate text-xs leading-tight text-[var(--text-muted)]">
          <span className="text-[var(--text-secondary)]">{role}</span>
          {" · "}
          <span className="font-mono">{handle}</span>
        </p>
      </div>

      {status === "inactive" && (
        <button
          type="button"
          disabled={busy}
          onClick={(event) => {
            event.stopPropagation();
            onActivate?.();
          }}
          title="Inaktiv (Zzz) — klicken zum Aktivieren"
          aria-label="Inaktiv (Zzz) — klicken zum Aktivieren"
          className={cn(
            "shrink-0 rounded-[var(--radius-xs)] px-1.5 py-0.5 font-mono text-xs font-black tracking-tighter text-[var(--text-muted)] transition-colors cursor-pointer hover:bg-[var(--surface-elevated)] hover:text-[var(--accent-primary)]",
            busy && "opacity-40 cursor-not-allowed",
          )}
        >
          Zzz
        </button>
      )}
    </div>
  );
}
