import { useMemo } from "react";
import { Search, Star, X } from "lucide-react";
import { Avatar, Button, Dot, EmptyState, Input, ListRow, Select, Skeleton, Tabs } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";
import {
  availableDomains,
  personLabel,
  filterProfiles,
  normalizeStatus,
  profileAvatarUrl,
  roleName,
  sortProfiles,
  type ProfileFilterState,
  type StatusFilter,
  type TFn,
} from "@/views/profiles/shared";

export interface ProfileGridProps {
  profiles: ReadonlyArray<AgentProfile>;
  loading: boolean;
  filter: ProfileFilterState;
  counts: { total: number; active: number; standby: number; inactive: number; favorites: number };
  /** Gerade arbeitende Agenten aus /api/v1/gateway/list. */
  liveActiveIds: ReadonlySet<string>;
  selectedId: string | null;
  busy: boolean;
  t: TFn;
  onFilterChange: (patch: Partial<ProfileFilterState>) => void;
  onResetFilters: () => void;
  onSelect: (profileId: string) => void;
  onToggleFavorite: (profileId: string) => void;
  onActivateProfile: (profileId: string) => void;
}

/** Linke Spalte im Agenten-Kader: suchen, eingrenzen, auswählen. */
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
  onActivateProfile,
}: ProfileGridProps) {
  const domains = useMemo(() => availableDomains(profiles), [profiles]);
  const visible = useMemo(() => {
    const base = filterProfiles(profiles, { ...filter, status: filter.status === "work" ? "all" : filter.status });
    return sortProfiles(filter.status === "work" ? base.filter((p) => liveActiveIds.has(p.id)) : base);
  }, [profiles, filter, liveActiveIds]);

  const working = profiles.filter((p) => liveActiveIds.has(p.id)).length;
  const narrowed = filter.query.trim() !== "" || filter.domain !== "all" || filter.favoritesOnly;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="relative">
        <Input
          value={filter.query}
          onChange={(event) => onFilterChange({ query: event.target.value })}
          placeholder="Suchen"
          aria-label={t("view.agent_profiles.suche_placeholder", "Agent, Person oder Bereich suchen")}
          leadingIcon={<Search className="h-4 w-4" />}
        />
        {filter.query ? (
          <button
            type="button"
            onClick={() => onFilterChange({ query: "" })}
            className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
            aria-label="Suche leeren"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      <div className="flex items-center gap-1.5">
        <div className="min-w-0 flex-1">
          <Select className="w-full" value={filter.domain} onChange={(e) => onFilterChange({ domain: e.target.value })} aria-label="Bereich">
            <option value="all">Alle Bereiche</option>
            {domains.map((domain) => (
              <option key={domain} value={domain}>
                {domain}
              </option>
            ))}
          </Select>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-pressed={filter.favoritesOnly}
          onClick={() => onFilterChange({ favoritesOnly: !filter.favoritesOnly })}
          title={filter.favoritesOnly ? "Alle zeigen" : `Nur Favoriten (${counts.favorites})`}
          aria-label="Nur Favoriten"
        >
          <Star className={cn("h-4 w-4 shrink-0", filter.favoritesOnly && "fill-current")} />
        </Button>
      </div>
      <Tabs<StatusFilter>
        aria-label="Zustand"
        className="w-full [&>button]:flex-1 [&>button]:px-1!"
        items={[
          { id: "work", label: `Arbeitet ${working}`, title: "Agenten, die gerade laufen" },
          { id: "active", label: `Bereit ${counts.active + counts.standby}`, title: "Agenten, die Aufgaben annehmen" },
          { id: "inactive", label: `Pausiert ${counts.inactive}`, title: "Agenten, die nichts annehmen" },
        ]}
        value={filter.status}
        onChange={(status) => onFilterChange({ status })}
      />
      <div className="archon-scroll -mr-2 min-h-0 flex-1 overflow-y-auto pr-2">
        {loading && profiles.length === 0 ? (
          <div className="space-y-2 pt-1">
            {Array.from({ length: 6 }).map((_, index) => (
              <Skeleton key={index} className="h-[46px] w-full" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={profiles.length === 0 ? "Noch keine Agenten" : "Kein Agent gefunden"}
            action={narrowed ? <Button onClick={onResetFilters}>Filter zurücksetzen</Button> : undefined}
          />
        ) : (
          visible.map((profile) => {
            const paused = normalizeStatus(profile.status) === "inactive";
            const live = liveActiveIds.has(profile.id);
            const name = personLabel(profile);
            return (
              <div key={profile.id} className="agent-card group relative">
                <ListRow
                  bordered={false}
                  selected={profile.id === selectedId}
                  onClick={() => onSelect(profile.id)}
                  title={
                    <span title={`${name} · ${profile.id}`}>
                      <Dot tone={live ? "ok" : "neutral"} className="mr-1.5 align-middle" title={live ? "Arbeitet" : paused ? "Pausiert" : "Bereit"} />
                      {name}
                    </span>
                  }
                  sub={roleName(profile)}
                  lead={<Avatar src={profileAvatarUrl(profile)} name={name} size={30} />}
                  className="pr-9"
                />
                {paused ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onActivateProfile(profile.id)}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 cursor-pointer rounded-[8px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1 text-xs font-semibold opacity-0 group-hover:opacity-100 focus-visible:opacity-100 disabled:opacity-50"
                  >
                    Aktivieren
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onToggleFavorite(profile.id)}
                    aria-pressed={Boolean(profile.is_favorite)}
                    aria-label={profile.is_favorite ? `${name} aus Favoriten nehmen` : `${name} zu Favoriten`}
                    className={cn(
                      "absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer p-1 focus-visible:opacity-100",
                      !profile.is_favorite && profile.id !== selectedId && "opacity-0 group-hover:opacity-100",
                    )}
                  >
                    <Star className={cn("h-3.5 w-3.5", profile.is_favorite && "fill-current")} />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
