import { useCallback, useEffect, useMemo, useState } from "react";
import { Eraser, Pencil, Plus, ShieldAlert, Sparkles, X } from "lucide-react";

import {
  ChatCostLine,
  ChatPanel,
  ModelMenu,
  SoulSwitch,
} from "@/components/chat";
import { Button, EmptyState, Input, Select, TextLink } from "@/components/ui";
import type { AgentProfile } from "@/lib/api";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";
import { requestMasterChatAgent } from "@/views/chat/agentChats";
import { createTaskFromAnswer } from "@/views/chat/chatExtras";
import { findPerson } from "@/views/chatPeople";
import { getChatProfiles, type ChatProfile } from "@/views/chatProfiles";

import { isRegulatedProfile, useProfileChat } from "@/views/profiles/useProfileChat";
import { personLabel, type TFn } from "@/views/profiles/shared";

export interface ProfileChatTabProps {
  /** Ausgewähltes Profil aus dem Kader. `null` = nichts gewählt. */
  profile: AgentProfile | null;
  t: TFn;
}

const PROMPT_CHIPS = [
  { label: "Kernkompetenzen", text: "Was sind deine Kernkompetenzen und verfügbaren Werkzeuge?" },
  { label: "Projektstand", text: "Analysiere den aktuellen Projektstand und schlage nächste Schritte vor." },
] as const;

/** Reiter „Chat“ im Agenten-Kader: gleiche Ausstattung wie der Master Chat, fest auf diesen Agenten. */
export function ProfileChatTab({ profile, t }: ProfileChatTabProps) {
  const chat = useProfileChat(profile);
  const regulated = useMemo(() => isRegulatedProfile(profile), [profile]);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [people, setPeople] = useState<ChatProfile[]>([]);
  // In älteren Chats haben mehrere Agenten geantwortet.
  const resolvePerson = useCallback((id: string) => findPerson(people, id), [people]);
  useEffect(() => {
    let alive = true;
    void getChatProfiles().then((list) => alive && setPeople(list));
    return () => {
      alive = false;
    };
  }, []);

  if (!profile) {
    return (
      <div className="flex h-full min-h-0 items-center justify-center p-4">
        <EmptyState
          icon={<Sparkles className="w-5 h-5" />}
          title={t("view.agent_profiles.chat_empty", "Kein Profil ausgewählt")}
          description={t(
            "view.agent_profiles.chat_empty_hint",
            "Wähle links eine Karte, um direkt mit diesem Spezialisten zu chatten.",
          )}
        />
      </div>
    );
  }

  const showNotice = regulated && !chat.noticeDismissed;
  const session = chat.sessions.find((s) => s.id === chat.activeSessionId);

  const jumpToMasterChat = () => {
    requestMasterChatAgent(profile.id);
    window.history.pushState(null, "", "/app/operations?tab=chat");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const commitRename = async () => {
    if (chat.activeSessionId && renameDraft.trim()) {
      await chat.renameSession(chat.activeSessionId, renameDraft.trim());
    }
    setRenaming(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 pb-2.5">
        {renaming ? (
          <span className="flex items-center gap-1.5">
            <Input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void commitRename();
                if (e.key === "Escape") setRenaming(false);
              }}
              aria-label={t("view.agent_profiles.chat_rename_label", "Neuer Sitzungstitel")}
              className="w-56"
              autoFocus
            />
            <Button variant="primary" onClick={() => void commitRename()}>
              OK
            </Button>
          </span>
        ) : (
          <span className="w-60 max-w-full">
            <Select className="w-full"
              value={chat.activeSessionId ?? ""}
              onChange={(e) => (e.target.value ? chat.selectSession(e.target.value) : chat.startNewSession())}
              aria-label={t("view.agent_profiles.chat_session", "Sitzung")}
            >
              <option value="">{t("view.agent_profiles.chat_new_session", "Neue Sitzung")}</option>
              {chat.sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.display_name || s.title || s.id}
                </option>
              ))}
            </Select>
          </span>
        )}
        {chat.activeSessionId && !renaming ? (
          <Button
            size="icon"
            variant="ghost"
            onClick={() => {
              setRenameDraft(session?.display_name || session?.title || "");
              setRenaming(true);
            }}
            aria-label={t("view.agent_profiles.chat_rename", "Sitzung umbenennen")}
            title={t("view.agent_profiles.chat_rename", "Sitzung umbenennen")}
          >
            <Pencil className="h-4 w-4" />
          </Button>
        ) : null}
        <Button onClick={chat.startNewSession} disabled={chat.pending}>
          <Plus className="h-4 w-4" />
          {t("view.agent_profiles.chat_new_session_btn", "Neu")}
        </Button>
        <Button
          variant="ghost"
          onClick={chat.clear}
          disabled={chat.messages.length === 0 || chat.pending}
          title={t("view.agent_profiles.chat_clear_hint", "Verlauf dieses Profils leeren")}
        >
          <Eraser className="h-4 w-4" />
          Leeren
        </Button>
        <span className="ml-auto flex items-center gap-4">
          <SoulSwitch value={chat.soulMode} onChange={(id) => void chat.selectSoul(id)} />
          <TextLink onClick={jumpToMasterChat}>Im Master Chat öffnen</TextLink>
        </span>
      </div>

      {showNotice && (
        <div
          role="status"
          className={cn(
            "mt-2 flex shrink-0 items-start gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 select-text",
            "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]",
          )}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-semibold leading-tight text-[var(--status-warning)]">
              {t("view.agent_profiles.chat_notice_title", "Hinweis zur regulierten Domäne")}
            </p>
            <p className="text-xs leading-snug text-[var(--text-secondary)]">
              {t(
                "view.agent_profiles.chat_notice_body",
                "Dieses Profil berät in einem regulierten Fachbereich (Recht, Steuern, Finanzen, Bau oder Medizin/Chemie). Antworten sind Assistenz, keine Rechts-, Steuer-, Finanz- oder medizinische Beratung — verbindliche Entscheidungen bitte durch eine zugelassene Fachperson prüfen lassen.",
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={chat.dismissNotice}
            aria-label={t("view.agent_profiles.chat_notice_dismiss", "Hinweis ausblenden")}
            title={t("view.agent_profiles.chat_notice_dismiss", "Hinweis ausblenden")}
            className="shrink-0 rounded-[var(--radius-xs)] p-0.5 text-[var(--text-muted)] transition-colors cursor-pointer hover:text-[var(--text-primary)]"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
      <ChatPanel
        lockedProfileId={profile.id}
        messages={chat.messages}
        onSend={chat.send}
        onAbort={chat.abort}
        streaming={chat.pending}
        error={chat.error}
        onDismissError={chat.dismissError}
        onRetry={chat.retryLast}
        onSpeakMessage={chat.speakMessage}
        onEditMessage={chat.beginEdit}
        onResendMessage={chat.resendMessage}
        onCreateTask={(message) => createTaskFromAnswer(message, profile.id)}
        resolvePerson={resolvePerson}
        allowDictation
        promptChips={[...PROMPT_CHIPS]}
        onOptimizePrompt={(text) => chat.optimizePrompt(text)}
        onPromptStudio={() => openDialog("openSurePromptsModal")}
        composerTextInject={chat.composerInject}
        allowUpload
        onUpload={chat.upload}
        uploading={chat.uploading}
        uploadAccept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts"
        profiles={chat.profileOption ? [chat.profileOption] : undefined}
        placeholder={t("view.agent_profiles.chat_placeholder", "Nachricht an {name}", { name: personLabel(profile) })}
        emptyTitle={t("view.agent_profiles.chat_start", "Direkt-Chat starten")}
        emptyDescription={t(
          "view.agent_profiles.chat_start_hint",
          "Frage zu Rolle, Modell oder Fachthema. Der Verlauf bleibt pro Agent erhalten.",
        )}
        modelControl={
          <ModelMenu
            provider={chat.providerId}
            model={chat.modelId}
            reasoning={chat.reasoning}
            onSelectProvider={chat.selectProvider}
            onSelectModel={chat.selectModel}
            onSelectReasoning={chat.setReasoning}
            mode={chat.mode}
            onSelectMode={chat.setMode}
          />
        }
        footer={
          <ChatCostLine
            cost={chat.sessionCost}
            prices={chat.prices}
            onRefresh={() => void chat.refreshCosts()}
            context={chat.context}
            onCompact={() => void chat.compactContext()}
          />
        }
      />
    </div>
  );
}

export default ProfileChatTab;
