import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Cog,
  Flame,
  FolderOpen,
  MessageSquare,
  Monitor,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Store,
  Users,
  Wrench,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Card, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { describeError } from "@/views/profiles/errors";
import { Banner, ErrorBanner, GateBanner } from "@/views/profiles/Feedback";
import { ProfileActivityPanel } from "@/views/profiles/ProfileActivityPanel";
import { ProfileChatTab } from "@/views/profiles/ProfileChatTab";
import { ProfileDeleteDialog } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileEditorPanel } from "@/views/profiles/ProfileEditorPanel";
import { ProfileGrid } from "@/views/profiles/ProfileGrid";
import { ProfilePersonalakteTab } from "@/views/profiles/ProfilePersonalakteTab";
import { ProfileSkillsTab } from "@/views/profiles/ProfileSkillsTab";
import { ProfileSoulTab, SoulModePills } from "@/views/profiles/ProfileSoulTab";
import { useAgentProfiles, type SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import { useSoul } from "@/views/profiles/useSoul";
import {
  EMPTY_FILTER,
  formatCount,
  normalizeStatus,
  type ProfileFilterState,
  type TFn,
} from "@/views/profiles/shared";

/**
 * Agenten-Kader — native 8-Tab-Shell (Paket 5a).
 *
 * Layout: Kopf (KPIs + „Neues Profil"), Tab-Leiste, links die Kader-Liste
 * (immer sichtbar), rechts das Detail mit den Tabs Übersicht /
 * Personalakte / SOUL / Fähigkeiten / Chat / BotScreen / Marktplatz /
 * Operations. Alle Detail-Tabs bleiben gemountet (versteckt statt
 * Unmount), damit Drafts Tab-Wechsel überleben (§3.3) — Lazy-Mount beim
 * ersten Besuch. BotScreen/Marktplatz/Operations sind ehrlich als
 * „folgt in Paket 5c" markiert (keine Fake-Buttons).
 */
type ShellTab = "overview" | "personalakte" | "soul" | "skills" | "chat" | "botscreen" | "marketplace" | "operations";

function GatewayStatusCard({ profileId, t }: { profileId: string | null; t: TFn }) {
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!profileId) {
      setStatus(null);
      return;
    }
    try {
      const data = await apiFetch<{ profiles?: Array<{ id: string; status?: string }> }>("/api/v1/gateway/list", {
        timeoutMs: 15_000,
      });
      const found = (data?.profiles ?? []).find((p) => p.id === profileId);
      setStatus(found?.status ?? "unknown");
      setError(null);
    } catch (e) {
      setError(describeError(e).message);
      setStatus(null);
    }
  }, [profileId]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = async () => {
    if (!profileId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await apiFetch(`/api/v1/gateway/${status === "running" ? "stop" : "start"}`, {
        method: "POST",
        body: { profile_id: profileId },
        timeoutMs: 60_000,
      });
      await load();
    } catch (e) {
      setError(describeError(e).message);
    } finally {
      setBusy(false);
    }
  };

  const isDefault = profileId === "default";
  const running = status === "running";

  return (
    <section className="flex min-h-0 flex-col rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)]" aria-label="Gateway">
      <div className="flex shrink-0 items-center gap-1.5 border-b border-[var(--border-subtle)] px-3 py-1.5">
        <span className="text-[10px] font-bold uppercase tracking-wide text-[var(--text-muted)]">Gateway</span>
        {status && (
          <Badge tone={running ? "success" : "neutral"}>{running ? "Running" : status === "unknown" ? "unbekannt" : "Stopped"}</Badge>
        )}
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-2 px-3 py-2">
        {error && (
          <p className="w-full font-mono text-[10.5px] text-rose-600 dark:text-rose-400" role="alert">
            {error}
          </p>
        )}
        {isDefault ? (
          <span className="text-[11px] italic text-[var(--text-muted)]">Master-Gateway — immer aktiv</span>
        ) : (
          <Button size="sm" variant="secondary" disabled={busy || !profileId} onClick={() => void toggle()}>
            {running ? "Stoppen" : "Starten"}
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          onClick={() => window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openGatewayManagerModal" } }))}
        >
          {t("view.agent_profiles.gateway_manager_open", "Manager öffnen")}
        </Button>
      </div>
    </section>
  );
}

export function AgentProfilesView() {
  const { t } = useI18n();
  const controller = useAgentProfiles();
  const [filter, setFilter] = useState<ProfileFilterState>(EMPTY_FILTER);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [tab, setTab] = useState<ShellTab>("overview");
  const [visited, setVisited] = useState<Set<ShellTab>>(new Set(["overview"]));

  const soul = useSoul(controller.selectedId);

  const patchFilter = useCallback((patch: Partial<ProfileFilterState>) => {
    setFilter((current) => ({ ...current, ...patch }));
  }, []);

  const resetFilters = useCallback(() => setFilter(EMPTY_FILTER), []);

  const onTabChange = useCallback((next: ShellTab) => {
    setTab(next);
    setVisited((prev) => {
      if (prev.has(next)) return prev;
      const s = new Set(prev);
      s.add(next);
      return s;
    });
  }, []);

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

  const handleModelCommit = useCallback(
    (profileId: string, provider: string, model: string, reasoningLevel: string) => {
      void controller.setModel(profileId, provider, model, reasoningLevel);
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

  // Neues Profil: Fokus ins Namensfeld, sobald der Draft-Editor steht.
  const isDraftNew = Boolean(controller.selectedId?.startsWith("custom_agent_") && !controller.profiles.some((p) => p.id === controller.selectedId));
  useEffect(() => {
    if (!isDraftNew) return;
    const to = window.setTimeout(() => document.getElementById("prof-name")?.focus(), 60);
    return () => window.clearTimeout(to);
  }, [isDraftNew, controller.selectedId]);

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

  const tabs = useMemo<ReadonlyArray<TabItem<ShellTab>>>(
    () => [
      { id: "overview", label: t("view.agent_profiles.tab_overview", "Übersicht"), icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
      { id: "personalakte", label: t("view.agent_profiles.tab_personalakte", "Personalakte"), icon: <FolderOpen className="w-3.5 h-3.5" /> },
      { id: "soul", label: t("view.agent_profiles.tab_soul", "SOUL"), icon: <Flame className="w-3.5 h-3.5" /> },
      { id: "skills", label: t("view.agent_profiles.tab_skills", "Fähigkeiten"), icon: <Wrench className="w-3.5 h-3.5" /> },
      { id: "chat", label: t("view.agent_profiles.tab_chat", "Chat"), icon: <MessageSquare className="w-3.5 h-3.5" /> },
      { id: "botscreen", label: t("view.agent_profiles.tab_botscreen", "BotScreen"), icon: <Monitor className="w-3.5 h-3.5" /> },
      { id: "marketplace", label: t("view.agent_profiles.tab_marketplace", "Marktplatz"), icon: <Store className="w-3.5 h-3.5" /> },
      { id: "operations", label: t("view.agent_profiles.tab_operations", "Operations"), icon: <Cog className="w-3.5 h-3.5" /> },
    ],
    [t],
  );

  const paneClass = (id: ShellTab) => (tab === id ? "flex min-h-0 flex-1 flex-col" : "hidden");

  const placeholder5c = (title: string) => (
    <div className="flex h-full min-h-0 items-center justify-center p-6">
      <div className="max-w-md space-y-2 text-center">
        <p className="text-sm font-bold text-[var(--text-primary)]">{title}</p>
        <p className="text-[11.5px] leading-snug text-[var(--text-muted)]">
          {t(
            "view.agent_profiles.tab_5c_hint",
            "Dieser Bereich folgt in Paket 5c (BotScreen/PbD, Marktplatz, Agent-Operations). Bis dahin ehrlich leer — keine Fake-Aktionen.",
          )}
        </p>
      </div>
    </div>
  );

  return (
    <div data-archon-datalist="1" className="flex h-full min-h-0 w-full flex-col gap-3 overflow-y-auto">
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
            variant="primary"
            onClick={() => {
              controller.createDraft();
              onTabChange("overview");
            }}
            disabled={controller.busy}
          >
            <Plus className="h-3.5 w-3.5" />
            {t("view.agent_profiles.new_profile", "Neues Profil")}
          </Button>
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

      {/* Tab-Leiste */}
      <Tabs items={tabs} value={tab} onChange={onTabChange} aria-label={t("view.agent_profiles.panel_tabs", "Detail-Panel")} className="shrink-0 self-start" />

      {/* Arbeitsbereich: Kader-Liste links, Detail-Tabs rechts */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,460px)]">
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

        <div className="flex min-h-0 min-w-0 flex-col">
          <section className={paneClass("overview")} aria-label={t("view.agent_profiles.tab_overview", "Übersicht")}>
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="min-h-0 flex-1">
                <ProfileEditorPanel
                  profile={controller.selected}
                  models={controller.models}
                  busy={controller.busy}
                  t={t}
                  onSave={handleSave}
                  onToggleFavorite={handleFavorite}
                  onAvatarUpload={handleAvatar}
                  onRequestDelete={setDeleteTarget}
                  soulControls={<SoulModePills soul={soul} t={t} />}
                  onModelCommit={handleModelCommit}
                />
              </div>
              <div className="grid h-52 shrink-0 grid-cols-2 gap-3">
                <ProfileActivityPanel profileId={controller.selectedId} t={t} />
                <GatewayStatusCard profileId={controller.selectedId} t={t} />
              </div>
            </div>
          </section>

          {visited.has("personalakte") && (
            <section className={paneClass("personalakte")} aria-label={t("view.agent_profiles.tab_personalakte", "Personalakte")}>
              <ProfilePersonalakteTab profileId={controller.selectedId} t={t} />
            </section>
          )}

          {visited.has("soul") && (
            <section className={paneClass("soul")} aria-label={t("view.agent_profiles.tab_soul", "SOUL")}>
              <ProfileSoulTab profileId={controller.selectedId} soul={soul} t={t} />
            </section>
          )}

          {visited.has("skills") && (
            <section className={paneClass("skills")} aria-label={t("view.agent_profiles.tab_skills", "Fähigkeiten")}>
              <ProfileSkillsTab
                profile={controller.selected}
                busy={controller.busy}
                t={t}
                onAssignSkill={(profileId, skillName) => void controller.assignSkill(profileId, skillName)}
                onPatchToolsSkills={(profile, patch) => void controller.patchToolsSkills(profile, patch)}
              />
            </section>
          )}

          {visited.has("chat") && (
            <section className={paneClass("chat")} aria-label={t("view.agent_profiles.tab_chat", "Chat")}>
              <ProfileChatTab profile={controller.selected} t={t} />
            </section>
          )}

          {visited.has("botscreen") && (
            <section className={paneClass("botscreen")} aria-label={t("view.agent_profiles.tab_botscreen", "BotScreen")}>
              {placeholder5c(t("view.agent_profiles.tab_botscreen", "BotScreen"))}
            </section>
          )}

          {visited.has("marketplace") && (
            <section className={paneClass("marketplace")} aria-label={t("view.agent_profiles.tab_marketplace", "Marktplatz")}>
              {placeholder5c(t("view.agent_profiles.tab_marketplace", "Marktplatz"))}
            </section>
          )}

          {visited.has("operations") && (
            <section className={paneClass("operations")} aria-label={t("view.agent_profiles.tab_operations", "Operations")}>
              {placeholder5c(t("view.agent_profiles.tab_operations", "Operations"))}
            </section>
          )}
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
