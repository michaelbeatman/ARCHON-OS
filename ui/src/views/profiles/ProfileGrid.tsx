import { useMemo } from "react";
import { Search, Star, X } from "lucide-react";
import { Badge, Button, EmptyState, Input, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { ProfileCard } from "@/views/profiles/ProfileCard";
import {
  availableDomains,
  domainShortLabel,
  filterProfiles,
  sortProfiles,
  type ProfileFilterState,
  type ProfileStatus,
  type StatusFilter,
  type TFn,
} from "@/views/profiles/shared";

export interface ProfileGridProps {
  profiles: ReadonlyArray<AgentProfile>;
  loading: boolean;
  filter: ProfileFilterState;
  counts: { total: number; active: number; standby: number; inactive: number; favorites: number };
  selectedId: string | null;
  busy: boolean;
  t: TFn;
  onFilterChange: (patch: Partial<ProfileFilterState>) => void;
  onResetFilters: () => void;
  onSelect: (profileId: string) => void;
  onToggleFavorite: (profileId: string) => void;
}

const STATUS_PILLS: ReadonlyArray<{ id: StatusFilter; labelKey: string; fallback: string }> = [
  { id: "all", labelKey: "view.agent_profiles.alle", fallback: "Alle" },
  { id: "active", labelKey: "ui.agent_profiles.status_active", fallback: "Aktiv" },
  { id: "standby", labelKey: "ui.agent_profiles.status_ready_standby", fallback: "Bereit (Standby)" },
  { id: "inactive", labelKey: "ui.agent_profiles.status_inactive", fallback: "Inaktiv" },
];

export function ProfileGrid({
  profiles,
  loading,
  filter,
  counts,
  selectedId,
  busy,
  t,
  onFilterChange,
  onResetFilters,
  onSelect,
  onToggleFavorite,
}: ProfileGridProps) {
  const domains = useMemo(() => availableDomains(profiles), [profiles]);
  const visible = useMemo(() => sortProfiles(filterProfiles(profiles, filter)), [profiles, filter]);

  const statusCount = (id: StatusFilter): number => {
    if (id === "all") return counts.total;
    return counts[id as Exclude<ProfileStatus, never>];
  };

  const filtersDirty =
    filter.query.trim() !== "" || filter.domain !== "all" || filter.status !== "all" || filter.favoritesOnly;

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {/* Suche + Favoriten-Filter */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Input
            value={filter.query}
            onChange={(event) => onFilterChange({ query: event.target.value })}
            placeholder={t("view.agent_profiles.suche_placeholder", "Agent, Person oder Domäne suchen…")}
            aria-label={t("view.agent_profiles.suche_placeholder", "Agent, Person oder Domäne suchen…")}
            className="text-[11.5px]"
            leadingIcon={<Search className="w-3.5 h-3.5" />}
          />
          {filter.query && (
            <button
              type="button"
              onClick={() => onFilterChange({ query: "" })}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
              aria-label={t("ui.agent_profiles.remove", "Entfernen")}
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onFilterChange({ favoritesOnly: !filter.favoritesOnly })}
          aria-pressed={filter.favoritesOnly}
          title={t("ui.agent_profiles.favorite_add", "Zu Favoriten hinzufügen")}
          className={cn(
            "inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border px-2 py-1.5 text-[10.5px] font-semibold transition-colors cursor-pointer",
            filter.favoritesOnly
              ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
              : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          <Star className={cn("w-3 h-3", filter.favoritesOnly && "fill-current")} />
          {counts.favorites}
        </button>
      </div>

      {/* Status-Filter */}
      <div className="flex flex-wrap items-center gap-1">
        {STATUS_PILLS.map((pill) => {
          const active = filter.status === pill.id;
          return (
            <button
              key={pill.id}
              type="button"
              onClick={() => onFilterChange({ status: pill.id })}
              aria-pressed={active}
              className={cn(
                "rounded-[var(--radius-full)] border px-2 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
                active
                  ? "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--surface-card)] text-[var(--text-muted)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]",
              )}
            >
              {t(pill.labelKey, pill.fallback)}
              <span className="ml-1 font-mono opacity-70">{statusCount(pill.id)}</span>
            </button>
          );
        })}
        {filtersDirty && (
          <Button size="xs" variant="ghost" onClick={onResetFilters}>
            {t("ui.agent_profiles.reset", "Zurücksetzen")}
          </Button>
        )}
      </div>

      {/* Domaenen-Filter */}
      {domains.length > 1 && (
        <div className="flex flex-wrap items-center gap-1 border-t border-[var(--border-subtle)] pt-2">
          <button
            type="button"
            onClick={() => onFilterChange({ domain: "all" })}
            aria-pressed={filter.domain === "all"}
            className={cn(
              "rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
              filter.domain === "all"
                ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] border border-[var(--border-default)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
            )}
          >
            {t("view.agent_profiles.alle_domaenen", "Alle Domänen")}
          </button>
          {domains.map((domain) => {
            const active = filter.domain === domain;
            return (
              <button
                key={domain}
                type="button"
                onClick={() => onFilterChange({ domain })}
                aria-pressed={active}
                title={domain}
                className={cn(
                  "rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[10px] font-semibold transition-colors cursor-pointer",
                  active
                    ? "bg-[var(--surface-elevated)] text-[var(--text-primary)] border border-[var(--border-default)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
                )}
              >
                {domainShortLabel(domain)}
              </button>
            );
          })}
        </div>
      )}

      {/* Ergebniszahl */}
      <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)]">
        <span className="select-text">
          {t("view.agent_profiles.ergebnisse", "{shown} von {total} Profilen", {
            shown: visible.length,
            total: counts.total,
          })}
        </span>
        {loading && <span>{t("ui.agent_profiles.cadre_loading", "Lade Agenten-Kader…")}</span>}
      </div>

      {/* Kartenraster */}
      <div className="min-h-0 flex-1 overflow-y-auto archon-scroll pr-0.5">
        {loading && profiles.length === 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-32 w-full" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={
              profiles.length === 0
                ? t("ui.agent_profiles.cadre_empty", "Keine Agentenprofile vorhanden.")
                : t("ui.agent_profiles.search_empty", "Keine Profile gefunden.")
            }
            description={
              filtersDirty
                ? t("view.agent_profiles.filter_hint", "Filter lockern oder zurücksetzen, um mehr Profile zu sehen.")
                : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2">
            {visible.map((profile) => (
              <ProfileCard
                key={profile.id}
                profile={profile}
                active={profile.id === selectedId}
                busy={busy}
                t={t}
                onSelect={() => onSelect(profile.id)}
                onToggleFavorite={() => onToggleFavorite(profile.id)}
              />
            ))}
          </div>
        )}
      </div>

      {filter.favoritesOnly && visible.length > 0 && (
        <Badge tone="warning" className="self-start text-[9px]">
          <Star className="w-2.5 h-2.5 fill-current" />
          {t("view.agent_profiles.kpi_favorites", "Favoriten")}
        </Badge>
      )}
    </div>
  );
}
