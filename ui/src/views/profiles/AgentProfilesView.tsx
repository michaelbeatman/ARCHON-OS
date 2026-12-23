import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, Save, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Button, PageHeader, PageShell, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { Banner, ErrorBanner, GateBanner } from "@/views/profiles/Feedback";
import { HeaderAvatarOverlay } from "@/views/profiles/HeaderAvatarOverlay";
import { ProfileActivityPanel } from "@/views/profiles/ProfileActivityPanel";
import { ProfileChatTab } from "@/views/profiles/ProfileChatTab";
import { ProfileDeleteDialog } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileBotScreenTab } from "@/views/profiles/ProfileBotScreenTab";
import { ProfileEditorPanel, type ProfileEditorHandle } from "@/views/profiles/ProfileEditorPanel";
import { ProfileGrid } from "@/views/profiles/ProfileGrid";
import { ProfileMarketplaceTab } from "@/views/profiles/ProfileMarketplaceTab";
import { ProfileOperationsTab } from "@/views/profiles/ProfileOperationsTab";
import { ProfilePersonalakteTab } from "@/views/profiles/ProfilePersonalakteTab";
import { ProfileScorecardStrip } from "@/views/profiles/ProfileScorecardStrip";
import { ProfileSkillsTab } from "@/views/profiles/ProfileSkillsTab";
import { ProfileSoulTab } from "@/views/profiles/ProfileSoulTab";
import { useAgentProfiles, type SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import { useSoul } from "@/views/profiles/useSoul";
import {
  EMPTY_FILTER,
  isLockedProfile,
  isProtectedProfile,
  type ProfileFilterState,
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

export function AgentProfilesView() {
  const { t } = useI18n();
  const controller = useAgentProfiles();
  const [filter, setFilter] = useState<ProfileFilterState>(() => ({ ...EMPTY_FILTER, status: "active" }));
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [chosenTab, setTab] = useState<ShellTab>("overview");
  const [visited, setVisited] = useState<Set<ShellTab>>(new Set(["overview"]));
  const [liveActiveIds, setLiveActiveIds] = useState<Set<string>>(() => new Set(["default"]));

  useEffect(() => {
    setAvatarDraft(null);
    setAvatarError(null);
  }, [controller.selectedId]);

  // Inaktives Profil: nur die Übersicht mit „Aktivieren“. dataId = null hält
  // Soul, Akte, Chat und Aktivitäten geschlossen (der Server lehnt mit 423 ab).
  const profileLocked = isLockedProfile(controller.selected);
  const dataId = profileLocked ? null : controller.selectedId;
  const tab: ShellTab = profileLocked ? "overview" : chosenTab;

  const soul = useSoul(dataId);

  // Live laufende Gateway-Profile laden (wie Legacy isProfileDeployedActive -> "Aktiv (1)")
  useEffect(() => {
    let alive = true;
    const loadLive = async () => {
      try {
        const data = await apiFetch<{ profiles?: Array<{ id: string; status?: string }> }>("/api/v1/gateway/list", {
          timeoutMs: 10_000,
        });
        if (!alive) return;
        const next = new Set<string>();
        for (const p of data?.profiles ?? []) {
          const st = (p.status ?? "").toLowerCase().trim();
          if (st === "active" || st === "idle" || st === "running") next.add(p.id);
        }
        if (next.size === 0) next.add("default");
        setLiveActiveIds(next);
      } catch {
        /* Gateway nicht erreichbar -> Fallback "default" bleibt */
      }
    };
    void loadLive();
    const onGw = () => void loadLive();
    window.addEventListener("archon:gateway-updated", onGw);
    return () => {
      alive = false;
      window.removeEventListener("archon:gateway-updated", onGw);
    };
  }, []);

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
      void controller.save(payload).then((res) => {
        if (res.ok) setAvatarDraft(null);
      });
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
      void controller.uploadAvatar(profileId, dataUrl).then((res) => {
        if (res.ok) setAvatarDraft(null);
      });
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

  const tabs = useMemo<ReadonlyArray<TabItem<ShellTab>>>(
    () => [
      { id: "overview", label: t("view.agent_profiles.tab_overview", "Übersicht"), icon: <img src="/static/img/cadre_icons/overview.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "personalakte", label: t("view.agent_profiles.tab_personalakte", "Personalakte"), icon: <img src="/static/img/cadre_icons/personalakte.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "soul", label: t("view.agent_profiles.tab_soul", "SOUL"), icon: <img src="/static/img/cadre_icons/soul.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "skills", label: t("view.agent_profiles.tab_skills", "Fähigkeiten"), icon: <img src="/static/img/cadre_icons/skills.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "chat", label: t("view.agent_profiles.tab_chat", "Chat"), icon: <img src="/static/img/cadre_icons/chat.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "botscreen", label: t("view.agent_profiles.tab_botscreen", "BotScreen"), icon: <img src="/static/img/cadre_icons/live.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "marketplace", label: t("view.agent_profiles.tab_marketplace", "Marktplatz"), icon: <img src="/static/img/cadre_icons/marketplace.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "operations", label: t("view.agent_profiles.tab_operations", "Operations"), icon: <img src="/static/img/cadre_icons/operations.png?v=3" alt="" className="h-8 w-8 object-contain" /> },
    ],
    [t],
  );

  const editorHandleRef = useRef<ProfileEditorHandle | null>(null);
  const handleNewProfile = () => {
    controller.createDraft();
    onTabChange("overview");
  };

  const paneClass = (id: ShellTab) => (tab === id ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "hidden");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          className="relative z-20 overflow-visible"
          compactTitle
          title={t("view.agent_profiles.agentenkader", "Agentenkader")}
          onHelp={() => openContextHelp("agent_profiles")}
          helpTitle={t("view.agent_profiles.title_help", "Hilfe zum Agenten-Kader")}
          media={
            <HeaderAvatarOverlay
              profile={controller.selected}
              avatarDraft={avatarDraft}
              busy={controller.busy}
              t={t}
              onAvatarDraftChange={setAvatarDraft}
              onAvatarUpload={handleAvatar}
              onError={setAvatarError}
            />
          }
          tabs={
            <Tabs
              variant="tiles"
              items={profileLocked ? tabs.slice(0, 1) : tabs}
              value={tab}
              onChange={onTabChange}
              aria-label={t("view.agent_profiles.panel_tabs", "Detail-Panel")}
            />
          }
          actions={
            <button
              type="button"
              onClick={() => void controller.reload(false)}
              disabled={controller.refreshing}
              title={t("view.agent_profiles.reload_hint", "Profilliste neu laden")}
              aria-label="Sync"
              className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-0.5 border-0 bg-transparent px-1.5 py-1 hover:opacity-80 disabled:opacity-50"
            >
              <img
                src="/static/img/sync_icon.png"
                alt="Sync"
                className={cn("h-7 w-7 object-contain", controller.refreshing && "animate-spin")}
              />
              <span className="text-[9px] font-bold tracking-wider text-[var(--ds-danger)] uppercase">
                SYNC
              </span>
            </button>
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-hidden px-4 py-3">

      {/* Meldungen als schwebende Toast-Box unten rechts — verschiebt nie das Layout oder den Header */}
      {(controller.loadError || (controller.modelsError && !controller.loadError) || controller.gate || controller.actionError || controller.notice) && (
        <div className="fixed bottom-5 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-md flex-col gap-2 drop-shadow-xl">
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
      )}

      {/* Arbeitsbereich: 3-Spalten-Legacy-Layout (250px Katalog | Editor | Aktivitäts-Log) */}
      <div className="flex min-h-0 flex-1 flex-row gap-3 overflow-hidden">
        <div className="flex w-[250px] shrink-0 min-h-0 min-w-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-1.5">
            <h2 className="font-mono text-[10px] font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
              {t("view.agent_profiles.catalog", "Katalog")}
            </h2>
          </div>
          <div className="flex min-h-0 flex-1 flex-col">
            {controller.loading && controller.profiles.length === 0 ? (
              <div className="space-y-2">
                <Skeleton className="h-8 w-full" />
                <div className="grid grid-cols-1 gap-2">
                  {Array.from({ length: 6 }).map((_, index) => (
                    <Skeleton key={index} className="h-[54px] w-full" />
                  ))}
                </div>
              </div>
            ) : (
              <ProfileGrid
                profiles={controller.profiles}
                loading={controller.loading}
                filter={filter}
                counts={counts}
                liveActiveIds={liveActiveIds}
                selectedId={controller.selectedId}
                busy={controller.busy}
                t={t}
                onFilterChange={patchFilter}
                onResetFilters={resetFilters}
                onSelect={controller.select}
                onToggleFavorite={handleFavorite}
                onActivateProfile={(id) => void controller.setStatus(id, "active")}
              />
            )}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-1.5 border-t border-[var(--ds-border)] pt-2">
            <Button size="sm" variant="primary" onClick={handleNewProfile} disabled={controller.busy}>
              <Plus className="h-3.5 w-3.5" />
              {t("view.agent_profiles.new_profile", "Neues Profil")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => editorHandleRef.current?.save()}
              disabled={!controller.selectedId || controller.busy || profileLocked}
            >
              <Save className="h-3.5 w-3.5" />
              {t("ui.agent_profiles.save", "Speichern")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => editorHandleRef.current?.requestDelete()}
              disabled={!controller.selectedId || controller.busy || isProtectedProfile(controller.selectedId)}
              className="text-[var(--ds-danger)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t("ui.agent_profiles.delete", "Löschen")}
            </Button>
          </div>
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <section className={paneClass("overview")} aria-label={t("view.agent_profiles.tab_overview", "Übersicht")}>
            <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-hidden lg:grid-cols-[40%_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
              <div className="h-full min-h-0 min-w-0 overflow-hidden">
                <ProfileEditorPanel
                  profile={controller.selected}
                  models={controller.models}
                  busy={controller.busy}
                  t={t}
                  handleRef={editorHandleRef}
                  onSave={handleSave}
                  onToggleFavorite={handleFavorite}
                  onRequestDelete={setDeleteTarget}
                  avatarDraft={avatarDraft}
                  externalAvatarError={avatarError}
                  onModelCommit={handleModelCommit}
                  onToggleInactive={(id, nextStatus) => void controller.setStatus(id, nextStatus)}
                />
              </div>
              <div className="flex h-72 min-h-0 min-w-0 flex-col gap-2 overflow-hidden lg:h-full">
                <ProfileActivityPanel profileId={dataId} t={t} />
                <ProfileScorecardStrip profileId={dataId} t={t} />
              </div>
            </div>
          </section>

          {visited.has("personalakte") && (
            <section className={paneClass("personalakte")} aria-label={t("view.agent_profiles.tab_personalakte", "Personalakte")}>
              <ProfilePersonalakteTab profileId={dataId} t={t} />
            </section>
          )}

          {visited.has("soul") && (
            <section className={paneClass("soul")} aria-label={t("view.agent_profiles.tab_soul", "SOUL")}>
              <ProfileSoulTab profileId={dataId} soul={soul} t={t} />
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
              <ProfileChatTab profile={profileLocked ? null : controller.selected} t={t} />
            </section>
          )}

          {visited.has("botscreen") && (
            <section className={paneClass("botscreen")} aria-label={t("view.agent_profiles.tab_botscreen", "BotScreen")}>
              <ProfileBotScreenTab profileId={dataId} t={t} />
            </section>
          )}

          {visited.has("marketplace") && (
            <section className={paneClass("marketplace")} aria-label={t("view.agent_profiles.tab_marketplace", "Marktplatz")}>
              <ProfileMarketplaceTab
                profileId={controller.selectedId}
                profileSkills={controller.selected?.skills ?? []}
                busy={controller.busy}
                t={t}
                onAssignSkill={(profileId, skillName) => void controller.assignSkill(profileId, skillName)}
                onRecruited={() => void controller.reload(true)}
              />
            </section>
          )}

          {visited.has("operations") && (
            <section className={paneClass("operations")} aria-label={t("view.agent_profiles.tab_operations", "Operations")}>
              <ProfileOperationsTab profile={profileLocked ? null : controller.selected} t={t} />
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
    </PageShell>
  );
}

export default AgentProfilesView;
