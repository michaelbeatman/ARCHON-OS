/** Schreibfeld am Fuß des Aufgabenfensters: kommentieren oder gleich nachbessern lassen. */

import { useCallback, useEffect, useRef, useState } from "react";
import { Layers, Mic, Paperclip, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { openDialog } from "@/lib/navigate";
import { useDictation } from "@/lib/useDictation";
import { uploadAttachment } from "@/views/operations/NewTaskModal";
import { TOOL_CLASS } from "@/views/operations/NewTaskPromptBox";

export interface TaskComposerProps {
  name: string;
  busy: boolean;
  canRework: boolean;
  /** Vorbelegung, wenn ein Ergebnis korrigiert werden soll. */
  focusSignal: number;
  onComment: (text: string) => Promise<boolean>;
  onRework: (text: string) => Promise<boolean>;
}

export function TaskComposer({ name, busy, canRework, focusSignal, onComment, onRework }: TaskComposerProps) {
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useDictation(text, setText, setHint);

  useEffect(() => {
    if (focusSignal) areaRef.current?.focus();
  }, [focusSignal]);

  useEffect(() => {
    const onApplied = (event: Event) => {
      const applied = (event as CustomEvent<{ text?: string }>).detail?.text?.trim();
      if (applied) setText((prev) => (prev.includes(applied) ? prev : [prev.trim(), applied].filter(Boolean).join("\n\n")));
    };
    window.addEventListener("archon:sureprompt-applied", onApplied);
    return () => window.removeEventListener("archon:sureprompt-applied", onApplied);
  }, []);

  const attach = useCallback(async (file: File | undefined) => {
    if (!file) return;
    setHint(`${file.name} wird hochgeladen …`);
    try {
      const path = await uploadAttachment(file);
      setText((prev) => `${prev.trim()}\n\nAnhang: ${path}`.trim());
      setHint("Anhang angefügt");
    } catch {
      setHint("Der Anhang konnte nicht hochgeladen werden.");
    }
  }, []);

  const send = async (action: (value: string) => Promise<boolean>) => {
    const value = text.trim();
    if (value && (await action(value))) setText("");
  };

  return (
    <div className="os-input rounded-[12px]! border border-[var(--ds-border-strong)] bg-[var(--ds-bg-surface)] focus-within:border-[var(--ds-text-primary)]">
      <textarea
        ref={areaRef}
        rows={2}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send(onComment);
        }}
        placeholder={`Schreib ${name} etwas: Frage, Hinweis oder Korrektur`}
        style={{ outline: "none", boxShadow: "none" }}
        className="block w-full resize-none bg-transparent px-3.5 pt-3 pb-1 text-[14px]! leading-relaxed text-[var(--ds-text-primary)] placeholder:text-[var(--ds-text-muted)]"
      />
      <div className="flex flex-wrap items-center gap-1 px-2 pb-2">
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(e) => {
            void attach(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <button type="button" title="Anhang" aria-label="Anhang" onClick={() => fileRef.current?.click()} className={TOOL_CLASS}>
          <Paperclip className="h-4 w-4" />
        </button>
        <button
          type="button"
          title="Diktat"
          aria-label="Diktat"
          aria-pressed={dictation.active}
          onClick={dictation.toggle}
          className={cn(TOOL_CLASS, dictation.active && "bg-[var(--ds-bg-subtle)] font-semibold")}
        >
          <Mic className="h-4 w-4" />
          {dictation.active ? "Beenden" : null}
        </button>
        <button type="button" onClick={() => openDialog("openSurePromptsModal")} className={cn(TOOL_CLASS, "font-semibold")}>
          <Layers className="h-4 w-4" />
          Prompt Studio
        </button>
        <span role="status" className="min-w-0 flex-1 truncate px-1 text-xs text-[var(--ds-text-muted)]">
          {hint}
        </span>
        <Button size="sm" disabled={busy || !text.trim()} onClick={() => void send(onComment)}>
          Nur kommentieren
        </Button>
        {canRework ? (
          <Button
            size="sm"
            disabled={busy || !text.trim()}
            onClick={() => void send(onRework)}
            title="Deine Anweisung kommt in den Auftrag, und die Aufgabe startet neu"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Senden und nachbessern lassen
          </Button>
        ) : null}
      </div>
    </div>
  );
}
