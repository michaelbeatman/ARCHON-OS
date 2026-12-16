import { useMemo } from "react";
import { Search, Star, X } from "lucide-react";
import { Badge, Button, EmptyState, Input, Select, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import { ProfileCard } from "@/views/profiles/ProfileCard";
import {
  availableDomains,
  filterProfiles,
  sortProfiles,
  type ProfileFilterState,
  type TFn,
} from "@/views/profiles/shared";

export interface ProfileGridProps {
  profiles: ReadonlyArray<AgentProfile>;
  loading: boolean;
  filter: ProfileFilterState;
  counts: { total: number; active: number; standby: number; inactive: number; favorites: number };
  /** Live laufende Profile aus /api/v1/gateway/list (wie Legacy isProfileDeployedActive). */
  liveActiveIds?: ReadonlySet<string>;
  selectedId: string | null;
  busy: boolean;
  t: TFn;
  onFilterChange: (patch: Partial<ProfileFilterState>) => void;
  onResetFilters: () => void;
  onSelect: (profileId: string) => void;
  onToggleFavorite: (profileId: string) => void;
}

export function ProfileGrid({
  profiles,
  loading,
  filter,
  counts,
  liveActiveIds,
  selectedId,
  busy,
  t,
  onFilterChange,
  onResetFilters,
  onSelect,
  onToggleFavorite,
}: ProfileGridProps) {
  const domains = useMemo(() => availableDomains(profiles), [profiles]);
  const visible = useMemo(() => {
    const base = filterProfiles(profiles, {
      ...filter,
      status: liveActiveIds && filter.status === "active" ? "all" : filter.status,
    });
    const gated =
      liveActiveIds && filter.status === "active"
        ? base.filter((p) => liveActiveIds.has(p.id))
        : base;
    return sortProfiles(gated);
  }, [profiles, filter, liveActiveIds]);

  const liveActiveCount = liveActiveIds ? liveActiveIds.size : counts.active;

  const filtersDirty =
    filter.query.trim() !== "" || filter.domain !== "all" || filter.status !== "all" || filter.favoritesOnly;

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {/* Suche */}
      <div className="relative min-w-0">
        <Input
          value={filter.query}
          onChange={(event) => onFilterChange({ query: event.target.value })}
          placeholder={t("view.agent_profiles.suche_placeholder", "Suchen…")}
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

      {/* Domänen-Select (wie Legacy) */}
      {domains.length > 1 && (
        <Select
          value={filter.domain}
          onChange={(e) => onFilterChange({ domain: e.target.value })}
          aria-label={t("view.agent_profiles.alle_domaenen", "Alle Domänen")}
          className="text-[11px]"
        >
          <option value="all">{t("view.agent_profiles.alle_domaenen", "Alle Domänen")}</option>
          {domains.map((domain) => (
            <option key={domain} value={domain}>
              {domain}
            </option>
          ))}
        </Select>
      )}

      {/* Kompakte 3er-Leiste wie Legacy: Aktiv (1) | Favoriten | Alle (73) */}
      <div className="flex items-center justify-between gap-1 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-card)] p-0.5 text-[10.5px]">
        <button
          type="button"
          onClick={() => onFilterChange({ status: "active", favoritesOnly: false })}
          aria-pressed={filter.status === "active" && !filter.favoritesOnly}
          className={cn(
            "flex-1 rounded-[var(--radius-sm)] px-2 py-1 font-semibold transition-colors cursor-pointer whitespace-nowrap",
            filter.status === "active" && !filter.favoritesOnly
              ? "border border-[var(--text-primary)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          {t("ui.agent_profiles.status_active", "Aktiv")} ({liveActiveCount})
        </button>
        <button
          type="button"
          onClick={() => onFilterChange({ status: "all", favoritesOnly: !filter.favoritesOnly })}
          aria-pressed={filter.favoritesOnly}
          className={cn(
            "flex-1 rounded-[var(--radius-sm)] px-2 py-1 font-semibold transition-colors cursor-pointer whitespace-nowrap",
            filter.favoritesOnly
              ? "border border-[var(--text-primary)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          {t("view.agent_profiles.kpi_favorites", "Favoriten")} ({counts.favorites})
        </button>
        <button
          type="button"
          onClick={() => onFilterChange({ status: "all", favoritesOnly: false })}
          aria-pressed={filter.status === "all" && !filter.favoritesOnly}
          className={cn(
            "flex-1 rounded-[var(--radius-sm)] px-2 py-1 font-semibold transition-colors cursor-pointer whitespace-nowrap",
            filter.status === "all" && !filter.favoritesOnly
              ? "border border-[var(--text-primary)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          {t("view.agent_profiles.alle", "Alle")} ({counts.total})
        </button>
        <button
          type="button"
          onClick={() => onFilterChange({ status: "inactive", favoritesOnly: false })}
          aria-pressed={filter.status === "inactive" && !filter.favoritesOnly}
          title={t("ui.agent_profiles.status_inactive", "Inaktive Profile (Schlafmodus)")}
          className={cn(
            "rounded-[var(--radius-sm)] px-2 py-1 font-mono font-bold transition-colors cursor-pointer whitespace-nowrap",
            filter.status === "inactive" && !filter.favoritesOnly
              ? "border border-[var(--text-primary)] bg-[var(--surface-elevated)] text-[var(--text-primary)]"
              : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
          )}
        >
          Zzz ({counts.inactive})
        </button>
      </div>
      {filtersDirty && (
        <Button size="xs" variant="ghost" onClick={onResetFilters} className="self-start">
          {t("ui.agent_profiles.reset", "Zurücksetzen")}
        </Button>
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
          <div className="grid grid-cols-1 gap-2">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-[54px] w-full" />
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
          <div className="grid grid-cols-1 gap-2">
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
