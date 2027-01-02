import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Fingerprint, IdCard, LayoutDashboard, MessageSquare, Monitor, Plus, RefreshCw, ScrollText, Store, Workflow, Wrench } from "lucide-react";
import { menuTitle } from "@/nav/navigation";
import { apiFetch } from "@/lib/api";
import { Button, Chip, PageHeader, PageShell, Tabs, type TabItem } from "@/components/ui";
import { openDialog } from "@/lib/navigate";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { ErrorBanner, GateBanner } from "@/views/profiles/Feedback";
import { AgentLogDialog } from "@/views/profiles/AgentLogDialog";
import { HeaderAvatarOverlay } from "@/views/profiles/HeaderAvatarOverlay";
import { ProfileActionBar } from "@/views/profiles/ProfileActionBar";
import { ProfileChatTab } from "@/views/profiles/ProfileChatTab";
import { ProfileDeleteDialog } from "@/views/profiles/ProfileDeleteDialog";
import { ProfileBotScreenTab } from "@/views/profiles/ProfileBotScreenTab";
import { ProfileEditorPanel, type EditorState, type ProfileEditorHandle } from "@/views/profiles/ProfileEditorPanel";
import { ProfileGrid } from "@/views/profiles/ProfileGrid";
import { ProfileMarketplaceTab } from "@/views/profiles/ProfileMarketplaceTab";
import { ProfileOperationsTab } from "@/views/profiles/ProfileOperationsTab";
import { ProfilePersonalakteTab } from "@/views/profiles/ProfilePersonalakteTab";
import { ProfileSkillsTab } from "@/views/profiles/ProfileSkillsTab";
import { ProfileSoulTab } from "@/views/profiles/ProfileSoulTab";
import { useAgentProfiles, type SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import { useAgentLog } from "@/views/profiles/useAgentLog";
import { usePersonalakte } from "@/views/profiles/usePersonalakte";
import { useSoul } from "@/views/profiles/useSoul";
import {
  EMPTY_FILTER,
  isLockedProfile,
  normalizeStatus,
  personLabel,
  roleName,
  type ProfileFilterState,
} from "@/views/profiles/shared";

/**
 * Agenten-Kader: links die Agenten, rechts der gewählte mit acht Reitern.
 *
 * Alle Reiter bleiben nach dem ersten Besuch gemountet (versteckt statt Unmount),
 * damit Entwürfe den Wechsel überleben. Die Fußleiste speichert alles zusammen:
 * Übersicht, SOUL und Personalakte.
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
  const akte = usePersonalakte(dataId);
  const log = useAgentLog(dataId, 24);
  const [logOpen, setLogOpen] = useState(false);

  // Sprung von außen, zum Beispiel vom Dashboard: ?agent=<id>
  const { profiles, select } = controller;
  useEffect(() => {
    const follow = () => {
      const wanted = new URLSearchParams(window.location.search).get("agent");
      const hit = wanted ? profiles.find((p) => p.id === wanted) : undefined;
      if (!hit) return;
      select(hit.id);
      setFilter({ ...EMPTY_FILTER, status: isLockedProfile(hit) ? "inactive" : "active" });
      window.history.replaceState(null, "", window.location.pathname);
    };
    follow();
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, [profiles, select]);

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

  const resetFilters = useCallback(() => setFilter((current) => ({ ...EMPTY_FILTER, status: current.status })), []);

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
    async (payload: SaveProfilePayload) => {
      const before = controller.profiles.find((p) => p.id === payload.id);
      const newModel =
        before &&
        (before.model !== payload.model || before.provider !== payload.provider || (before.reasoning_level ?? "high") !== payload.reasoning_level);
      // Das Modell hat einen eigenen Weg bis in die Hermes-Konfiguration.
      if (newModel) {
        const set = await controller.setModel(payload.id, payload.provider, payload.model, payload.reasoning_level);
        if (!set.ok) return false;
      }
      const res = await controller.save(payload);
      if (res.ok) setAvatarDraft(null);
      return res.ok;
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
      { id: "overview", label: t("view.agent_profiles.tab_overview", "Übersicht"), icon: <LayoutDashboard className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "personalakte", label: t("view.agent_profiles.tab_personalakte", "Personalakte"), icon: <IdCard className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "soul", label: t("view.agent_profiles.tab_soul", "SOUL"), icon: <Fingerprint className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "skills", label: t("view.agent_profiles.tab_skills", "Fähigkeiten"), icon: <Wrench className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "chat", label: t("view.agent_profiles.tab_chat", "Chat"), icon: <MessageSquare className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "botscreen", label: t("view.agent_profiles.tab_botscreen", "BotScreen"), icon: <Monitor className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "marketplace", label: t("view.agent_profiles.tab_marketplace", "Marktplatz"), icon: <Store className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
      { id: "operations", label: t("view.agent_profiles.tab_operations", "Operations"), icon: <Workflow className="h-6 w-6" strokeWidth={1.75} aria-hidden /> },
    ],
    [t],
  );

  const editorHandleRef = useRef<ProfileEditorHandle | null>(null);
  const [editorState, setEditorState] = useState<EditorState>({ dirty: false, invalid: true });
  const handleNewProfile = () => {
    controller.createDraft();
    onTabChange("overview");
  };

  const [savingAll, setSavingAll] = useState(false);
  const [savedAt, setSavedAt] = useState(0);
  useEffect(() => {
    if (!savedAt) return;
    const timer = window.setTimeout(() => setSavedAt(0), 3000);
    return () => window.clearTimeout(timer);
  }, [savedAt]);
  const busy = controller.busy || savingAll;
  const dirty = editorState.dirty || soul.dirty || akte.dirty;

  /** Speichert alle geänderten Teile. Beim ersten Fehler geht der betroffene Reiter auf. */
  const saveAll = async () => {
    setSavingAll(true);
    try {
      const parts: Array<[ShellTab, boolean, () => Promise<boolean>]> = [
        ["overview", editorState.dirty, async () => (await editorHandleRef.current?.save()) ?? false],
        ["soul", soul.dirty, soul.save],
        ["personalakte", akte.dirty, akte.save],
      ];
      for (const [part, changed, save] of parts) {
        if (changed && !(await save())) {
          onTabChange(part);
          return;
        }
      }
      setSavedAt(Date.now());
    } finally {
      setSavingAll(false);
    }
  };
  const resetAll = () => {
    editorHandleRef.current?.reset();
    setAvatarDraft(null);
    soul.reset();
    akte.reset();
  };

  const selected = controller.selected;
  const live = Boolean(selected && liveActiveIds.has(selected.id));
  const state = profileLocked ? "Pausiert" : live ? "Arbeitet" : selected && normalizeStatus(selected.status) === "standby" ? "Bereit im Hintergrund" : "Bereit";
  const errorCount = log.data?.errors ?? 0;
  const status = savedAt ? "Gespeichert" : controller.notice;
  const paneClass = (id: ShellTab) => (tab !== id ? "hidden" : "flex min-h-0 flex-1 flex-col overflow-hidden");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          className="kader-kopf relative z-20 overflow-visible border-b-0"
          compactTitle boldTitle
          title={menuTitle("/agenten-kader")}
          subtitle={
            <span id="agent-status-message" role="status" className={status ? "text-[var(--ds-success)]" : undefined} title={status ?? undefined}>
              {status ?? `${counts.total} Agenten · ${counts.active + counts.standby} bereit`}
            </span>
          }
          onHelp={() => openContextHelp("agent_profiles")}
          helpTitle={t("view.agent_profiles.title_help", "Hilfe zum Agenten-Kader")}
          media={
            <HeaderAvatarOverlay
              profile={controller.selected}
              avatarDraft={avatarDraft}
              busy={busy}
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
              className="flex shrink-0 cursor-pointer flex-col items-center justify-center gap-1 px-1.5 py-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)] disabled:opacity-50"
            >
              <RefreshCw className={cn("h-5 w-5", controller.refreshing && "animate-spin")} strokeWidth={1.75} aria-hidden />
              <span className="text-xs">Sync</span>
            </button>
          }
        />
      }
    >
      <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--ds-bg-surface)] px-5 pt-1">

      {/* Fehler und Rückfragen liegen darüber und verschieben nie das Layout. */}
      {(controller.loadError || (controller.modelsError && !controller.loadError) || controller.gate || controller.actionError) && (
        <div className="absolute top-1 right-5 z-50 flex max-h-full w-[min(440px,90%)] flex-col gap-2 overflow-y-auto rounded-[12px] bg-[var(--ds-bg-surface)] drop-shadow-xl">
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
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-5 overflow-hidden max-md:flex-col max-md:overflow-y-auto">
        <div className="flex min-h-0 w-[236px] shrink-0 flex-col pb-2 max-md:max-h-[320px] max-md:w-full">
          <ProfileGrid
            profiles={controller.profiles}
            loading={controller.loading}
            filter={filter}
            counts={counts}
            liveActiveIds={liveActiveIds}
            selectedId={controller.selectedId}
            busy={busy}
            t={t}
            onFilterChange={patchFilter}
            onResetFilters={resetFilters}
            onSelect={controller.select}
            onToggleFavorite={handleFavorite}
            onActivateProfile={(id) => void controller.setStatus(id, "active")}
          />
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {/* Zweite Zeile: der versetzte Avatar ragt links hinein. */}
          {selected ? (
            <div className="flex h-[50px] shrink-0 items-start gap-2 pl-[130px]">
              <p className="min-w-0 flex-1 truncate pt-1.5 text-[13.5px] text-[var(--ds-text-muted)]" title={selected.description ?? undefined}>
                {roleName(selected)}
                {selected.description ? ` · ${selected.description}` : ""}
              </p>
              <Chip tone={live ? "ok" : "neutral"} className="mt-1 self-start! py-1">{state}</Chip>
              {!profileLocked ? (
                <>
                  <Button onClick={() => setLogOpen(true)} title="Was dieser Agent getan hat, Fehler zuerst">
                    <ScrollText className="h-4 w-4" />
                    Protokoll
                    {errorCount ? (
                      <span className="rounded-full bg-[var(--ds-danger-solid,var(--ds-danger))] px-2 text-xs leading-5 font-semibold text-[var(--ds-on-danger,var(--ds-on-accent))]">{errorCount} Fehler</span>
                    ) : null}
                  </Button>
                  <Button onClick={() => openDialog("openNewTaskModal", { args: [], assignee: selected.id })}>
                    <Plus className="h-4 w-4" />
                    Aufgabe geben
                  </Button>
                </>
              ) : null}
            </div>
          ) : null}
          <section className={paneClass("overview")} aria-label={t("view.agent_profiles.tab_overview", "Übersicht")}>
            <ProfileEditorPanel
              profile={controller.selected}
              busy={busy}
              t={t}
              handleRef={editorHandleRef}
              onSave={handleSave}
              onStateChange={setEditorState}
              avatarDraft={avatarDraft}
              externalAvatarError={avatarError}
              onActivate={(id) => void controller.setStatus(id, "active")}
            />
          </section>

          {visited.has("personalakte") && (
            <section className={paneClass("personalakte")} aria-label={t("view.agent_profiles.tab_personalakte", "Personalakte")}>
              <ProfilePersonalakteTab profileId={dataId} akte={akte} t={t} />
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
                busy={busy}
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
                agentName={selected ? personLabel(selected) : "Diesem Agenten"}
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
              <ProfileOperationsTab profile={profileLocked ? null : controller.selected} scorecard={akte.scorecard} />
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
      {logOpen && selected && dataId ? <AgentLogDialog profileId={dataId} name={personLabel(selected)} onClose={() => setLogOpen(false)} /> : null}

      <ProfileActionBar
        profile={controller.selected}
        editor={{ dirty, invalid: editorState.dirty && editorState.invalid }}
        busy={busy}
        t={t}
        onNew={handleNewProfile}
        onSave={() => void saveAll()}
        onReset={resetAll}
        onToggleStatus={(id, next) => void controller.setStatus(id, next)}
        onDelete={setDeleteTarget}
      />
      </div>
    </PageShell>
  );
}

export default AgentProfilesView;
