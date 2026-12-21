import { useCallback, useMemo, useState } from "react";
import {
  Bird,
  Check,
  Copy,
  Pencil,
  RotateCw,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
  User,
  Volume2,
} from "lucide-react";

import { Badge, Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { MarkdownView } from "@/components/ui";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { copyToClipboard } from "@/views/research/format";

import type { ChatError } from "./errors";
import { errorHint, errorTitle, errorTone } from "./errors";
import { clipLength, formatBytes, formatClock, formatTokens, initialsOf } from "./format";
import type { ChatMessage } from "./types";

/**
 * One conversation bubble for user, assistant and system turns.
 *
 * Markdown is rendered through `MarkdownView` (React elements, no HTML string),
 * so `dangerouslySetInnerHTML` never appears here. Copy uses the shared
 * clipboard helper with an `execCommand` fallback for non-secure contexts.
 */

const BUBBLE_TONES: Record<"user" | "assistant" | "system", string> = {
  user: "bg-[var(--accent-soft)] border-[var(--accent-primary)]/30 text-[var(--text-primary)]",
  assistant:
    "bg-[var(--surface-card)] border-[var(--border-subtle)] text-[var(--text-primary)]",
  system: "bg-[var(--surface-muted)] border-[var(--border-default)] text-[var(--text-secondary)]",
};

const ROLE_LABEL: Record<"user" | "assistant" | "system", string> = {
  user: "ui.chat_engine.you_label",
  assistant: "ui.chat_engine.special_agent",
  system: "ui.chat_engine.system_event",
};

const ROLE_FALLBACK: Record<"user" | "assistant" | "system", string> = {
  user: "Du",
  assistant: "Hermes Spezial-Agent",
  system: "System-Ereignis",
};

function RoleIcon({ role }: { role: "user" | "assistant" | "system" }) {
  if (role === "user") return <User className="w-3.5 h-3.5" />;
  if (role === "system") return <ShieldAlert className="w-3.5 h-3.5" />;
  return <Bird className="w-3.5 h-3.5" />;
}

export interface ChatMessageBubbleProps {
  message: ChatMessage;
  /** Display name for the assistant side (profile person/name). */
  counterpartName?: string;
  /** Avatar URL for the assistant side; falls back to initials. */
  counterpartAvatar?: string | null;
  compact?: boolean;
  /** Called when the user asks to regenerate a failed turn. */
  onRetry?: () => void;
  /** Vorlesen (TTS) für Assistant-Nachrichten (Paket 5b). */
  onSpeak?: (message: ChatMessage) => void;
  /** User-Nachricht in den Composer laden (Edit). */
  onEdit?: (message: ChatMessage) => void;
  /** User-Nachricht erneut senden (Resend). */
  onResend?: (message: ChatMessage) => void;
  className?: string;
}

export function ChatMessageBubble({
  message,
  counterpartName,
  counterpartAvatar,
  compact = false,
  onRetry,
  onSpeak,
  onEdit,
  onResend,
  className,
}: ChatMessageBubbleProps) {
  const { t, lang } = useI18n();
  const [copied, setCopied] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const role = message.role;
  const isUser = role === "user";
  const blocks = useMemo(
    () => (message.content.trim() ? parseMarkdownBlocks(message.content) : []),
    [message.content],
  );

  const onCopy = useCallback(() => {
    void copyToClipboard(message.content).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [message.content]);

  const label = isUser
    ? t(ROLE_LABEL.user, ROLE_FALLBACK.user)
    : counterpartName ||
      t(ROLE_LABEL[role], ROLE_FALLBACK[role]);

  const clock = formatClock(message.createdAt, lang);
  const tokens = formatTokens(message.meta?.tokens);
  const showAvatarImage = !isUser && Boolean(counterpartAvatar) && !avatarFailed;

  return (
    <div
      className={cn("flex gap-2.5", isUser ? "flex-row-reverse" : "flex-row", className)}
      data-message-id={message.id}
      data-role={role}
    >
      {/* Avatar slot — image when available, initials otherwise. */}
      <div
        className={cn(
          "shrink-0 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] flex items-center justify-center overflow-hidden text-[var(--text-secondary)]",
          compact ? "w-6 h-6" : "w-8 h-8 mt-0.5",
        )}
        aria-hidden="true"
      >
        {showAvatarImage ? (
          <img
            src={counterpartAvatar ?? ""}
            alt=""
            className="w-full h-full object-cover"
            onError={() => setAvatarFailed(true)}
          />
        ) : isUser ? (
          <RoleIcon role="user" />
        ) : (
          <span className="font-mono text-[10px] font-bold">
            {initialsOf(counterpartName)}
          </span>
        )}
      </div>

      <div className={cn("min-w-0 flex flex-col gap-1", compact ? "max-w-[92%]" : "max-w-[86%]")}>
        {/* Header: name + timestamp + copy */}
        <div
          className={cn(
            "flex items-center gap-2",
            isUser ? "justify-end" : "justify-start",
          )}
        >
          <span className="font-mono text-[10.5px] font-bold text-[var(--text-primary)] truncate">
            {label}
          </span>
          {clock && (
            <span className="font-mono text-[10px] text-[var(--text-muted)] shrink-0">{clock}</span>
          )}
          <Button
            variant="ghost"
            size="xs"
            className="h-5 px-1 text-[var(--text-muted)] shrink-0"
            onClick={onCopy}
            title={t("ui.chat_engine.copy_hint", "In Zwischenablage kopieren")}
            aria-label={t("ui.chat_engine.copy_hint", "In Zwischenablage kopieren")}
          >
            {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          </Button>
          {isUser && onEdit && (
            <Button
              variant="ghost"
              size="xs"
              className="h-5 px-1 text-[var(--text-muted)] shrink-0"
              onClick={() => onEdit(message)}
              title={t("ui.chat_engine.edit_hint", "Nachricht bearbeiten")}
              aria-label={t("ui.chat_engine.edit_hint", "Nachricht bearbeiten")}
            >
              <Pencil className="w-3 h-3" />
            </Button>
          )}
          {isUser && onResend && (
            <Button
              variant="ghost"
              size="xs"
              className="h-5 px-1 text-[var(--text-muted)] shrink-0"
              onClick={() => onResend(message)}
              title={t("ui.chat_engine.resend_hint", "Nachricht erneut senden")}
              aria-label={t("ui.chat_engine.resend_hint", "Nachricht erneut senden")}
            >
              <RotateCw className="w-3 h-3" />
            </Button>
          )}
          {!isUser && role === "assistant" && onSpeak && message.content.trim() && (
            <Button
              variant="ghost"
              size="xs"
              className="h-5 px-1 text-[var(--text-muted)] shrink-0"
              onClick={() => onSpeak(message)}
              title={t("ui.chat_engine.speak_hint", "Vorlesen")}
              aria-label={t("ui.chat_engine.speak_hint", "Vorlesen")}
            >
              <Volume2 className="w-3 h-3" />
            </Button>
          )}
        </div>

        {/* Body */}
        <div
          className={cn(
            "os-chat-bubble rounded-[var(--radius-md)] border shadow-[var(--shadow-xs)] select-text text-[13.5px] text-[var(--ds-text-secondary)]",
            isUser ? "os-chat-bubble-user" : role === "assistant" ? "os-chat-bubble-assistant" : "os-chat-bubble-system",
            BUBBLE_TONES[role],
            compact ? "px-2.5 py-2" : "px-3.5 py-2.5",
          )}
        >
          {message.marker && (
            <p className="mb-1.5 font-mono text-[10px] text-[var(--text-muted)] break-all">
              {message.marker}
            </p>
          )}

          {blocks.length > 0 ? (
            <MarkdownView blocks={blocks} />
          ) : (
            message.streaming && (
              <span className="inline-flex items-center gap-1.5 text-[11.5px] italic text-[var(--text-muted)]">
                <Sparkles className="w-3 h-3 animate-pulse" />
                {t("ui.chat_engine.answer_generating", "Antwort wird generiert...")}
              </span>
            )
          )}

          {/* Streaming cursor */}
          {message.streaming && blocks.length > 0 && (
            <span className="ml-0.5 inline-block w-1.5 h-3 align-middle bg-[var(--accent-primary)] animate-pulse rounded-[var(--radius-xs)]" />
          )}

          {message.notices?.length ? (
            <ul className="mt-1.5 space-y-0.5 border-t border-[var(--border-subtle)] pt-1.5">
              {message.notices.map((notice, index) => (
                <li
                  key={`notice-${index}`}
                  className="text-[10.5px] leading-relaxed text-[var(--text-muted)] select-text"
                >
                  {notice}
                </li>
              ))}
            </ul>
          ) : null}

          {message.error && (
            <p className="mt-1.5 flex items-start gap-1.5 text-[11px] font-semibold text-[var(--status-danger)]">
              <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-px" />
              <span className="select-text">{message.error}</span>
            </p>
          )}

          {message.attachments?.length ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {message.attachments.map((file) => (
                <Badge key={file.id} tone="neutral" title={file.path || file.name}>
                  {clipLength(file.name, 28)}
                  {formatBytes(file.size) && ` · ${formatBytes(file.size)}`}
                </Badge>
              ))}
            </div>
          ) : null}
        </div>

        {/* Metadata badges + retry */}
        <div className={cn("flex items-center gap-1.5 flex-wrap", isUser && "justify-end")}>
          {message.meta?.model && (
            <Badge tone="info" title={t("view.master_chat.label_model", "Modell:")}>
              {clipLength(message.meta.model, 32)}
            </Badge>
          )}
          {message.meta?.provider && (
            <Badge tone="neutral" title={t("view.master_chat.label_provider", "Provider:")}>
              {message.meta.provider}
            </Badge>
          )}
          {tokens && (
            <Badge tone="neutral" title={t("ui.chat_engine.tok_count", "{count} Tok.")}>
              {tokens} {t("ui.chat_engine.tok_short", "Tok.")}
            </Badge>
          )}
          {message.meta?.note && (
            <Badge tone="accent" title={message.meta.note}>
              {clipLength(message.meta.note, 40)}
            </Badge>
          )}
          {message.error && onRetry && (
            <Button variant="ghost" size="xs" className="h-5 px-1.5" onClick={onRetry}>
              <RotateCw className="w-3 h-3" />
              {t("ui.chat_engine.resend", "Erneut senden")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Banner used for transport-level failures above the thread. */
export function ChatErrorBanner({
  error,
  onDismiss,
  onRetry,
}: {
  error: ChatError;
  onDismiss?: () => void;
  onRetry?: () => void;
}) {
  const { t } = useI18n();
  if (error.kind === "abort") return null;

  const tone = errorTone(error.kind);
  const toneClass =
    tone === "danger"
      ? "bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]"
      : tone === "warning"
        ? "bg-[var(--status-warning-bg)] border-[var(--status-warning-border)] text-[var(--status-warning)]"
        : "bg-[var(--status-info-bg)] border-[var(--status-info-border)] text-[var(--status-info)]";

  return (
    <div
      className={cn(
        "rounded-[var(--radius-md)] border px-3 py-2 flex items-start gap-2 text-xs",
        toneClass,
      )}
      role="alert"
    >
      <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">
          {t(`ui.chat.error_${error.kind}_title`, errorTitle(error.kind))}
          {error.status > 0 && (
            <span className="ml-1.5 font-mono text-[10px] opacity-70">HTTP {error.status}</span>
          )}
        </p>
        <p className="mt-0.5 leading-relaxed opacity-90 select-text break-words">
          {error.message || t(`ui.chat.error_${error.kind}_hint`, errorHint(error))}
        </p>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {onRetry && (
          <Button variant="ghost" size="xs" className="h-6 px-1.5" onClick={onRetry}>
            <RotateCw className="w-3 h-3" />
          </Button>
        )}
        {onDismiss && (
          <Button variant="ghost" size="xs" className="h-6 px-1.5" onClick={onDismiss}>
            {t("common.close", "Schließen")}
          </Button>
        )}
      </div>
    </div>
  );
}
