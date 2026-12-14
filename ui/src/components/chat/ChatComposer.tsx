import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Paperclip, Send, Sparkles, Square, X } from "lucide-react";

import { Badge, Button, Select } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";

import { formatBytes } from "./format";
import type { ChatAttachment, ChatModelOption, ChatProfileOption } from "./types";

/**
 * Multi-line composer.
 *
 * Enter sends, Shift+Enter inserts a newline. While `streaming` the send button
 * becomes a stop button so an in-flight stream can always be cancelled.
 * The textarea grows with its content up to a cap, then scrolls.
 */

const TEXTAREA_MAX_PX = 168;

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
  /** Attachments already uploaded and awaiting submission. */
  attachments: ChatAttachment[];
  onRemoveAttachment: (id: string) => void;

  allowModelPicker?: boolean;
  lockedProfileId?: string;
  profiles?: ReadonlyArray<ChatProfileOption>;
  models?: ReadonlyArray<ChatModelOption>;
  profileId?: string;
  modelId?: string;
  onProfileChange?: (id: string) => void;
  onModelChange?: (id: string) => void;

  /** Mikrofon-Diktat (SpeechRecognition de-DE, Paket 5b). */
  allowDictation?: boolean;
  /** Prompt-Vorlagen-Chips über dem Eingabefeld (Paket 5b). */
  promptChips?: ReadonlyArray<{ label: string; text: string }>;
  /** Prompt-Optimierung des Composer-Texts (Paket 5b). */
  onOptimizePrompt?: (text: string) => Promise<{ text: string; fallback?: boolean } | string>;
  /** Externe Texteingabe (Edit/Recall) — Nonce-Wechsel übernimmt den Text. */
  composerTextInject?: { text: string; nonce: number } | null;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

function createSpeechRecognition(): SpeechRecognitionLike | null {
  const w = window as unknown as Record<string, unknown>;
  const Ctor = (w.SpeechRecognition ?? w.webkitSpeechRecognition) as
    | (new () => SpeechRecognitionLike)
    | undefined;
  return Ctor ? new Ctor() : null;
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
  allowModelPicker = false,
  lockedProfileId,
  profiles,
  models,
  profileId,
  modelId,
  onProfileChange,
  onModelChange,
  allowDictation = false,
  promptChips,
  onOptimizePrompt,
  composerTextInject,
}: ChatComposerProps) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const [recording, setRecording] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [optFallback, setOptFallback] = useState(false);
  const areaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const lastSentRef = useRef("");
  const injectNonceRef = useRef(0);

  // Grow with content, then stop at the cap and let the textarea scroll.
  useEffect(() => {
    const node = areaRef.current;
    if (!node) return;
    node.style.setProperty("height", "auto");
    const next = Math.min(node.scrollHeight, TEXTAREA_MAX_PX);
    node.style.setProperty("height", `${next}px`);
  }, [text]);

  // Externe Texteingabe (Edit einer User-Nachricht) übernehmen.
  useEffect(() => {
    if (!composerTextInject || composerTextInject.nonce === injectNonceRef.current) return;
    injectNonceRef.current = composerTextInject.nonce;
    setText(composerTextInject.text);
    areaRef.current?.focus();
  }, [composerTextInject]);

  const stopDictation = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      /* bereits gestoppt */
    }
    recognitionRef.current = null;
    setRecording(false);
  }, []);

  useEffect(() => () => stopDictation(), [stopDictation]);

  const toggleDictation = useCallback(() => {
    if (recording) {
      stopDictation();
      return;
    }
    const rec = createSpeechRecognition();
    if (!rec) return;
    rec.lang = "de-DE";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      let transcript = "";
      for (let i = 0; i < event.results.length; i += 1) {
        const alt = event.results[i]?.[0];
        if (alt?.transcript) transcript += alt.transcript;
      }
      const finalText = transcript.trim();
      if (finalText) {
        setText((prev) => (prev.trim() ? `${prev.trimEnd()} ${finalText}` : finalText));
      }
    };
    rec.onerror = () => setRecording(false);
    rec.onend = () => setRecording(false);
    recognitionRef.current = rec;
    try {
      rec.start();
      setRecording(true);
    } catch {
      recognitionRef.current = null;
      setRecording(false);
    }
  }, [recording, stopDictation]);

  const canSend = !disabled && !streaming && !uploading && text.trim().length > 0;

  const submit = useCallback(() => {
    if (!canSend) return;
    const trimmed = text.trim();
    if (!trimmed) return;
    stopDictation();
    lastSentRef.current = trimmed;
    onSend(trimmed, attachments);
    setText("");
    setOptFallback(false);
  }, [attachments, canSend, onSend, stopDictation, text]);

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // ArrowUp im leeren Composer holt die letzte gesendete Nachricht zurück.
      if (event.key === "ArrowUp" && !text && lastSentRef.current) {
        event.preventDefault();
        setText(lastSentRef.current);
        return;
      }
      if (event.key !== "Enter") return;
      // Shift+Enter (and Alt/Ctrl+Enter) insert a newline; plain Enter sends.
      if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
      event.preventDefault();
      submit();
    },
    [submit, text],
  );

  const onPasteFiles = useCallback(
    async (event: React.ClipboardEvent<HTMLTextAreaElement>) => {
      if (!onUpload || !event.clipboardData.files.length) return;
      event.preventDefault();
      for (const file of Array.from(event.clipboardData.files)) {
        await onUpload(file);
      }
    },
    [onUpload],
  );

  const runOptimize = useCallback(async () => {
    if (!onOptimizePrompt || !text.trim() || optimizing) return;
    setOptimizing(true);
    try {
      const res = await onOptimizePrompt(text.trim());
      const normalized = typeof res === "string" ? { text: res } : res;
      if (normalized.text) {
        setText(normalized.text);
        setOptFallback(Boolean(normalized.fallback));
      }
    } catch {
      /* Optimizer-Fehler: Composer-Text unverändert lassen */
    } finally {
      setOptimizing(false);
    }
  }, [onOptimizePrompt, optimizing, text]);

  const onPickFile = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file || !onUpload) return;
      await onUpload(file);
    },
    [onUpload],
  );

  const showProfilePicker = allowModelPicker && !lockedProfileId && Boolean(profiles?.length);
  const showModelPicker = allowModelPicker && Boolean(models?.length);

  return (
    <div
      className={cn(
        "border-t border-[var(--border-subtle)] bg-[var(--surface-card)]",
        compact ? "px-2.5 py-2" : "px-4 py-3",
      )}
    >
      {attachments.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {attachments.map((file) => (
            <span
              key={file.id}
              className="inline-flex items-center gap-1 rounded-[var(--radius-full)] border border-[var(--border-default)] bg-[var(--surface-muted)] pl-2 pr-1 py-0.5 text-[10.5px] text-[var(--text-secondary)]"
            >
              <span className="truncate max-w-[180px]" title={file.path || file.name}>
                {file.name}
              </span>
              {formatBytes(file.size) && (
                <span className="font-mono text-[var(--text-muted)]">{formatBytes(file.size)}</span>
              )}
              <button
                type="button"
                onClick={() => onRemoveAttachment(file.id)}
                className="rounded-[var(--radius-full)] p-0.5 hover:bg-[var(--surface-subtle)] text-[var(--text-muted)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label={t("ui.chat_engine.remove", "Entfernen")}
                title={t("ui.chat_engine.remove", "Entfernen")}
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>
      )}

      {promptChips?.length ? (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {promptChips.map((chip) => (
            <button
              key={chip.text}
              type="button"
              disabled={disabled || streaming}
              onClick={() => {
                setText((prev) => (prev.trim() ? `${prev.trimEnd()}\n${chip.text}` : chip.text));
                areaRef.current?.focus();
              }}
              className="cursor-pointer rounded-full border border-[var(--border-default)] bg-[var(--surface-muted)] px-2 py-0.5 text-[10.5px] text-[var(--text-secondary)] transition hover:border-[var(--accent-primary)] hover:text-[var(--accent-primary)] disabled:opacity-40"
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-end gap-2">
        {allowDictation && (
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleDictation}
            disabled={disabled || streaming}
            title={recording ? t("ui.chat_engine.dictation_stop", "Diktat stoppen") : t("ui.chat_engine.dictation_start", "Diktieren (de-DE)")}
            aria-label={t("ui.chat_engine.dictation_start", "Diktieren (de-DE)")}
            className={recording ? "text-[var(--status-danger)]" : undefined}
          >
            {recording ? <Square className={cn("w-4 h-4", "animate-pulse")} /> : <Mic className="w-4 h-4" />}
          </Button>
        )}
        {onOptimizePrompt && (
          <Button
            variant="ghost"
            size="icon"
            onClick={() => void runOptimize()}
            disabled={disabled || streaming || optimizing || !text.trim()}
            title={t("ui.chat_engine.optimize_hint", "Prompt optimieren (5-Felder-Struktur)")}
            aria-label={t("ui.chat_engine.optimize_hint", "Prompt optimieren")}
          >
            <Sparkles className={cn("w-4 h-4", optimizing && "animate-pulse")} />
          </Button>
        )}
        {allowUpload && onUpload && (
          <>
            <input
              ref={fileRef}
              type="file"
              className="hidden"
              accept={uploadAccept}
              onChange={onPickFile}
            />
            <Button
              variant="ghost"
              size="icon"
              onClick={() => fileRef.current?.click()}
              disabled={disabled || streaming || uploading}
              title={t("view.master_chat.title_attach", "Datei anhängen")}
              aria-label={t("view.master_chat.title_attach", "Datei anhängen")}
            >
              <Paperclip className={cn("w-4 h-4", uploading && "animate-pulse")} />
            </Button>
          </>
        )}

        <div className="flex-1 min-w-0">
          <textarea
            ref={areaRef}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (optFallback) setOptFallback(false);
            }}
            onKeyDown={onKeyDown}
            onPaste={(e) => void onPasteFiles(e)}
            rows={1}
            disabled={disabled || uploading}
            placeholder={
              placeholder ??
              t(
                "ui.chat_engine.placeholder_direct",
                "Nachricht an den Agenten eingeben (Enter zum Senden, Shift+Enter für Zeilenumbruch)",
              )
            }
            className={cn(
              "w-full resize-none rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)]",
              "hover:border-[var(--border-strong)] focus:border-[var(--accent-primary)] focus:outline-none",
              "disabled:opacity-60",
            )}
          />

          {(showProfilePicker || showModelPicker) && (
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {showProfilePicker && (
                <Select
                  value={profileId ?? ""}
                  onChange={(event) => onProfileChange?.(event.target.value)}
                  className="max-w-[200px]"
                  title={t("ui.chat_engine.avatar_title", "Profil & Einstellungen im Agenten-Kader öffnen")}
                >
                  {profiles?.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.personName || profile.name || profile.id}
                    </option>
                  ))}
                </Select>
              )}
              {showModelPicker && (
                <Select
                  value={modelId ?? ""}
                  onChange={(event) => onModelChange?.(event.target.value)}
                  className="max-w-[240px]"
                  title={t("view.master_chat.label_model", "Modell:")}
                >
                  {models?.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label || model.id}
                    </option>
                  ))}
                </Select>
              )}
              {lockedProfileId && (
                <Badge tone="neutral">
                  {t("ui.chat_engine.locked_profile", "Profil fixiert")}: {lockedProfileId}
                </Badge>
              )}
            </div>
          )}
        </div>

        {streaming ? (
          <Button
            variant="danger"
            size="icon"
            onClick={onAbort}
            title={t("ui.chat_engine.stop", "Stoppen")}
            aria-label={t("ui.chat_engine.stop", "Stoppen")}
          >
            <Square className="w-3.5 h-3.5" />
          </Button>
        ) : (
          <Button
            variant="primary"
            size="icon"
            onClick={submit}
            disabled={!canSend}
            title={t("view.master_chat.action_send", "Senden")}
            aria-label={t("view.master_chat.action_send", "Senden")}
          >
            <Send className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>

      <p className="mt-1 font-mono text-[9.5px] text-[var(--text-muted)] select-none">
        {t(
          "ui.chat_engine.send_hint",
          "Enter senden · Shift+Enter Zeilenumbruch",
        )}
        {optFallback && (
          <span className="ml-2 text-[var(--status-warning)]">
            {t("ui.chat_engine.optimize_fallback", "Hinweis: Fallback-Vorlage (kein echter Optimizer-Lauf).")}
          </span>
        )}
      </p>
    </div>
  );
}
