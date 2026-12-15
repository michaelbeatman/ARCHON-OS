import { useCallback, useMemo, useState } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

import { Button } from "@/components/ui";
import { ChatCore, type ChatMessage as CoreMessage } from "@/views/ChatCore";
import { useI18n } from "@/lib/i18n";

import { SessionSidebar } from "./SessionSidebar";
import { sessionTitle } from "./shared";
import { useMasterChat } from "./useMasterChat";

/**
 * Master chat (Paket 4b): native Engine (`useMasterChat`) + `ChatCore`-
 * Oberfläche mit voller Live-Parität (SOUL-Pills, Quarantäne, Kontext/
 * Kompakt, Provider-/Modell-Overrides mit Preisen, Prompt-Optimize,
 * Diktat/Anhang per Attach-Flow, SurePrompts/Preis-Katalog-Dialoge).
 * Die Sitzungs-Sidebar der nativen Engine bleibt als native Ergänzung
 * zum ChatCore-Session-Dropdown bestehen.
 */
export function MasterChatView() {
  const { t } = useI18n();
  const chat = useMasterChat("direct");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activeProfile = chat.profiles.find((profile) => profile.id === chat.profileId) ?? chat.profiles[0] ?? null;
  const profileForCore = activeProfile
    ? {
        ...activeProfile,
        provider: chat.providerOverride ?? activeProfile.provider,
        model: chat.modelOverride ?? activeProfile.model,
      }
    : null;

  const coreSessions = useMemo(
    () =>
      chat.sessions.map((s) => ({
        id: s.id,
        title: sessionTitle(s, s.id) || undefined,
        updated_at: s.last_activity_at_formatted ?? undefined,
      })),
    [chat.sessions],
  );

  const coreMessages = useMemo<CoreMessage[]>(() => {
    const out: CoreMessage[] = [];
    for (const m of chat.messages) {
      out.push({
        id: m.id,
        role: m.role === "assistant" ? "agent" : m.role,
        text: m.content,
        ts: m.createdAt ? new Date(m.createdAt).toISOString() : undefined,
      });
      for (const notice of m.notices ?? []) out.push({ id: `${m.id}-notice`, role: "system", text: notice });
      if (m.marker) out.push({ id: `${m.id}-marker`, role: "system", text: m.marker });
      if (m.error) out.push({ id: `${m.id}-error`, role: "system", text: `Fehler: ${m.error}` });
    }
    if (chat.error && !chat.messages.some((m) => m.error)) {
      out.push({ id: "transport-error", role: "system", text: `Senden fehlgeschlagen: ${chat.error.message}` });
    }
    return out;
  }, [chat.messages, chat.error]);

  const onPromptStudio = useCallback(() => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSurePromptsModal" } }));
  }, []);

  const onOpenPriceCatalog = useCallback(() => {
    window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openLlmPriceCatalogModal" } }));
  }, []);

  const title = activeProfile?.person_name || activeProfile?.name || t("ui.topbar_tabs.master_chat", "Master Console");

  return (
    <div className="flex h-full w-full flex-1 min-h-0 min-w-0 overflow-hidden bg-[var(--surface-canvas)]">
      {sidebarOpen && (
        <SessionSidebar
          sessions={chat.sessions}
          loading={chat.sessionsLoading}
          activeSessionId={chat.activeSessionId}
          onSelect={chat.selectSession}
          onNewSession={chat.startNewSession}
          onRename={chat.renameSession}
          onReload={() => void chat.reloadSessions()}
          className="w-[248px] shrink-0 hidden md:flex"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-9 shrink-0 items-center gap-2 border-b border-[var(--border-subtle)] bg-[var(--surface-card)] px-3">
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex"
            onClick={() => setSidebarOpen((open) => !open)}
            title={t("ui.chat.toggle_sidebar", "Sitzungsliste ein-/ausblenden")}
            aria-label={t("ui.chat.toggle_sidebar", "Sitzungsliste ein-/ausblenden")}
          >
            {sidebarOpen ? <PanelLeftClose className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />}
          </Button>
          <span className="truncate text-xs font-semibold text-[var(--text-primary)]">{title}</span>
          <span className="truncate font-mono text-[10px] text-[var(--text-muted)]">
            {chat.activeSessionId ?? t("ui.chat.unsaved_session", "Neue Sitzung — wird beim Senden angelegt")}
          </span>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          <ChatCore
            profile={profileForCore}
            profiles={chat.profiles}
            sessions={coreSessions}
            activeSessionId={chat.activeSessionId}
            messages={coreMessages}
            context={chat.ctx}
            prices={chat.prices}
            models={chat.models}
            providers={chat.providers}
            soulMode={chat.soulMode}
            quarantined={chat.quarantined}
            mode={chat.mode}
            reasoning={chat.reasoning}
            onSend={(text) => void chat.sendMessage(text)}
            onSelectProfile={chat.setProfileId}
            onSelectSession={chat.selectSession}
            onNewSession={chat.startNewSession}
            onSelectProvider={chat.selectProvider}
            onSelectModel={(m) => chat.selectModel(m)}
            onSelectSoul={(id) => void chat.selectSoul(id)}
            onToggleMode={(m) => chat.setMode(m)}
            onSelectReasoning={chat.setReasoning}
            onAttach={(f) => void chat.attachFile(f)}
            onPromptStudio={onPromptStudio}
            onOpenPriceCatalog={onOpenPriceCatalog}
            onOptimizePrompt={(text) => chat.optimizePrompt(text)}
            onQuarantine={() => void chat.toggleQuarantine()}
            onRefreshCosts={() => void chat.refreshPrices()}
            onCompactContext={() => void chat.compactContext()}
          />
        </div>
      </div>
    </div>
  );
}

export default MasterChatView;
