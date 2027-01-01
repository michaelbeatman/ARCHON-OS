import { useCallback, useState } from "react";
import { ChevronDown, HelpCircle, Shield, ShieldAlert } from "lucide-react";

import { ChatCostLine, ChatPanel, ModelMenu, ModeSwitch, SoulSwitch, toggleSpeech } from "@/components/chat";
import { Avatar, Button } from "@/components/ui";
import type { AgentProfile } from "@/lib/api";
import { openDialog } from "@/lib/navigate";
import { useI18n } from "@/lib/i18n";
import type { ChatProfile } from "@/views/chatProfiles";
import { profileAvatarUrl } from "@/views/profiles/shared";

import { createTaskFromAnswer } from "./chatExtras";
import { SessionSidebar } from "./SessionSidebar";
import { sessionTitle } from "./shared";
import { useMasterChat } from "./useMasterChat";

const personName = (profile: ChatProfile) => profile.person_name || profile.name || profile.id;
const avatarOf = (profile: ChatProfile) => profileAvatarUrl(profile as unknown as AgentProfile);

/** Agent mit Bild und Name; der Name ist zugleich die Auswahl aller Agenten. */
function AgentSelect({
  profile,
  profiles,
  sub,
  onSelect,
}: {
  profile: ChatProfile | null;
  profiles: ReadonlyArray<ChatProfile>;
  sub: string;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3" title={profile?.description}>
      <Avatar src={profile ? avatarOf(profile) : null} name={profile ? personName(profile) : "Agent"} size={44} />
      <div className="min-w-0">
        <div className="relative inline-flex max-w-full items-center gap-1.5">
          <span className="truncate text-[15px] font-semibold">{profile ? personName(profile) : "Agent wählen"}</span>
          <ChevronDown className="h-4 w-4 shrink-0" />
          <select
            aria-label="Agent wählen"
            value={profile?.id ?? ""}
            onChange={(event) => onSelect(event.target.value)}
            className="absolute inset-0 w-full cursor-pointer opacity-0"
          >
            {profiles.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {personName(entry)}
                {entry.name && entry.name !== personName(entry) ? ` (${entry.name})` : ""}
              </option>
            ))}
          </select>
        </div>
        <p className="truncate text-[12.5px] text-[var(--ds-text-muted)]">{sub}</p>
      </div>
    </div>
  );
}

/** Leerer Chat: wer hier antwortet und wofür der Agent da ist. */
function EmptyChat({ profile }: { profile: ChatProfile | null }) {
  if (!profile) return null;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-2 pt-16 text-center">
      <Avatar src={avatarOf(profile)} name={personName(profile)} size={72} />
      <p className="mt-1 text-[17px] font-semibold">{personName(profile)}</p>
      {profile.name && profile.name !== personName(profile) ? (
        <p className="text-[13px] text-[var(--ds-text-muted)]">{profile.name}</p>
      ) : null}
      {profile.description ? <p className="text-[13.5px] leading-relaxed text-[var(--ds-text-secondary)]">{profile.description}</p> : null}
    </div>
  );
}

/** Master Chat: links das Gespräch mit einem Agenten, rechts die Chatliste. */
export function MasterChatView() {
  const { t } = useI18n();
  const chat = useMasterChat("direct");
  const [inject, setInject] = useState<{ text: string; nonce: number } | null>(null);

  const profile = chat.profiles.find((entry) => entry.id === chat.profileId) ?? chat.profiles[0] ?? null;
  const session = chat.sessions.find((entry) => entry.id === chat.activeSessionId) ?? null;
  const name = profile ? personName(profile) : "den Agenten";
  const category = (profile?.category ?? "").replace(/^\d+\.\s*/, "");
  const title = session ? sessionTitle(session, "") : "Neuer Chat";

  const { profiles } = chat;
  const resolvePerson = useCallback(
    (id: string) => {
      const found = profiles.find((entry) => entry.id === id);
      return found ? { name: personName(found), avatarUrl: avatarOf(found) } : null;
    },
    [profiles],
  );

  return (
    <div className="flex h-full min-h-0 w-full min-w-0 flex-1 gap-4 overflow-hidden text-[var(--ds-text-primary)]">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 pb-2.5">
          <AgentSelect
            profile={profile}
            profiles={profiles}
            sub={[category, title].filter(Boolean).join(" · ")}
            onSelect={chat.setProfileId}
          />
          <SoulSwitch value={chat.soulMode} onChange={(id) => void chat.selectSoul(id)} />
          <ModeSwitch value={chat.mode} onChange={chat.setMode} />
          <Button
            variant={chat.quarantined ? "danger" : "secondary"}
            aria-pressed={chat.quarantined}
            onClick={() => void chat.toggleQuarantine()}
            title={chat.quarantined ? "Der Agent ist gesperrt. Klicken holt ihn zurück." : "Sperrt den Agenten, bis du ihn zurückholst"}
          >
            {chat.quarantined ? <ShieldAlert className="h-4 w-4" /> : <Shield className="h-4 w-4" />}
            {chat.quarantined ? "In Quarantäne" : "Quarantäne"}
          </Button>
          <Button variant="ghost" size="icon" onClick={() => openDialog("openContextHelp")} title="Hilfe" aria-label="Hilfe">
            <HelpCircle className="h-4 w-4 shrink-0" />
          </Button>
        </header>

        <div className="flex shrink-0 gap-2 pb-2 md:hidden">
          <select
            aria-label="Chat wählen"
            value={chat.activeSessionId ?? ""}
            onChange={(event) => (event.target.value ? chat.selectSession(event.target.value) : chat.startNewSession())}
            className="os-input h-9 min-w-0 flex-1 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 text-[13px]"
          >
            <option value="">Neuer Chat</option>
            {chat.sessions.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {sessionTitle(entry, entry.id)}
              </option>
            ))}
          </select>
        </div>

        <ChatPanel
          messages={chat.messages}
          streaming={chat.streaming}
          onAbort={chat.abort}
          onSend={({ text, attachments }) => void chat.sendMessage(text, attachments)}
          error={chat.error}
          onDismissError={chat.dismissError}
          onRetry={chat.retryLast}
          allowUpload
          onUpload={chat.uploadFile}
          uploading={chat.uploading}
          uploadAccept="*/*"
          profiles={profile ? [{ id: profile.id, name: profile.name, personName: personName(profile), avatarUrl: avatarOf(profile) }] : []}
          profileId={profile?.id}
          resolvePerson={resolvePerson}
          onSpeakMessage={(message) => toggleSpeech(message.content)}
          onEditMessage={(message) => setInject({ text: message.content, nonce: Date.now() })}
          onResendMessage={(message) => void chat.sendMessage(message.content)}
          onCreateTask={(message) => createTaskFromAnswer(message, profile?.id ?? "")}
          composerTextInject={inject}
          allowDictation
          onOptimizePrompt={chat.optimizePrompt}
          onPromptStudio={() => openDialog("openSurePromptsModal")}
          placeholder={t("view.agent_profiles.chat_placeholder", "Nachricht an {name}", { name })}
          emptyState={<EmptyChat profile={profile} />}
          modelControl={
            <ModelMenu
              provider={chat.providerOverride ?? profile?.provider ?? "omniroute"}
              model={chat.modelId}
              reasoning={chat.reasoning}
              onSelectProvider={chat.selectProvider}
              onSelectModel={chat.selectModel}
              onSelectReasoning={chat.setReasoning}
            />
          }
          footer={
            <ChatCostLine
              cost={session?.estimated_cost_usd ?? null}
              prices={chat.prices}
              onRefresh={() => void chat.refreshPrices()}
              context={chat.ctx}
              onCompact={() => void chat.compactContext()}
            />
          }
        />
      </div>

      <SessionSidebar
        sessions={chat.sessions}
        loading={chat.sessionsLoading}
        activeSessionId={chat.activeSessionId}
        resolvePerson={resolvePerson}
        onSelect={chat.selectSession}
        onNewSession={chat.startNewSession}
        onRename={chat.renameSession}
        onArchive={chat.archiveSession}
        onDelete={chat.removeSession}
        className="hidden w-[264px] shrink-0 md:flex"
      />
    </div>
  );
}

export default MasterChatView;
