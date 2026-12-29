import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Copy, Expand, FileText } from "lucide-react";
import { Button, MarkdownView, Modal, Pane, Tabs } from "@/components/ui";
import { copyForWord } from "@/lib/copyForWord";
import { copyToClipboard } from "./shared";

/** Kopfdaten der Datei gehören in den Quelltext, nicht in die Leseansicht. */
const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;

export type TextMode = "rendered" | "raw";

export function TextModeTabs({ value, onChange }: { value: TextMode; onChange: (mode: TextMode) => void }) {
  return (
    <Tabs
      aria-label="Darstellung"
      items={[
        { id: "rendered", label: "Formatiert" },
        { id: "raw", label: "Quelltext" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}

/** Text einer Datei, formatiert oder als Quelltext. */
export function TextBody({ text, mode, bodyRef }: { text: string; mode: TextMode; bodyRef?: RefObject<HTMLDivElement | null> }) {
  return (
    <div ref={bodyRef} className="mx-auto max-w-[860px] select-text">
      {!text ? (
        <p className="text-[13px] text-[var(--ds-text-muted)]">Die Datei ist leer.</p>
      ) : mode === "rendered" ? (
        <MarkdownView text={text.replace(FRONT_MATTER, "")} />
      ) : (
        <pre className="font-mono text-[12.5px] leading-relaxed break-words whitespace-pre-wrap">{text}</pre>
      )}
    </div>
  );
}

/** „Kopieren“ und „Für Word kopieren“ mit kurzer Rückmeldung am Knopf. */
export function CopyButtons({ text, bodyRef }: { text: string; bodyRef: RefObject<HTMLDivElement | null> }) {
  const [done, setDone] = useState<"plain" | "word" | "failed" | null>(null);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const flash = (state: "plain" | "word" | "failed") => {
    setDone(state);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDone(null), 1600);
  };
  return (
    <>
      <Button disabled={!text} onClick={() => void copyToClipboard(text).then((ok) => flash(ok ? "plain" : "failed"))}>
        <Copy className="h-4 w-4" />
        {done === "plain" ? "Kopiert" : "Kopieren"}
      </Button>
      <Button
        disabled={!text}
        title="Kopiert mit Überschriften, Listen und Tabellen"
        onClick={() => void copyForWord(bodyRef.current).then((ok) => flash(ok ? "word" : "failed"))}
      >
        <FileText className="h-4 w-4" />
        {done === "word" ? "Kopiert" : done === "failed" ? "Ging nicht" : "Für Word kopieren"}
      </Button>
    </>
  );
}

/** Rechte Seite: Titel mit Angaben, Inhalt, Leiste mit Aktionen. „Groß“ zeigt denselben Inhalt im Fenster. */
export function Reader({
  title,
  meta,
  actions,
  footer,
  large,
  children,
}: {
  title: string;
  meta?: ReactNode;
  actions?: ReactNode;
  footer?: ReactNode;
  /** Inhalt der Großansicht; ohne Angabe kein Knopf. */
  large?: () => ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Pane className="flex h-full min-h-[380px] flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--ds-border)] px-4 py-3">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold">{title}</h2>
          {meta ? <div className="truncate text-xs text-[var(--ds-text-muted)]">{meta}</div> : null}
        </div>
        {actions}
        {large ? (
          <Button size="icon" onClick={() => setOpen(true)} title="Groß ansehen" aria-label="Groß ansehen">
            <Expand className="h-4 w-4 shrink-0" />
          </Button>
        ) : null}
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-5">{children}</div>
      {footer ? <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">{footer}</div> : null}
      {large ? (
        <Modal open={open} onClose={() => setOpen(false)} title={title} size="2xl">
          {large()}
        </Modal>
      ) : null}
    </Pane>
  );
}
