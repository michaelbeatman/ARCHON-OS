import { useCallback, useMemo, useState } from "react";
import { RefreshCw, Users } from "lucide-react";
import { Badge, Button, Card, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { Banner, ErrorBanner, GateBanner } from "@/views/profiles/Feedback";
import { ProfileDeleteDialog } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileEditorPanel } from "@/views/profiles/ProfileEditorPanel";
import { ProfileGrid } from "@/views/profiles/ProfileGrid";
import { useAgentProfiles, type SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import {
  EMPTY_FILTER,
  formatCount,
  normalizeStatus,
  type ProfileFilterState,
} from "@/views/profiles/shared";

/**
 * Agenten-Kader (Hermes-Profile).
 *
 * Layout: KPI-Leiste oben, links das filterbare Kartenraster, rechts der
 * Editor. Bewusst KEIN Drawer — der Editor enthaelt einen langen
 * System-Prompt, den man beim Vergleichen mit der Karte daneben sehen will.
 */
export function AgentProfilesView() {
  const { t } = useI18n();
  const controller = useAgentProfiles();
  const [filter, setFilter] = useState<ProfileFilterState>(EMPTY_FILTER);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const patchFilter = useCallback((patch: Partial<ProfileFilterState>) => {
    setFilter((current) => ({ ...current, ...patch }));
  }, []);

  const resetFilters = useCallback(() => setFilter(EMPTY_FILTER), []);

  const handleSave = useCallback(
    (payload: SaveProfilePayload) => {
      void controller.save(payload);
    },
    [controller],
  );

  const handleFavorite = useCallback(
    (profileId: string) => {
      const profile = controller.profiles.find((p) => p.id === profileId);
      if (!profile) return;
      void controller.setFavorite(profileId, !profile.is_favorite);
    },
    [controller],
  );

  const handleAvatar = useCallback(
    (profileId: string, dataUrl: string) => {
      void controller.uploadAvatar(profileId, dataUrl);
    },
    [controller],
  );

  const handleDeleteConfirm = useCallback(
    (profileId: string) => {
      void controller.remove(profileId).then(() => setDeleteTarget(null));
    },
    [controller],
  );

  const deleteProfile = useMemo(
    () => controller.profiles.find((p) => p.id === deleteTarget) ?? null,
    [controller.profiles, deleteTarget],
  );

  const counts = controller.counts;
  const activeShare = counts.total > 0 ? Math.round((counts.active / counts.total) * 100) : 0;

  const kpis: ReadonlyArray<{ label: string; value: string; tone: string }> = [
    {
      label: t("view.agent_profiles.kpi_total", "Spezialisten"),
      value: formatCount(counts.total),
      tone: "text-[var(--text-primary)]",
    },
    {
      label: t("ui.agent_profiles.status_active", "Aktiv"),
      value: `${formatCount(counts.active)} · ${activeShare}%`,
      tone: "text-[var(--status-success)]",
    },
    {
      label: t("ui.agent_profiles.status_ready_standby", "Standby"),
      value: formatCount(counts.standby),
      tone: "text-[var(--status-warning)]",
    },
    {
      label: t("view.agent_profiles.kpi_favorites", "Favoriten"),
      value: formatCount(counts.favorites),
      tone: "text-[var(--accent-primary)]",
    },
  ];

  const selectedStatus = controller.selected ? normalizeStatus(controller.selected.status) : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Kopfzeile */}
      <Card className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Users className="h-4 w-4 text-[var(--accent-primary)]" />
            <h1 className="text-base font-bold tracking-tight text-[var(--text-primary)]">
              {t("view.agent_profiles.agentenkader", "Agentenkader")}
            </h1>
            <Badge tone="accent" className="text-[9.5px]">
              {t("view.agent_profiles.domaenen_count", "8 Domänen")}
            </Badge>
            {selectedStatus && (
              <Badge
                tone={selectedStatus === "active" ? "success" : selectedStatus === "standby" ? "warning" : "neutral"}
                className="text-[9.5px]"
              >
                {t("view.agent_profiles.selected", "Auswahl")}: {controller.selectedId}
              </Badge>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            {t(
              "view.agent_profiles.subtitle",
              "Spezialisten-Profile, Modelle und System-Prompts verwalten — Änderungen an Rechten laufen über das Owner-Gate.",
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* KPI-Leiste */}
          <div className="flex items-center gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-subtle)] px-3 py-1.5">
            {kpis.map((kpi) => (
              <div key={kpi.label} className="min-w-0 text-center">
                <p className={cn("font-mono text-[13px] font-bold leading-none", kpi.tone)}>{kpi.value}</p>
                <p className="mt-0.5 whitespace-nowrap text-[9px] uppercase tracking-wide text-[var(--text-muted)]">
                  {kpi.label}
                </p>
              </div>
            ))}
          </div>

          <Button
            size="sm"
            variant="secondary"
            onClick={() => void controller.reload(false)}
            disabled={controller.refreshing}
            title={t("view.agent_profiles.reload_hint", "Profilliste neu laden")}
          >
            <RefreshCw className={cn("h-3.5 w-3.5", controller.refreshing && "animate-spin")} />
            {t("view.agent_profiles.neu_laden", "Neu laden")}
          </Button>
        </div>
      </Card>

      {/* Meldungen */}
      <div className="shrink-0 space-y-2">
        {controller.loadError && (
          <ErrorBanner
            error={controller.loadError}
            t={t}
            title={t("view.agent_profiles.load_error", "Profilliste nicht erreichbar")}
            onDismiss={() => void controller.reload(false)}
          />
        )}
        {controller.modelsError && !controller.loadError && (
          <ErrorBanner
            error={controller.modelsError}
            t={t}
            title={t("view.agent_profiles.models_error", "Modellkatalog nicht erreichbar")}
          />
        )}
        {controller.gate && (
          <GateBanner gate={controller.gate} t={t} onDismiss={controller.dismissGate} />
        )}
        {controller.actionError && (
          <ErrorBanner
            error={controller.actionError}
            t={t}
            title={t("view.agent_profiles.action_error", "Aktion fehlgeschlagen")}
            onDismiss={controller.dismissError}
          />
        )}
        {controller.notice && (
          <Banner
            tone="success"
            title={controller.notice}
            onDismiss={controller.dismissNotice}
          />
        )}
      </div>

      {/* Arbeitsbereich */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
        <div className="flex min-h-0 min-w-0 flex-col">
          {controller.loading && controller.profiles.length === 0 ? (
            <div className="space-y-2">
              <Skeleton className="h-8 w-full" />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 6 }).map((_, index) => (
                  <Skeleton key={index} className="h-32 w-full" />
                ))}
              </div>
            </div>
          ) : (
            <ProfileGrid
              profiles={controller.profiles}
              loading={controller.loading}
              filter={filter}
              counts={counts}
              selectedId={controller.selectedId}
              busy={controller.busy}
              t={t}
              onFilterChange={patchFilter}
              onResetFilters={resetFilters}
              onSelect={controller.select}
              onToggleFavorite={handleFavorite}
            />
          )}
        </div>

        <div className="min-h-0 min-w-0">
          <ProfileEditorPanel
            profile={controller.selected}
            models={controller.models}
            busy={controller.busy}
            t={t}
            onSave={handleSave}
            onToggleFavorite={handleFavorite}
            onAvatarUpload={handleAvatar}
            onRequestDelete={setDeleteTarget}
          />
        </div>
      </div>

      <ProfileDeleteDialog
        profile={deleteProfile}
        open={deleteTarget !== null}
        busy={controller.busy}
        t={t}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default AgentProfilesView;
