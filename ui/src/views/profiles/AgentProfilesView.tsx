import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Monitor, Plus, Save, Trash2, Users } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, PageHeader, PageShell, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { openContextHelp } from "@/shell/ContextHelpDialog";
import { describeError } from "@/views/profiles/errors";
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
import { ProfileSkillsTab } from "@/views/profiles/ProfileSkillsTab";
import { ProfileSoulTab, SoulModePills } from "@/views/profiles/ProfileSoulTab";
import { useAgentProfiles, type SaveProfilePayload } from "@/views/profiles/useAgentProfiles";
import { useSoul } from "@/views/profiles/useSoul";
import {
  EMPTY_FILTER,
  isProtectedProfile,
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
  const [avatarDraft, setAvatarDraft] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [tab, setTab] = useState<ShellTab>("overview");
  const [visited, setVisited] = useState<Set<ShellTab>>(new Set(["overview"]));
  const [liveActiveIds, setLiveActiveIds] = useState<Set<string>>(() => new Set(["default"]));

  useEffect(() => {
    setAvatarDraft(null);
    setAvatarError(null);
  }, [controller.selectedId]);

  const soul = useSoul(controller.selectedId);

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

  const tabs = useMemo<ReadonlyArray<TabItem<ShellTab>>>(
    () => [
      { id: "overview", label: t("view.agent_profiles.tab_overview", "Übersicht"), icon: <img src="/static/img/cadre_icons/overview.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "personalakte", label: t("view.agent_profiles.tab_personalakte", "Personalakte"), icon: <img src="/static/img/cadre_icons/personalakte.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "soul", label: t("view.agent_profiles.tab_soul", "SOUL"), icon: <img src="/static/img/cadre_icons/soul.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "skills", label: t("view.agent_profiles.tab_skills", "Fähigkeiten"), icon: <img src="/static/img/cadre_icons/skills.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "chat", label: t("view.agent_profiles.tab_chat", "Chat"), icon: <img src="/static/img/cadre_icons/chat.png" alt="" className="h-8 w-8 object-contain" /> },
      { id: "botscreen", label: t("view.agent_profiles.tab_botscreen", "BotScreen"), icon: <Monitor className="w-3.5 h-3.5" /> },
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

  const paneClass = (id: ShellTab) => (tab === id ? "flex min-h-0 flex-1 flex-col" : "hidden");

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          className="relative z-20 overflow-visible"
          title={
            <span className="flex items-center gap-2">
              <Users className="h-6 w-6 shrink-0 text-[var(--ds-accent)]" aria-hidden />
              {t("view.agent_profiles.agentenkader", "Agentenkader")}
            </span>
          }
          subtitle={t(
            "view.agent_profiles.subtitle",
            "Spezialisten-Profile, Modelle und System-Prompts verwalten — Änderungen an Rechten laufen über das Owner-Gate.",
          )}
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
              items={tabs}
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
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3">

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

      {/* Arbeitsbereich: 3-Spalten-Legacy-Layout (270px Katalog | Editor | Aktivitäts-Log) */}
      <div className="flex min-h-0 flex-1 flex-row gap-3">
        <div className="flex w-[270px] shrink-0 min-h-0 min-w-0 flex-col gap-2">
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
              disabled={!controller.selectedId || controller.busy}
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
          <GatewayStatusCard profileId={controller.selectedId} t={t} />
        </div>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <section className={paneClass("overview")} aria-label={t("view.agent_profiles.tab_overview", "Übersicht")}>
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <div className="min-h-0 min-w-0 flex-1">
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
                  soulControls={<SoulModePills soul={soul} t={t} />}
                  onModelCommit={handleModelCommit}
                />
              </div>
              <div className="h-56 shrink-0 lg:h-auto lg:w-[310px] xl:w-[350px] flex flex-col min-h-0">
                <ProfileActivityPanel profileId={controller.selectedId} t={t} />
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
              <ProfileBotScreenTab profileId={controller.selectedId} t={t} />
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
              <ProfileOperationsTab profile={controller.selected} t={t} />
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
