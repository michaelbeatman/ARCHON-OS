import { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Mic, Paperclip, Send, Sparkles, Square, X } from "lucide-react";

import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useDictation } from "@/lib/useDictation";

import { formatBytes } from "./format";
import type { ChatAttachment } from "./types";

/**
 * Eingabefeld: oben der Text, darunter eine Zeile mit allen Werkzeugen.
 *
 * Enter sendet, Shift+Enter macht eine neue Zeile. Während eine Antwort läuft,
 * wird aus „Senden“ „Stoppen“. Das Feld wächst bis zur Obergrenze mit.
 */

const TEXTAREA_MAX_PX = 200;

const TOOL_CLASS =
  "inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] px-2.5 text-[13px] font-medium text-[var(--ds-text-primary)] transition-colors hover:bg-[var(--ds-bg-subtle)] disabled:cursor-not-allowed disabled:opacity-40 [&>svg]:h-4 [&>svg]:w-4";

export interface ChatComposerProps {
  onSend: (text: string, attachments: ChatAttachment[]) => void;
  onAbort?: () => void;
  streaming?: boolean;
  disabled?: boolean;
  placeholder?: string;
  compact?: boolean;

  allowUpload?: boolean;
  onUpload?: (file: File) => Promise<ChatAttachment | null>;
  uploading?: boolean;
  uploadAccept?: string;
  /** Bereits hochgeladene Anhänge, die mit der nächsten Nachricht gehen. */
  attachments: ChatAttachment[];
  onRemoveAttachment: (id: string) => void;

  allowDictation?: boolean;
  promptChips?: ReadonlyArray<{ label: string; text: string }>;
  onOptimizePrompt?: (text: string) => Promise<{ text: string; fallback?: boolean } | string>;
  onPromptStudio?: () => void;
  /** Externe Texteingabe (Bearbeiten): ein neuer `nonce` übernimmt den Text. */
  composerTextInject?: { text: string; nonce: number } | null;
  /** Modell-Knopf links neben „Senden“. */
  modelControl?: React.ReactNode;
}

function AttachmentChips({ attachments, onRemove }: { attachments: ChatAttachment[]; onRemove: (id: string) => void }) {
  const { t } = useI18n();
  if (!attachments.length) return null;
  const label = t("ui.chat_engine.remove", "Entfernen");
  return (
    <div className="mb-2 flex flex-wrap gap-1.5">
      {attachments.map((file) => (
        <span
          key={file.id}
          className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--ds-bg-subtle)] py-1 pl-2.5 pr-1 text-xs text-[var(--ds-text-secondary)]"
        >
          <span className="max-w-[180px] truncate" title={file.path || file.name}>
            {file.name}
          </span>
          <span className="text-[var(--ds-text-muted)]">{formatBytes(file.size)}</span>
          <button
            type="button"
            onClick={() => onRemove(file.id)}
            className="cursor-pointer rounded-[6px] p-0.5 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
            aria-label={label}
            title={label}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
}

/** Verbessert den Text im Feld über den Server; bei Fehlern bleibt er unverändert. */
function useOptimizer(
  text: string,
  setText: (text: string) => void,
  optimize: ChatComposerProps["onOptimizePrompt"],
) {
  const [busy, setBusy] = useState(false);
  const [fallback, setFallback] = useState(false);
  const run = useCallback(async () => {
    if (!optimize || !text.trim() || busy) return;
    setBusy(true);
    try {
      const result = await optimize(text.trim());
      const next = typeof result === "string" ? { text: result, fallback: false } : result;
      if (next.text) {
        setText(next.text);
        setFallback(Boolean(next.fallback));
      }
    } catch {
      /* Text bleibt, wie er war */
    } finally {
      setBusy(false);
    }
  }, [busy, optimize, setText, text]);
  return { busy, fallback, clearFallback: () => setFallback(false), run };
}

export function ChatComposer({
  onSend,
  onAbort,
  streaming = false,
  disabled = false,
  placeholder,
  compact = false,
  allowUpload = false,
  onUpload,
  uploading = false,
  uploadAccept,
  attachments,
  onRemoveAttachment,
  allowDictation = false,
  promptChips,
  onOptimizePrompt,
  onPromptStudio,
  composerTextInject,
  modelControl,
}: ChatComposerProps) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const lastSentRef = useRef("");
  const injectNonceRef = useRef(0);
  const dictation = useDictation(text, setText, setHint);
  const optimizer = useOptimizer(text, setText, onOptimizePrompt);

  useEffect(() => {
    const node = areaRef.current;
    if (!node) return;
    node.style.setProperty("height", "auto");
    node.style.setProperty("height", `${Math.min(node.scrollHeight, TEXTAREA_MAX_PX)}px`);
  }, [text]);

  useEffect(() => {
    if (!composerTextInject || composerTextInject.nonce === injectNonceRef.current) return;
    injectNonceRef.current = composerTextInject.nonce;
    setText(composerTextInject.text);
    areaRef.current?.focus();
  }, [composerTextInject]);

  const canSend = !disabled && !streaming && !uploading && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    if (dictation.active) dictation.toggle();
    lastSentRef.current = text.trim();
    onSend(text.trim(), attachments);
    setText("");
    optimizer.clearFallback();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Pfeil hoch im leeren Feld holt die letzte Nachricht zurück.
    if (event.key === "ArrowUp" && !text && lastSentRef.current) {
      event.preventDefault();
      setText(lastSentRef.current);
      return;
    }
    if (event.key !== "Enter" || event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    submit();
  };

  const uploadAll = async (files: FileList | null) => {
    if (!onUpload || !files) return;
    for (const file of Array.from(files)) await onUpload(file);
  };

  const attachLabel = t("view.master_chat.title_attach", "Datei anhängen");
  const dictateLabel = dictation.active
    ? t("ui.chat_engine.dictation_stop", "Diktat stoppen")
    : t("ui.chat_engine.dictation_start", "Diktieren (de-DE)");
  const locked = disabled || streaming;

  return (
    <div className="shrink-0">
      {promptChips?.length ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {promptChips.map((chip) => (
            <button
              key={chip.text}
              type="button"
              disabled={locked}
              onClick={() => {
                setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${chip.text}` : chip.text));
                areaRef.current?.focus();
              }}
              className="cursor-pointer rounded-[8px] bg-[var(--ds-bg-subtle)] px-2.5 py-1 text-[12.5px] text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)] disabled:opacity-40"
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      <div
        className={cn(
          "rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] transition-colors focus-within:border-[var(--ds-border-strong)]",
          compact ? "p-2" : "p-3",
        )}
      >
        <AttachmentChips attachments={attachments} onRemove={onRemoveAttachment} />
        <textarea
          ref={areaRef}
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            optimizer.clearFallback();
          }}
          onKeyDown={onKeyDown}
          onPaste={(event) => {
            if (!onUpload || !event.clipboardData.files.length) return;
            event.preventDefault();
            void uploadAll(event.clipboardData.files);
          }}
          rows={compact ? 1 : 2}
          disabled={disabled || uploading}
          title={t("ui.chat_engine.send_hint", "Enter senden · Shift+Enter Zeilenumbruch")}
          aria-label={placeholder ?? "Nachricht"}
          placeholder={placeholder ?? "Nachricht schreiben"}
          className="block w-full resize-none border-0 bg-transparent px-1.5 py-1 text-[14px] leading-relaxed text-[var(--ds-text-primary)] shadow-none outline-none placeholder:text-[var(--ds-text-muted)] disabled:opacity-60"
        />
        <div className="mt-1.5 flex flex-wrap items-center gap-1">
          {allowUpload && onUpload && (
            <>
              <input
                ref={fileRef}
                type="file"
                multiple
                className="hidden"
                accept={uploadAccept}
                onChange={(event) => {
                  const input = event.currentTarget;
                  void uploadAll(input.files).finally(() => {
                    input.value = "";
                  });
                }}
              />
              <button type="button" className={TOOL_CLASS} disabled={locked || uploading} onClick={() => fileRef.current?.click()} title={attachLabel} aria-label={attachLabel}>
                <Paperclip className={cn(uploading && "animate-pulse")} />
              </button>
            </>
          )}
          {allowDictation && (
            <button
              type="button"
              className={cn(TOOL_CLASS, dictation.active && "text-[var(--ds-danger)]")}
              disabled={locked}
              onClick={dictation.toggle}
              aria-pressed={dictation.active}
              title={dictateLabel}
              aria-label={dictateLabel}
            >
              {dictation.active ? <Square className="animate-pulse" /> : <Mic />}
            </button>
          )}
          {onPromptStudio && (
            <Button onClick={onPromptStudio} title="Archon Prompt Studio öffnen">
              <Layers className="h-4 w-4" />
              Prompt Studio
            </Button>
          )}
          {onOptimizePrompt && (
            <button
              type="button"
              className={TOOL_CLASS}
              disabled={locked || optimizer.busy || !text.trim()}
              onClick={() => void optimizer.run()}
              title={t("ui.chat_engine.optimize_hint", "Prompt optimieren (5-Felder-Struktur)")}
            >
              <Sparkles className={cn(optimizer.busy && "animate-pulse")} />
              {optimizer.busy ? "Verbessert …" : "Verbessern"}
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            {modelControl}
            {streaming ? (
              <Button variant="primary" size="md" onClick={onAbort}>
                {t("ui.chat_engine.stop", "Stoppen")}
                <Square className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button variant="primary" size="md" onClick={submit} disabled={!canSend}>
                {t("view.master_chat.action_send", "Senden")}
                <Send className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
      {(hint || optimizer.fallback) && (
        <p className="mt-1 text-xs text-[var(--ds-warning)]" role="status">
          {hint || t("ui.chat_engine.optimize_fallback", "Hinweis: Fallback-Vorlage (kein echter Optimizer-Lauf).")}
        </p>
      )}
    </div>
  );
}
