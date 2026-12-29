/**
 * Textfeld „Was soll dabei herauskommen?“ mit Anhang, Diktat, Vorlagen aus dem
 * Prompt Studio und „Text verbessern“.
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Mic, Paperclip, Sparkles, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { TASK_FIELDS_READY, type NewTaskDraft } from "./newTaskModel";

export interface NewTaskPromptBoxProps {
  draft: NewTaskDraft;
  onPatch: (patch: Partial<NewTaskDraft>) => void;
  attachment: File | null;
  onAttachmentChange: (next: File | null) => void;
  onSubmitShortcut: () => void;
  /** Aus, wenn das Prompt Studio diesen Dialog ersetzen statt überlagern würde. */
  promptStudio: boolean;
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
};

const TOOL_CLASS =
  "inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2 py-1.5 text-xs text-[var(--ds-text-secondary)] transition-colors hover:bg-[var(--ds-bg-subtle)] hover:text-[var(--ds-text-primary)] disabled:cursor-not-allowed disabled:opacity-40";

function pastedImage(event: React.ClipboardEvent): File | null {
  const item = Array.from(event.clipboardData?.items ?? []).find(
    (entry) => entry.kind === "file" && entry.type.startsWith("image/"),
  );
  const blob = item?.getAsFile();
  if (!blob) return null;
  const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
  return new File([blob], `screenshot_${stamp}.png`, { type: blob.type });
}

/** Diktat über die Spracherkennung des Browsers. */
function useDictation(body: string, onText: (text: string) => void, onHint: (hint: string) => void) {
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const [active, setActive] = useState(false);

  useEffect(() => () => recognitionRef.current?.stop(), []);

  const toggle = useCallback(() => {
    if (active) {
      recognitionRef.current?.stop();
      return;
    }
    const win = window as SpeechWindow;
    const Recognition = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Recognition) {
      onHint("Diktat geht nur in Chrome oder Edge.");
      return;
    }
    const recognition = new Recognition();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "de-DE";
    const before = body.trim() ? `${body.trim()} ` : "";
    recognition.onresult = (event) => {
      // Immer alle Teile zusammensetzen, sonst geht nach einer Sprechpause der Anfang verloren.
      onText(before + Array.from(event.results, (part) => part[0].transcript).join(""));
    };
    recognition.onerror = () => {
      setActive(false);
      onHint("Das Mikrofon ist nicht verfügbar.");
    };
    recognition.onend = () => setActive(false);
    recognitionRef.current = recognition;
    onHint("");
    setActive(true);
    recognition.start();
  }, [active, body, onHint, onText]);

  return { active, toggle };
}

export function NewTaskPromptBox({
  draft,
  onPatch,
  attachment,
  onAttachmentChange,
  onSubmitShortcut,
  promptStudio,
}: NewTaskPromptBoxProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [improving, setImproving] = useState(false);
  const [hint, setHint] = useState("");
  const setBody = useCallback((body: string) => onPatch({ body }), [onPatch]);
  const dictation = useDictation(draft.body, setBody, setHint);

  // Vorlage aus dem Prompt Studio unter den vorhandenen Text setzen
  const bodyRef = useRef(draft.body);
  bodyRef.current = draft.body;
  useEffect(() => {
    const onApplied = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text?.trim();
      if (!text || bodyRef.current.includes(text)) return;
      setBody([bodyRef.current.trim(), text].filter(Boolean).join("\n\n"));
    };
    window.addEventListener("archon:sureprompt-applied", onApplied);
    return () => window.removeEventListener("archon:sureprompt-applied", onApplied);
  }, [setBody]);

  const improve = async () => {
    const prompt = draft.body.trim() || draft.title.trim();
    if (!prompt || improving) return;
    setImproving(true);
    setHint("");
    try {
      const res = await apiFetch<{ optimized_prompt?: string; content?: string }>("/api/prompts/optimize", {
        method: "POST",
        body: { prompt, agent_id: draft.assignee || undefined },
      });
      const improved = (res?.optimized_prompt || res?.content || "").trim();
      if (improved) setBody(improved);
      setHint(improved ? "Text verbessert" : "Es kam kein neuer Text zurück.");
    } catch {
      setHint("Text verbessern ist gerade nicht erreichbar.");
    } finally {
      setImproving(false);
    }
  };

  return (
    <div className="os-input rounded-[10px]! border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] shadow-[var(--ds-shadow-inset)] focus-within:border-[var(--ds-text-primary)]">
      <textarea
        id="ops-task-body"
        rows={6}
        value={draft.body}
        onChange={(e) => setBody(e.target.value)}
        onPaste={(e) => {
          const image = TASK_FIELDS_READY.attachment ? pastedImage(e) : null;
          if (!image) return;
          e.preventDefault();
          onAttachmentChange(image);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) onSubmitShortcut();
        }}
        placeholder="Zum Beispiel: Vergleiche drei Anbieter nach Preis, Funktionen und Datenschutz. Ergebnis als Tabelle mit kurzer Empfehlung."
        className="block w-full resize-y bg-transparent px-3 pt-3 pb-1 text-[14px]! leading-relaxed text-[var(--ds-text-primary)] outline-none placeholder:text-[var(--ds-text-muted)]"
      />

      {attachment && (
        <div className="mx-3 mb-1 flex items-center gap-2 text-xs text-[var(--ds-text-secondary)]">
          <Paperclip className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">{attachment.name}</span>
          <span className="shrink-0 text-[var(--ds-text-muted)]">{Math.ceil(attachment.size / 1024)} KB</span>
          <button type="button" aria-label="Anhang entfernen" onClick={() => onAttachmentChange(null)} className="cursor-pointer p-1">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
        {TASK_FIELDS_READY.attachment && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              hidden
              accept=".txt,.md,.pdf,.csv,.json,.png,.jpg,.jpeg,.py,.js,.html,.ts"
              onChange={(e) => {
                onAttachmentChange(e.target.files?.[0] ?? null);
                e.target.value = "";
              }}
            />
            <button type="button" onClick={() => fileInputRef.current?.click()} className={TOOL_CLASS}>
              <Paperclip className="h-4 w-4" />
              Anhang
            </button>
          </>
        )}
        <button
          type="button"
          onClick={dictation.toggle}
          aria-pressed={dictation.active}
          className={cn(TOOL_CLASS, dictation.active && "bg-[var(--ds-bg-subtle)] font-semibold")}
        >
          <Mic className="h-4 w-4" />
          {dictation.active ? "Diktat beenden" : "Diktat"}
        </button>
        {promptStudio && (
          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openSurePromptsModal" } }))
            }
            className={TOOL_CLASS}
          >
            <Layers className="h-4 w-4" />
            Vorlagen
          </button>
        )}
        <span role="status" className="ml-auto text-xs text-[var(--ds-text-muted)]">
          {hint}
        </span>
        <button
          type="button"
          onClick={() => void improve()}
          disabled={improving || !(draft.body.trim() || draft.title.trim())}
          className={cn(TOOL_CLASS, "font-semibold")}
        >
          <Sparkles className="h-4 w-4" />
          {improving ? "Wird verbessert …" : "Text verbessern"}
        </button>
      </div>
    </div>
  );
}
