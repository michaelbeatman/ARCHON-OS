import { useMemo, useState } from "react";
import { Eraser, MessageSquare, Pencil, Plus, ShieldAlert, Sparkles, X } from "lucide-react";

import { ChatPanel } from "@/components/chat";
import { Badge, Button, EmptyState, Input, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { AgentProfile } from "@/lib/api";

import {
  isRegulatedProfile,
  useProfileChat,
} from "@/views/profiles/useProfileChat";
import { displayName, roleName, type TFn } from "@/views/profiles/shared";

export interface ProfileChatTabProps {
  /** Currently selected profile from the cadre grid. `null` = nothing chosen. */
  profile: AgentProfile | null;
  t: TFn;
}

/** Prompt-Vorlagen-Chips aus dem Capture (Spec §3.5). */
const PROMPT_CHIPS = [
  { label: "Kernkompetenzen", text: "Was sind deine Kernkompetenzen und verfügbaren Werkzeuge?" },
  { label: "Projektstand", text: "Analysiere den aktuellen Projektstand und schlage nächste Schritte vor." },
] as const;

/**
 * „Direkt-Chat" tab of the right-hand detail panel (Paket 5b: SSE).
 *
 * `<ChatPanel />` rendert Thread + Composer; dieser Wrapper besitzt
 * Kopf-Steuerung (Session-Auswahl/Neu/Umbenennen, Modus Direct/Mission,
 * Provider/Modell/Reasoning), den Haftungs-Hinweis für regulierte
 * Domänen und den Sprung in die Master-Konsole.
 */
export function ProfileChatTab({ profile, t }: ProfileChatTabProps) {
  const chat = useProfileChat(profile);
  const regulated = useMemo(() => isRegulatedProfile(profile), [profile]);
  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");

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

  const jumpToMasterChat = () => {
    window.dispatchEvent(
      new CustomEvent("archon:master-chat-profile", { detail: { profileId: profile.id, agentId: profile.id } }),
    );
    window.history.pushState(null, "", "/app/operations?tab=chat");
    window.dispatchEvent(new PopStateEvent("popstate"));
  };

  const commitRename = async () => {
    if (chat.activeSessionId && renameDraft.trim()) {
      await chat.renameSession(chat.activeSessionId, renameDraft.trim());
    }
    setRenaming(false);
  };

  const header = (
    <div className="shrink-0 space-y-2 border-b border-[var(--border-subtle)] bg-[var(--surface-card)] px-2.5 py-2">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[11.5px] font-semibold text-[var(--text-primary)]">
            {displayName(profile)}
          </p>
          <p className="truncate text-[10px] text-[var(--text-muted)]">{roleName(profile)}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {profile.model && (
            <Badge tone="neutral" className="text-[9px]">
              {profile.model}
            </Badge>
          )}
          <Button
            size="xs"
            variant="ghost"
            onClick={jumpToMasterChat}
            title={t("view.agent_profiles.chat_jump_master", "In Master-Konsole öffnen")}
          >
            <MessageSquare className="h-3 w-3" />
            {t("view.agent_profiles.chat_jump_master", "In Master-Konsole öffnen")}
          </Button>
          <Button
            size="xs"
            variant="ghost"
            onClick={chat.clear}
            disabled={chat.messages.length === 0 || chat.pending}
            title={t("view.agent_profiles.chat_clear_hint", "Verlauf dieses Profils leeren")}
          >
            <Eraser className="w-3 h-3" />
            {t("view.agent_profiles.chat_clear", "Chat leeren")}
          </Button>
        </div>
      </div>

      {/* Sitzungen + Modus */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Select
          value={chat.activeSessionId ?? ""}
          onChange={(e) => {
            const v = e.target.value;
            if (v) chat.selectSession(v);
          }}
          aria-label={t("view.agent_profiles.chat_session", "Sitzung")}
          className="max-w-[220px]"
        >
          <option value="">{t("view.agent_profiles.chat_new_session", "Neue Sitzung")}</option>
          {chat.sessions.map((s) => (
            <option key={s.id} value={s.id}>
              {s.display_name || s.title || s.id}
            </option>
          ))}
        </Select>
        <Button size="xs" variant="secondary" onClick={chat.startNewSession} disabled={chat.pending}>
          <Plus className="h-3 w-3" />
          {t("view.agent_profiles.chat_new_session_btn", "Neu")}
        </Button>
        {chat.activeSessionId && !renaming && (
          <Button
            size="xs"
            variant="ghost"
            onClick={() => {
              const current = chat.sessions.find((s) => s.id === chat.activeSessionId);
              setRenameDraft(current?.display_name || current?.title || "");
              setRenaming(true);
            }}
            aria-label={t("view.agent_profiles.chat_rename", "Sitzung umbenennen")}
            title={t("view.agent_profiles.chat_rename", "Sitzung umbenennen")}
          >
            <Pencil className="h-3 w-3" />
          </Button>
        )}
        {renaming && (
          <span className="inline-flex items-center gap-1">
            <Input
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void commitRename();
                if (e.key === "Escape") setRenaming(false);
              }}
              aria-label={t("view.agent_profiles.chat_rename_label", "Neuer Sitzungstitel")}
              className="h-6 w-44 text-[11px]"
              autoFocus
            />
            <Button size="xs" variant="primary" onClick={() => void commitRename()}>
              OK
            </Button>
          </span>
        )}
        <span className="ml-auto inline-flex items-center gap-1" role="group" aria-label={t("view.agent_profiles.chat_mode", "Modus")}>
          {(["direct", "mission"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={chat.mode === m}
              disabled={chat.pending}
              onClick={() => chat.setMode(m)}
              className={cn(
                "cursor-pointer rounded-[var(--radius-sm)] border px-2 py-0.5 text-[10px] font-bold transition",
                chat.mode === m
                  ? m === "mission"
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]"
                    : "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]"
                  : "border-[var(--border-default)] bg-[var(--surface-muted)] text-[var(--text-secondary)]",
              )}
            >
              {m === "direct" ? t("view.master_chat.label_direct", "Direkt") : t("view.master_chat.label_mission", "Mission")}
            </button>
          ))}
        </span>
      </div>

      {/* Provider / Modell / Reasoning (session-lokal) */}
      <div className="flex flex-wrap items-center gap-1.5">
        <Select
          value={chat.providerOverride ?? profile.provider ?? ""}
          onChange={(e) => chat.selectProvider(e.target.value)}
          aria-label={t("view.agent_profiles.chat_provider", "Provider")}
          className="max-w-[170px]"
        >
          <option value="">{t("view.agent_profiles.chat_provider_default", "Provider (Profil)")}</option>
          {chat.providers.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
          {profile.provider && !chat.providers.includes(profile.provider) && (
            <option value={profile.provider}>{profile.provider}</option>
          )}
        </Select>
        <Select
          value={chat.modelOverride ?? profile.model ?? ""}
          onChange={(e) => chat.selectModel(e.target.value)}
          aria-label={t("view.agent_profiles.field_modell", "Modell")}
          className="max-w-[230px]"
        >
          <option value="">{t("view.agent_profiles.chat_model_default", "Modell (Profil)")}</option>
          {chat.models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
          {profile.model && !chat.models.includes(profile.model) && <option value={profile.model}>{profile.model}</option>}
        </Select>
        <Select
          value={chat.reasoning}
          onChange={(e) => chat.setReasoning(e.target.value)}
          aria-label={t("view.agent_profiles.field_reasoning", "Reasoning-Level")}
          className="max-w-[130px]"
        >
          <option value="aus">Aus</option>
          <option value="mittel">Mittel</option>
          <option value="hoch">Hoch</option>
        </Select>
      </div>

      {showNotice && (
        <div
          role="status"
          className={cn(
            "flex items-start gap-2 rounded-[var(--radius-md)] border px-2.5 py-2 select-text",
            "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]",
          )}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warning)]" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[11px] font-semibold leading-tight text-[var(--status-warning)]">
              {t("view.agent_profiles.chat_notice_title", "Hinweis zur regulierten Domäne")}
            </p>
            <p className="text-[10.5px] leading-snug text-[var(--text-secondary)]">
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
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ChatPanel
        compact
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
        allowDictation
        promptChips={[...PROMPT_CHIPS]}
        onOptimizePrompt={(text) => chat.optimizePrompt(text)}
        composerTextInject={chat.composerInject}
        allowUpload
        onUpload={chat.upload}
        uploading={chat.uploading}
        uploadAccept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts"
        profiles={chat.profileOption ? [chat.profileOption] : undefined}
        header={header}
        placeholder={t(
          "view.agent_profiles.chat_placeholder",
          "Nachricht an {name} …",
          { name: displayName(profile) },
        )}
        emptyTitle={t("view.agent_profiles.chat_start", "Direkt-Chat starten")}
        emptyDescription={t(
          "view.agent_profiles.chat_start_hint",
          "Frage zu Rolle, Modell oder Fachthema — der Verlauf bleibt pro Profil erhalten.",
        )}
      />
    </div>
  );
}

export default ProfileChatTab;
