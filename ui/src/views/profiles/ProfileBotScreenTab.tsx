import { useRef, useState } from "react";
import { ChevronDown, Expand, Hand, Info, OctagonX, Play, RefreshCw, Send } from "lucide-react";
import { ActionMenu, Button, Chip, Hint, Input, Pane } from "@/components/ui";
import { FIELD_CLASS, TaskField, TaskSelect } from "@/views/operations/NewTaskParts";
import { PRIORITY_OPTIONS } from "@/views/operations/shared";
import { ErrorBanner } from "@/views/profiles/Feedback";
import { ProfilePbDPanel } from "@/views/profiles/ProfilePbDPanel";
import { useBotScreen } from "@/views/profiles/useBotScreen";
import type { TFn } from "@/views/profiles/shared";

function InstructionForm({ profileId, bot }: { profileId: string; bot: ReturnType<typeof useBotScreen> }) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [priority, setPriority] = useState("0");
  const [more, setMore] = useState(false);
  const send = () =>
    void bot.sendInstruction(profileId, text, title || undefined, Number(priority)).then((ok) => {
      if (ok) setText("");
    });
  return (
    <section className="space-y-2.5 border-t border-[var(--ds-border)] pt-4" aria-label="Anweisung geben">
      <h2 className="text-[14px] font-semibold">Oder eine Anweisung geben</h2>
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          aria-label="Anweisung"
          placeholder="Was soll der Agent dort tun?"
          disabled={bot.busy}
          className={`${FIELD_CLASS} h-auto! min-h-[60px] flex-1 resize-y py-2!`}
        />
        <Button variant="primary" disabled={bot.busy || !text.trim()} onClick={send}>
          <Send className="h-4 w-4" />
          Senden
        </Button>
      </div>
      <button type="button" onClick={() => setMore((v) => !v)} className="flex cursor-pointer items-center gap-1 text-[13px] text-[var(--ds-text-muted)]">
        <ChevronDown className={more ? "h-3.5 w-3.5 rotate-180" : "h-3.5 w-3.5"} />
        Titel und Dringlichkeit
      </button>
      {more ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <TaskField label="Titel" htmlFor="bot-title">
            <input id="bot-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Optional" className={FIELD_CLASS} />
          </TaskField>
          <TaskSelect id="bot-priority" label="Dringlichkeit" value={priority} options={PRIORITY_OPTIONS} onChange={setPriority} />
        </div>
      ) : null}
      {bot.taskError ? <Hint tone="bad">{bot.taskError}</Hint> : null}
      {bot.taskNotice ? <Hint tone="ok">{bot.taskNotice}</Hint> : null}
      <p className="text-xs text-[var(--ds-text-muted)]">Daraus wird eine Aufgabe, die zuerst auf deine Freigabe wartet.</p>
    </section>
  );
}

/**
 * Reiter „BotScreen“: links der Bildschirm, rechts vormachen oder anweisen.
 *
 * Solange keine Steuerung angeschlossen ist, meldet der Server `active:false`; die
 * Fläche sagt das offen und Klicks kommen als simuliert zurück. „Agent-Autorisierung“
 * und „A11y“ sperren nur diese Ansicht, der Server kennt dafür keinen Schalter.
 */
export function ProfileBotScreenTab({ profileId, t }: { profileId: string | null; t: TFn }) {
  const bot = useBotScreen();
  const [url, setUrl] = useState("");
  const [reason, setReason] = useState("");
  const [asking, setAsking] = useState(false);
  const [keys, setKeys] = useState("");
  const [authorized, setAuthorized] = useState(true);
  const [a11y, setA11y] = useState(false);
  const surfaceRef = useRef<HTMLDivElement | null>(null);

  if (!profileId) return null;
  const state = bot.state;
  const live = state?.active === true;

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await surfaceRef.current?.requestFullscreen();
    } catch {
      /* Vollbild ist nur Komfort */
    }
  };

  return (
    <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <section className="flex min-h-[380px] flex-col gap-3" aria-label="Bildschirm">
        <div ref={surfaceRef} className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)]">
          <div className="flex items-center gap-1.5 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-1.5">
            <Button variant="ghost" size="icon" title="Aktualisieren" aria-label="Aktualisieren" disabled={bot.loading} onClick={() => void bot.load()}>
              <RefreshCw className="h-4 w-4 shrink-0" />
            </Button>
            <div className="min-w-0 flex-1">
              <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={state?.currentUrl ?? "Adresse für die Übernahme, zum Beispiel https://…"} aria-label="Adresse" />
            </div>
            <ActionMenu
              trigger={<Button variant="ghost">Schalter</Button>}
              items={[
                { label: `Agent-Autorisierung: ${authorized ? "an" : "aus"}`, onClick: () => setAuthorized((v) => !v) },
                { label: `A11y-Beobachtung: ${a11y ? "an" : "aus"}`, onClick: () => setA11y((v) => !v) },
              ]}
            />
            <Button variant="ghost" size="icon" title="Vollbild" aria-label="Vollbild" onClick={() => void toggleFullscreen()}>
              <Expand className="h-4 w-4 shrink-0" />
            </Button>
          </div>
          <button
            type="button"
            disabled={bot.busy || !authorized}
            onClick={() => void bot.interact("click", 400, 300)}
            className="flex min-h-[200px] flex-1 cursor-pointer flex-col items-center justify-center gap-1.5 p-6 text-center disabled:cursor-not-allowed"
          >
            <span className="flex flex-wrap items-center justify-center gap-1.5">
              <Chip tone={live ? "ok" : "warn"}>{live ? "Bildschirm verbunden" : "Noch kein Bildschirm angeschlossen"}</Chip>
              {state?.simulated ? <Chip>simuliert</Chip> : null}
              {state?.takeoverRequested ? <Chip tone="warn">Übernahme angefordert</Chip> : null}
              {state?.aborted ? <Chip tone="bad">Not-Aus ist aktiv</Chip> : null}
            </span>
            <span className="max-w-md text-[13px] leading-relaxed text-[var(--ds-text-muted)]">
              {!authorized
                ? "Die Agent-Autorisierung ist aus. Klicks und Tasten sind gesperrt."
                : live
                  ? (state?.agentName ?? "")
                  : "Du kannst schon vormachen und Anweisungen geben. Klicks auf diese Fläche werden nur nachgespielt, bis die echte Steuerung angeschlossen ist."}
            </span>
            {state?.takeoverReason ? <span className="text-[13px]">Grund: {state.takeoverReason}</span> : null}
          </button>
          <div className="flex items-center gap-1.5 border-t border-[var(--ds-border)] p-2">
            <div className="min-w-0 flex-1">
              <Input value={keys} onChange={(e) => setKeys(e.target.value)} placeholder="Taste oder Text senden" aria-label="Taste oder Text" disabled={!authorized} />
            </div>
            <Button disabled={!authorized || bot.busy || !keys.trim()} onClick={() => void bot.interact("key", undefined, undefined, keys.trim()).then(() => setKeys(""))}>
              Tippen
            </Button>
          </div>
        </div>
        {bot.error ? <ErrorBanner error={bot.error} t={t} title="Das ging nicht" onDismiss={bot.clearError} /> : null}
        {bot.notice ? <Hint icon={<Info />}>{bot.notice}</Hint> : null}
        {asking ? (
          <Pane className="flex flex-wrap items-center gap-2 p-3">
            <div className="min-w-[200px] flex-1">
              <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Warum übernimmst du? Zum Beispiel: Captcha" aria-label="Grund der Übernahme" />
            </div>
            <Button
              variant="primary"
              disabled={bot.busy || !reason.trim()}
              onClick={() => {
                void bot.requestTakeover(reason, url, profileId);
                setAsking(false);
              }}
            >
              Übernehmen
            </Button>
            <Button variant="ghost" onClick={() => setAsking(false)}>
              Abbrechen
            </Button>
          </Pane>
        ) : null}
        <div className="flex flex-wrap gap-2 pb-1">
          <Button disabled={bot.busy} onClick={() => setAsking(true)}>
            <Hand className="h-4 w-4" />
            Selbst übernehmen
          </Button>
          <Button disabled={bot.busy || !state?.takeoverRequested} onClick={() => void bot.resume()}>
            <Play className="h-4 w-4" />
            Agent fortsetzen
          </Button>
          <span className="ml-auto">
            <Button variant="danger" disabled={bot.busy} onClick={() => void bot.abort()}>
              <OctagonX className="h-4 w-4" />
              Not-Aus
            </Button>
          </span>
        </div>
      </section>
      <div className="min-h-0 space-y-4 lg:overflow-y-auto lg:pr-1">
        <ProfilePbDPanel profileId={profileId} t={t} />
        <InstructionForm profileId={profileId} bot={bot} />
      </div>
    </div>
  );
}
