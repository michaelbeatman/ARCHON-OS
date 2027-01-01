import { useCallback, useMemo, useState } from "react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  Copy,
  Info,
  ListPlus,
  Pencil,
  RefreshCw,
  RotateCw,
  Send,
  Sparkles,
  TriangleAlert,
  Volume2,
} from "lucide-react";

import { Avatar, Button, Chip, Dot, MarkdownView, Pane, TextLink } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { parseMarkdownBlocks } from "@/views/research/markdown";
import { copyToClipboard } from "@/views/research/format";

import type { ChatError } from "./errors";
import { errorHint, errorTitle, errorTone } from "./errors";
import { clipLength, formatBytes, formatClock, formatTokens } from "./format";
import { parseHandover, type Handover } from "./handover";
import type { ChatMessage } from "./types";

/** Kurze Systemzeilen bleiben lesbar stehen, lange Vorgaben werden zusammengefasst. */
const SHORT_NOTE_LIMIT = 220;

export function isShortNote(message: ChatMessage): boolean {
  return message.content.length <= SHORT_NOTE_LIMIT && !message.content.includes("\n");
}

/** Aufeinanderfolgende Systemtexte in einer Zeile, der Wortlaut ist aufklappbar. */
export function SystemNotes({ notes }: { notes: ReadonlyArray<ChatMessage> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-col items-center gap-2" data-role="system">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex cursor-pointer items-center gap-1.5 rounded-[8px] bg-[var(--ds-bg-subtle)] px-3 py-1.5 text-[12.5px] text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
      >
        <Info className="h-3.5 w-3.5" />
        {notes.length === 1 ? "1 Systemhinweis" : `${notes.length} Systemhinweise`}
        <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} />
      </button>
      {open ? (
        <div className="w-full max-w-[760px] space-y-2">
          {notes.map((note) => (
            <div
              key={note.id}
              className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-[10px] border border-[var(--ds-border)] px-3 py-2 text-xs leading-relaxed text-[var(--ds-text-secondary)] select-text"
            >
              {note.content}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

export interface ChatPerson {
  name: string;
  avatarUrl?: string | null;
}

function HandoverPerson({ id, person }: { id: string; person: ChatPerson | null }) {
  const name = person?.name || id || "Unbekannt";
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <Avatar src={person?.avatarUrl} name={name} size={18} />
      <span className="truncate">{name}</span>
    </span>
  );
}

function HandoverCard({
  handover,
  answered,
  resolvePerson,
}: {
  handover: Handover;
  answered: boolean;
  resolvePerson?: (id: string) => ChatPerson | null;
}) {
  const [raw, setRaw] = useState(false);
  const rows: Array<[string, React.ReactNode]> = [
    ["Aufgabe", handover.task || "Ohne Titel"],
    [
      "Von, an",
      <span key="route" className="flex flex-wrap items-center gap-2">
        <HandoverPerson id={handover.from} person={resolvePerson?.(handover.from) ?? null} />
        <ArrowRight className="h-3.5 w-3.5 shrink-0" />
        <HandoverPerson id={handover.to} person={resolvePerson?.(handover.to) ?? null} />
      </span>,
    ],
  ];
  if (handover.doneWhen) rows.push(["Fertig, wenn", handover.doneWhen]);
  return (
    <Pane className="ml-auto w-full max-w-[560px] px-4 py-3.5 text-[13.5px]">
      <div className="mb-2 flex items-center gap-2">
        <Send className="h-4 w-4" />
        <span className="font-semibold">Auftrag übergeben</span>
        <Chip className="ml-auto">
          <Dot tone={answered ? "ok" : "neutral"} />
          {answered ? "Beantwortet" : "Wartet auf Antwort"}
        </Chip>
      </div>
      <dl className="grid grid-cols-[96px_1fr] gap-x-2 gap-y-1.5">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-[var(--ds-text-muted)]">{label}</dt>
            <dd className="min-w-0 break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <TextLink className="mt-2.5 text-[var(--ds-text-muted)]!" onClick={() => setRaw((v) => !v)} aria-expanded={raw}>
        {raw ? "Rohdaten ausblenden" : "Rohdaten anzeigen"}
      </TextLink>
      {raw ? (
        <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-[8px] bg-[var(--ds-bg-subtle)] p-2.5 font-mono text-[11.5px] leading-relaxed select-text">
          {handover.raw}
        </pre>
      ) : null}
    </Pane>
  );
}

function IconAction({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className="grid h-8 w-8 cursor-pointer place-items-center rounded-[8px] text-[var(--ds-text-secondary)] transition-colors hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)] [&>svg]:h-4 [&>svg]:w-4"
    >
      {children}
    </button>
  );
}

export interface ChatMessageBubbleProps {
  message: ChatMessage;
  /** Name und Bild für Antworten, die ihren Absender nicht nennen. */
  counterpartName?: string;
  counterpartAvatar?: string | null;
  compact?: boolean;
  /** Letzte Antwort im Verlauf: nur sie lässt sich neu erzeugen. */
  isLast?: boolean;
  /** Nach dieser Nachricht kam schon eine Antwort. */
  answered?: boolean;
  onRetry?: () => void;
  onSpeak?: (message: ChatMessage) => void;
  onEdit?: (message: ChatMessage) => void;
  onResend?: (message: ChatMessage) => void;
  onCreateTask?: (message: ChatMessage) => void;
  resolvePerson?: (id: string) => ChatPerson | null;
  className?: string;
}

/**
 * Eine Nachricht. Text kommt über `MarkdownView` als React-Elemente, nie als HTML.
 */
export function ChatMessageBubble({
  message,
  counterpartName,
  counterpartAvatar,
  compact = false,
  isLast = false,
  answered = false,
  onRetry,
  onSpeak,
  onEdit,
  onResend,
  onCreateTask,
  resolvePerson,
  className,
}: ChatMessageBubbleProps) {
  const { t, lang } = useI18n();
  const [copied, setCopied] = useState(false);

  const isUser = message.role === "user";
  const blocks = useMemo(
    () => (message.content.trim() ? parseMarkdownBlocks(message.content) : []),
    [message.content],
  );
  const handover = useMemo(() => (isUser ? parseHandover(message.content) : null), [isUser, message.content]);

  const onCopy = useCallback(() => {
    void copyToClipboard(message.content).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    });
  }, [message.content]);

  if (message.role === "system") {
    return (
      <p className="text-center text-xs text-[var(--ds-text-muted)] select-text" data-role="system">
        {message.content}
      </p>
    );
  }
  if (handover) return <HandoverCard handover={handover} answered={answered} resolvePerson={resolvePerson} />;

  const author = message.agentId
    ? (resolvePerson?.(message.agentId) ?? { name: message.agentId, avatarUrl: null })
    : { name: counterpartName, avatarUrl: counterpartAvatar };
  const name = author.name || t("ui.chat_engine.special_agent", "Hermes Spezial-Agent");
  const tokens = formatTokens(message.meta?.tokens);
  const facts = [
    formatClock(message.createdAt, lang),
    message.meta?.model ? clipLength(message.meta.model, 40) : "",
    message.meta?.provider ?? "",
    tokens ? `${tokens} Tokens` : "",
    message.meta?.note ?? "",
  ].filter(Boolean);
  const hasText = Boolean(message.content.trim());

  const body = (
    <>
      {message.marker && <p className="mb-1.5 break-all text-xs text-[var(--ds-text-muted)]">{message.marker}</p>}
      {blocks.length > 0 ? (
        <MarkdownView blocks={blocks} />
      ) : message.streaming ? (
        <span className="inline-flex items-center gap-1.5 text-[13px] text-[var(--ds-text-muted)]">
          <Sparkles className="h-3.5 w-3.5 animate-pulse" />
          {t("ui.chat_engine.answer_generating", "Antwort wird generiert...")}
        </span>
      ) : null}
      {message.streaming && blocks.length > 0 && (
        <span className="ml-0.5 inline-block h-3.5 w-1.5 animate-pulse rounded-[2px] bg-[var(--ds-text-primary)] align-middle" />
      )}
      {message.notices?.length ? (
        <ul className="mt-2 space-y-0.5 text-xs leading-relaxed text-[var(--ds-text-muted)]">
          {message.notices.map((notice, index) => (
            <li key={`notice-${index}`}>{notice}</li>
          ))}
        </ul>
      ) : null}
      {message.error && (
        <p className="mt-2 flex items-start gap-1.5 text-[13px] font-medium text-[var(--ds-danger)]">
          <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{message.error}</span>
        </p>
      )}
      {message.attachments?.length ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {message.attachments.map((file) => (
            <Chip key={file.id} title={file.path || file.name} className="border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
              {clipLength(file.name, 28)}
              {formatBytes(file.size) && ` · ${formatBytes(file.size)}`}
            </Chip>
          ))}
        </div>
      ) : null}
    </>
  );

  const copyAction = (
    <IconAction label={t("ui.chat_engine.copy_hint", "In Zwischenablage kopieren")} onClick={onCopy}>
      {copied ? <Check /> : <Copy />}
    </IconAction>
  );

  if (isUser) {
    return (
      <div className={cn("group flex flex-col items-end gap-0.5", className)} data-message-id={message.id} data-role="user">
        <div
          className={cn(
            "os-chat-bubble os-chat-bubble-user max-w-[78%] rounded-[12px] bg-[var(--ds-bg-subtle)] text-[14px] leading-relaxed text-[var(--ds-text-primary)] select-text",
            compact ? "px-3 py-2" : "px-4 py-2.5",
          )}
          title={facts[0]}
        >
          {body}
        </div>
        <div className="flex opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
          {copyAction}
          {onEdit && (
            <IconAction label={t("ui.chat_engine.edit_hint", "Nachricht bearbeiten")} onClick={() => onEdit(message)}>
              <Pencil />
            </IconAction>
          )}
          {onResend && (
            <IconAction label={t("ui.chat_engine.resend_hint", "Nachricht erneut senden")} onClick={() => onResend(message)}>
              <RotateCw />
            </IconAction>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex items-start gap-3", className)} data-message-id={message.id} data-role="assistant">
      <Avatar src={author.avatarUrl} name={name} size={compact ? 26 : 32} />
      <div className="min-w-0 max-w-[min(86%,820px)] flex-1">
        <p className="text-[13.5px] font-semibold text-[var(--ds-text-primary)]">{name}</p>
        <div className="os-chat-bubble-assistant mt-0.5 text-[14px] leading-relaxed text-[var(--ds-text-primary)] select-text">{body}</div>
        {!message.streaming && (
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            {onCreateTask && hasText && (
              <Button onClick={() => onCreateTask(message)} className="mr-1">
                <ListPlus className="h-4 w-4" />
                Aufgabe daraus machen
              </Button>
            )}
            {hasText && copyAction}
            {onSpeak && hasText && (
              <IconAction label={t("ui.chat_engine.speak_hint", "Vorlesen")} onClick={() => onSpeak(message)}>
                <Volume2 />
              </IconAction>
            )}
            {onRetry && isLast && (
              <IconAction label="Antwort neu erzeugen" onClick={onRetry}>
                <RefreshCw />
              </IconAction>
            )}
            {facts.length > 0 && <span className="ml-1 text-[11.5px] text-[var(--ds-text-muted)]">{facts.join(" · ")}</span>}
          </div>
        )}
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
            <span className="ml-1.5 font-mono text-xs opacity-70">HTTP {error.status}</span>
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
