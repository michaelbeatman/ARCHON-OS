import { useEffect, useState } from "react";
import { Check, Copy, ListPlus, MessageSquare, PenLine, Pin, ShieldAlert, ShieldCheck, ShieldQuestion } from "lucide-react";
import { Button, Chip, Hint, Input, Pane, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen } from "@/lib/messageTime";
import { goTo, openDialog } from "@/lib/navigate";
import { CHANNEL_LABEL, MARKERS, isQuarantined, senderOf, titleOf, type EmailDraft, type Message } from "./model";
import type { MessagesController } from "./useMessages";

type Mode = "formatted" | "text" | "raw";

const REPLY_TIMEOUT_MS = 120_000;

export function MessagePane({
  message,
  members = [message],
  inbox,
  isDone,
  onDone,
  onDraft,
  onNotice,
  onError,
}: {
  message: Message;
  /** Zusammengefasste gleiche Meldungen, neueste zuerst. */
  members?: readonly Message[];
  inbox: MessagesController;
  isDone: boolean;
  onDone: () => void;
  onDraft: (draft: EmailDraft) => void;
  onNotice: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("formatted");
  const [fileText, setFileText] = useState("");
  const [asking, setAsking] = useState(false);
  const [wish, setWish] = useState("");
  const [busy, setBusy] = useState<"reply" | "trust" | null>(null);
  const inline = message.content || message.preview || "";

  useEffect(() => {
    if (inline || !message.path?.startsWith("/")) return;
    let alive = true;
    void apiFetch<{ content?: string }>(`/api/views/inbox/file?path=${encodeURIComponent(message.path)}`)
      .then((file) => alive && setFileText(file.content ?? ""))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [inline, message.path]);

  const text = inline || fileText;
  const sender = senderOf(message);
  const email = message.channel === "email";
  const quarantined = isQuarantined(message);
  const trusted = email && inbox.isTrusted(sender);
  const pinned = inbox.pins[message.key] === true;
  const color = inbox.colors[message.key];

  const copy = () =>
    navigator.clipboard
      .writeText(text)
      .then(() => onNotice("Text kopiert."))
      .catch(() => onError("Der Browser lässt das Kopieren hier nicht zu."));

  const toChat = () => {
    if (!text.trim()) return onError("Diese Nachricht hat keinen Text.");
    const content = [titleOf(message), `Von: ${sender}`, `Datum: ${longWhen(message.at)}`, message.path ? `Quelle: ${message.path}` : "", "", text].filter(Boolean).join("\n");
    try {
      sessionStorage.setItem("archon:inbox-analyze-pending", content);
    } catch {
      /* das Ereignis unten reicht, wenn der Chat schon offen ist */
    }
    window.dispatchEvent(new CustomEvent("archon:inbox-to-chat", { detail: { content } }));
    goTo("/app/operations?tab=chat");
  };

  const trust = async () => {
    setBusy("trust");
    try {
      await inbox.toggleTrust(sender);
      onNotice(trusted ? "Agenten lesen Mails dieses Absenders wieder geschützt." : "Absender ist jetzt vertraut.");
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const reply = async () => {
    setBusy("reply");
    try {
      const { draft } = await apiFetch<{ draft: EmailDraft }>("/api/operations/email-drafts/reply", {
        method: "POST",
        body: { message_id: message.id, wish: wish.trim() },
        timeoutMs: REPLY_TIMEOUT_MS,
      });
      await inbox.loadDrafts();
      onDraft(draft);
    } catch (e) {
      onError(`Der Entwurf ist nicht entstanden: ${e instanceof Error ? e.message : String(e)}`);
      setBusy(null);
    }
  };

  const modes = [
    { id: "formatted" as const, label: "Formatiert" },
    ...(message.html ? [{ id: "text" as const, label: "Nur Text" }] : []),
    { id: "raw" as const, label: "Rohdaten" },
  ];

  return (
    <Pane className="flex h-full min-h-[420px] flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-start gap-3 px-5 pt-4 pb-3">
        <div className="min-w-[200px] flex-1">
          <h2 className="text-lg font-semibold break-words">{titleOf(message)}</h2>
          <p className="text-xs break-words text-[var(--ds-text-muted)]">{[CHANNEL_LABEL[message.channel], sender, longWhen(message.at)].filter(Boolean).join(" · ")}</p>
        </div>
        <div className="flex items-center gap-1.5" role="group" aria-label="Farbmarker">
          {MARKERS.map((marker) => (
            <button
              key={marker.id}
              type="button"
              title={marker.label}
              aria-label={marker.label}
              aria-pressed={color === marker.id}
              onClick={() => inbox.setColors((prev) => ({ ...prev, [message.key]: color === marker.id ? "" : marker.id }))}
              style={{ background: marker.color }}
              className={cn("h-3 w-3 cursor-pointer rounded-full", color === marker.id ? "ring-2 ring-[var(--ds-text-primary)] ring-offset-2 ring-offset-[var(--ds-bg-surface)]" : "opacity-70 hover:opacity-100")}
            />
          ))}
        </div>
        <Tabs aria-label="Darstellung" items={modes} value={mode} onChange={setMode} />
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-5">
        {email && quarantined ? (
          <Hint tone="bad" icon={<ShieldAlert />}>
            Diese Mail steht in Quarantäne. Agenten bekommen sie nicht zu lesen.
            {message.security_flags?.length ? ` Auffällig: ${message.security_flags.join(", ")}.` : ""}
          </Hint>
        ) : null}
        {email ? (
          <Hint icon={trusted ? <ShieldCheck /> : <ShieldQuestion />} className="items-center">
            <span className="flex flex-wrap items-center gap-2">
              <span className="min-w-[180px] flex-1">{trusted ? "Du vertraust diesem Absender." : "Agenten lesen Mails dieses Absenders nur geschützt."}</span>
              <Button size="xs" disabled={busy !== null} onClick={() => void trust()}>
                {trusted ? "Nicht mehr vertrauen" : "Absender vertrauen"}
              </Button>
            </span>
          </Hint>
        ) : null}
        {members.length > 1 ? (
          <Hint>
            Diese Meldung kam {members.length}-mal: {members.slice(0, 6).map((m) => longWhen(m.at)).join("; ")}
            {members.length > 6 ? " und früher" : ""}.
          </Hint>
        ) : null}
        {message.ceo ? (
          <p className="flex gap-1.5">
            {message.ceo.priority ? <Chip>{message.ceo.priority}</Chip> : null}
            {message.ceo.status ? <Chip>{message.ceo.status}</Chip> : null}
          </p>
        ) : null}
        {mode === "raw" ? (
          <pre className="overflow-x-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap select-text">
            {JSON.stringify(message.ceo ?? message, null, 2)}
          </pre>
        ) : mode === "formatted" && message.html ? (
          <iframe title={titleOf(message)} sandbox="" srcDoc={message.html} className="h-[55vh] w-full rounded-[10px] border border-[var(--ds-border)] bg-white" />
        ) : (
          <p className="max-w-[760px] text-[14px] leading-relaxed break-words whitespace-pre-wrap select-text">{text || "Kein Inhalt vorhanden."}</p>
        )}
        {message.path && mode !== "raw" ? <p className="text-xs break-all text-[var(--ds-text-muted)]">Quelle: {message.path}</p> : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-[var(--ds-border)] px-4 py-3">
        {asking ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void reply();
            }}
          >
            <span className="min-w-[220px] flex-1">
              <Input autoFocus disabled={busy !== null} value={wish} onChange={(event) => setWish(event.target.value)} placeholder="Was soll drinstehen? Kann leer bleiben." aria-label="Wunsch für die Antwort" maxLength={2000} />
            </span>
            <Button variant="ghost" disabled={busy !== null} onClick={() => setAsking(false)}>
              Abbrechen
            </Button>
            <Button type="submit" variant="primary" disabled={busy !== null}>
              {busy === "reply" ? "Wird geschrieben …" : "Entwurf schreiben"}
            </Button>
          </form>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => openDialog("openNewTaskModal", { args: [titleOf(message), text] })}>
              <ListPlus className="h-4 w-4" />
              Aufgabe daraus
            </Button>
            <Button onClick={toChat}>
              <MessageSquare className="h-4 w-4" />
              Im Chat klären
            </Button>
            <Button size="icon" title="Text kopieren" aria-label="Text kopieren" disabled={!text} onClick={() => void copy()}>
              <Copy className="h-4 w-4 shrink-0" />
            </Button>
            <Button
              size="icon"
              title={pinned ? "Vom Schwarzen Brett nehmen" : "Ans Schwarze Brett heften"}
              aria-label="Schwarzes Brett"
              aria-pressed={pinned}
              onClick={() => inbox.setPins((prev) => ({ ...prev, [message.key]: !pinned }))}
            >
              <Pin className={cn("h-4 w-4 shrink-0", pinned && "fill-current")} />
            </Button>
            <span className="ml-auto flex gap-2">
              <Button onClick={onDone}>
                <Check className="h-4 w-4" />
                {isDone ? "Wieder öffnen" : "Erledigt"}
              </Button>
              {email && !quarantined ? (
                <Button variant="primary" onClick={() => setAsking(true)}>
                  <PenLine className="h-4 w-4" />
                  Antwort entwerfen lassen
                </Button>
              ) : null}
            </span>
          </div>
        )}
      </div>
    </Pane>
  );
}
