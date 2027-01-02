/**
 * Zentraler Bestätigungs- und Eingabe-Dialog statt nativer `window.confirm()` /
 * `window.prompt()`-Boxen.
 *
 * `confirmAction()` / `promptAction()` können aus jeder Komponente (und aus
 * async-Handlern) aufgerufen werden. `<ConfirmHost />` wird einmal in App.tsx
 * gemountet und zeigt den passenden Dialog.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "./Button";
import { ConfirmDialog } from "./ConfirmDialog";
import { Input } from "./Input";
import { Modal } from "./Modal";

export interface ConfirmOptions {
  title: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
}

export interface PromptOptions {
  title: ReactNode;
  description?: ReactNode;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  inputType?: "text" | "date" | "number";
}

interface PendingConfirm extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

interface PendingPrompt extends PromptOptions {
  resolve: (value: string | null) => void;
}

let pendingConfirm: PendingConfirm | null = null;
let pendingPrompt: PendingPrompt | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

/** Wie `window.confirm`, aber als gestalteter, barrierefreier Dialog. */
export function confirmAction(options: ConfirmOptions | string): Promise<boolean> {
  const opts: ConfirmOptions = typeof options === "string" ? { title: options } : options;
  // Zweite Anfrage während einer offenen: die alte gilt als abgebrochen.
  pendingConfirm?.resolve(false);
  return new Promise<boolean>((resolve) => {
    pendingConfirm = { ...opts, resolve };
    emit();
  });
}

/** Wie `window.prompt`, aber als gestalteter Dialog. Liefert `null` bei Abbruch. */
export function promptAction(options: PromptOptions): Promise<string | null> {
  pendingPrompt?.resolve(null);
  return new Promise<string | null>((resolve) => {
    pendingPrompt = { ...options, resolve };
    emit();
  });
}

function PromptDialog({ request, onDone }: { request: PendingPrompt; onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(request.defaultValue ?? "");
  const inputRef = useRef<HTMLInputElement | null>(null);
  const label = typeof request.title === "string" ? request.title : "Eingabe";
  return (
    <Modal
      open
      onClose={() => onDone(null)}
      size="sm"
      title={request.title}
      footer={
        <>
          <Button variant="secondary" size="sm" onClick={() => onDone(null)}>
            {request.cancelLabel ?? "Abbrechen"}
          </Button>
          <Button variant="primary" size="sm" onClick={() => onDone(value)}>
            {request.confirmLabel ?? "Übernehmen"}
          </Button>
        </>
      }
    >
      <form
        className="space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          onDone(value);
        }}
      >
        {request.description ? (
          <p className="text-xs leading-relaxed text-[var(--ds-text-secondary)]">{request.description}</p>
        ) : null}
        <Input
          ref={inputRef}
          autoFocus
          type={request.inputType ?? "text"}
          value={value}
          placeholder={request.placeholder}
          aria-label={label}
          onChange={(event) => setValue(event.target.value)}
        />
        <button type="submit" className="sr-only" tabIndex={-1}>
          {request.confirmLabel ?? "Übernehmen"}
        </button>
      </form>
    </Modal>
  );
}

/** Einmal in App.tsx mounten; rendert ConfirmDialog bzw. PromptDialog bei Bedarf. */
export function ConfirmHost() {
  const [confirm, setConfirm] = useState<PendingConfirm | null>(pendingConfirm);
  const [prompt, setPrompt] = useState<PendingPrompt | null>(pendingPrompt);

  useEffect(() => {
    const sync = () => {
      setConfirm(pendingConfirm);
      setPrompt(pendingPrompt);
    };
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const finishConfirm = (ok: boolean) => {
    const item = pendingConfirm;
    pendingConfirm = null;
    emit();
    item?.resolve(ok);
  };

  const finishPrompt = (value: string | null) => {
    const item = pendingPrompt;
    pendingPrompt = null;
    emit();
    item?.resolve(value);
  };

  return (
    <>
      <ConfirmDialog
        open={confirm !== null}
        onClose={() => finishConfirm(false)}
        onConfirm={() => finishConfirm(true)}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.confirmLabel}
        cancelLabel={confirm?.cancelLabel}
        tone={confirm?.tone}
      />
      {prompt ? <PromptDialog key={String(prompt.title)} request={prompt} onDone={finishPrompt} /> : null}
    </>
  );
}
