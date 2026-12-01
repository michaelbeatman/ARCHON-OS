import { useCallback, useState } from "react";
import { MessageSquare, PanelLeftClose, PanelLeftOpen, ShieldCheck, Zap } from "lucide-react";

import { Badge, Button } from "@/components/ui";
import { ChatPanel } from "@/components/chat";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

import { SessionSidebar } from "./SessionSidebar";
import { useMasterChat } from "./useMasterChat";
import type { ChatMode } from "./shared";

/**
 * Master chat: session sidebar on the left, reusable `<ChatPanel />` on the
 * right.
 *
 * Everything protocol-specific lives in `useMasterChat` + `streamParser`; this
 * file is layout, header metadata and the direct/mission switch.
 */
export function MasterChatView() {
  const { t } = useI18n();
  const chat = useMasterChat("direct");
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const activeProfile = chat.profiles.find((profile) => profile.id === chat.profileId) ?? null;

  const onModeChange = useCallback(
    (next: ChatMode) => {
      chat.setMode(next);
    },
    [chat],
  );

  const title = activeProfile?.personName || activeProfile?.name || t("ui.topbar_tabs.master_chat", "Master Console");

  return (
    <div className="flex flex-1 min-h-0 min-w-0 overflow-hidden bg-[var(--surface-canvas)]">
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

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Header: identity, mode switch, sidebar toggle */}
        <header className="border-b border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-2 flex items-center gap-2.5 shrink-0">
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex"
            onClick={() => setSidebarOpen((open) => !open)}
            title={t("ui.chat.toggle_sidebar", "Sitzungsliste ein-/ausblenden")}
            aria-label={t("ui.chat.toggle_sidebar", "Sitzungsliste ein-/ausblenden")}
          >
            {sidebarOpen ? (
              <PanelLeftClose className="w-3.5 h-3.5" />
            ) : (
              <PanelLeftOpen className="w-3.5 h-3.5" />
            )}
          </Button>

          <div className="min-w-0 flex flex-col">
            <span className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)]">
              {title}
            </span>
            <span className="truncate font-mono text-[10px] text-[var(--text-muted)]">
              {chat.activeSessionId ?? t("ui.chat.unsaved_session", "Neue Sitzung — wird beim Senden angelegt")}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-1.5">
            {activeProfile?.category && <Badge tone="neutral">{activeProfile.category}</Badge>}
            {chat.activeSessionId && <Badge tone="accent">{t("view.master_chat.status_online", "Online")}</Badge>}

            {/* Direkt vs. Mission — "Mission" creates a task in the approval gate. */}
            <div className="flex items-center rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-muted)] p-0.5 gap-0.5">
              <button
                type="button"
                onClick={() => onModeChange("direct")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 font-mono text-[10.5px] font-bold transition-colors cursor-pointer",
                  chat.mode === "direct"
                    ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                )}
                title={t("view.master_chat.title_mode_switch", "Zwischen Direkt-Dialog und Mission umschalten")}
              >
                <MessageSquare className="w-3 h-3" />
                {t("view.master_chat.label_direct", "Direkt")}
              </button>
              <button
                type="button"
                onClick={() => onModeChange("mission")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-1 font-mono text-[10.5px] font-bold transition-colors cursor-pointer",
                  chat.mode === "mission"
                    ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] shadow-[var(--shadow-xs)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]",
                )}
                title={t("ui.chat.mission_hint", "Auftrag wird als Task angelegt und im Approval Gate gesperrt")}
              >
                <ShieldCheck className="w-3 h-3" />
                {t("view.master_chat.label_mission", "Mission")}
              </button>
            </div>
          </div>
        </header>

        <ChatPanel
          messages={chat.messages}
          onSend={({ text, attachments }) => void chat.sendMessage(text, attachments)}
          onAbort={chat.abort}
          streaming={chat.streaming}
          error={chat.error ?? chat.sessionError}
          onDismissError={chat.dismissError}
          onRetry={chat.retryLast}
          allowUpload
          onUpload={chat.uploadFile}
          uploading={chat.uploading}
          allowModelPicker
          profiles={chat.profiles}
          models={chat.models}
          profileId={chat.profileId}
          modelId={chat.modelId}
          onProfileChange={chat.setProfileId}
          onModelChange={chat.setModelId}
          placeholder={
            chat.mode === "mission"
              ? t(
                  "ui.chat_engine.placeholder_mission",
                  "Missions-Auftrag formulieren (wird als Task in Operations angelegt und im Approval Gate gesperrt)",
                )
              : t(
                  "view.master_chat.ph_input",
                  "Nachricht an den Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)",
                )
          }
          emptyTitle={t("ui.chat_engine.ready_title", "Bereit für Instruktionen")}
          emptyDescription={t(
            "ui.chat_engine.ready_hint",
            "Bereit für Instruktionen im Direkt-Dialog oder strukturierte Aufträge im Missions-Modus.",
          )}
        />

        <footer className="border-t border-[var(--border-subtle)] bg-[var(--surface-card)] px-3 py-1.5 flex items-center gap-2 font-mono text-[9.5px] text-[var(--text-muted)] shrink-0">
          <Zap className="w-2.5 h-2.5" />
          <span className="truncate">
            POST /api/chat/stream · SSE (data: JSON) · credentials: include
          </span>
          {chat.models.length > 0 && (
            <span className="ml-auto shrink-0">
              {chat.models.length} {t("ui.chat.models_available", "Modelle")}
            </span>
          )}
        </footer>
      </div>
    </div>
  );
}

export default MasterChatView;
