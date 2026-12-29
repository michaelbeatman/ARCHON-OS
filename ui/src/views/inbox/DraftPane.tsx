import { useState } from "react";
import { Clock, RotateCcw, Save, Send } from "lucide-react";
import { ActionMenu, Button, Fold, Hint, Input, Pane, Textarea } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { longWhen, toMillis } from "@/lib/messageTime";
import { goTo } from "@/lib/navigate";
import { TaskField } from "@/views/operations/NewTaskParts";
import type { EmailDraft } from "./model";

const SEND_TIMEOUT_MS = 60_000;
const SNOOZE: ReadonlyArray<[number, string]> = [
  [1, "In einer Stunde"],
  [4, "In vier Stunden"],
  [24, "Morgen"],
  [72, "In drei Tagen"],
];

/** Der Server nimmt den Namen fürs Protokoll; wer freigibt, liest er aus der Anmeldung. */
function actor(): string {
  const w = window as unknown as { authManager?: { currentUser?: { username?: string } }; archonCurrentUser?: { username?: string } };
  return w.authManager?.currentUser?.username || w.archonCurrentUser?.username || "admin";
}

/** E-Mail-Entwurf prüfen, ändern, neu schreiben lassen und senden. */
export function DraftPane({ draft, writer, onChanged }: { draft: EmailDraft; writer: string; onChanged: (notice: string) => Promise<void> }) {
  const [recipient, setRecipient] = useState(draft.recipient);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body_text);
  const [wish, setWish] = useState("");
  const [discarding, setDiscarding] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const writing = draft.status === "generating";
  const open = draft.status === "pending" || draft.status === "snoozed";
  const changed = recipient !== draft.recipient || subject !== draft.subject || body !== draft.body_text;
  const complete = Boolean(recipient.trim() && subject.trim() && body.trim());
  const locked = Boolean(busy) || writing || !open;

  const call = (suffix: string, payload: Record<string, unknown>, method: "POST" | "PUT" = "POST") =>
    apiFetch<{ message?: string }>(`/api/operations/email-drafts/${encodeURIComponent(draft.draft_id)}${suffix}`, { method, body: payload, timeoutMs: SEND_TIMEOUT_MS });
  const save = () => call("", { recipient, subject, body_text: body, updated_by: actor() }, "PUT");

  const run = async (label: string, work: () => Promise<{ message?: string }>, notice: string) => {
    setBusy(label);
    setError("");
    try {
      const result = await work();
      await onChanged(result.message || notice);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <Pane className="flex h-full min-h-[480px] flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-3.5 overflow-y-auto p-5">
        {writing ? <Hint>{writer} schreibt den Text gerade neu. Dein Wunsch: „{draft.feedback_text}“</Hint> : null}
        {draft.feedback_text?.startsWith("Fehler:") ? <Hint tone="warn">Die neue Fassung ist nicht entstanden, der alte Text steht noch hier. {draft.feedback_text.slice(7)}</Hint> : null}
        {draft.status === "snoozed" ? <Hint icon={<Clock />}>Zurückgestellt bis {longWhen(toMillis(draft.snooze_until))}.</Hint> : null}
        {draft.status === "approved" ? <Hint tone="ok">Freigegeben {longWhen(toMillis(draft.approved_at))}{draft.approved_by ? ` von ${draft.approved_by}` : ""}.</Hint> : null}
        {draft.status === "rejected" ? <Hint>Verworfen {longWhen(toMillis(draft.rejected_at))}. Grund: {draft.rejection_reason || "keiner angegeben"}</Hint> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <TaskField label="An" htmlFor="draft-recipient">
            <Input id="draft-recipient" type="email" value={recipient} disabled={locked} onChange={(e) => setRecipient(e.target.value)} />
          </TaskField>
          <TaskField label="Absender" htmlFor="draft-sender">
            <Input id="draft-sender" value={draft.sender} readOnly className="bg-[var(--ds-bg-subtle)]!" />
          </TaskField>
        </div>
        <TaskField label="Betreff" htmlFor="draft-subject">
          <Input id="draft-subject" value={subject} disabled={locked} onChange={(e) => setSubject(e.target.value)} />
        </TaskField>
        <TaskField label="Text" htmlFor="draft-body">
          <Textarea id="draft-body" rows={12} value={body} disabled={locked} onChange={(e) => setBody(e.target.value)} className="text-[14px]! leading-relaxed" />
        </TaskField>
        {open ? (
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (!wish.trim()) return;
              void run(
                "rewrite",
                async () => {
                  if (changed) await save();
                  return call("/regenerate", { feedback: wish.trim(), user_id: actor() });
                },
                "Der Text wird neu geschrieben.",
              );
            }}
          >
            <span className="min-w-[220px] flex-1">
              <Input value={wish} disabled={locked} onChange={(e) => setWish(e.target.value)} placeholder={`Was soll ${writer.split(" ")[0]} ändern?`} aria-label="Änderungswunsch" />
            </span>
            <Button type="submit" disabled={locked || !wish.trim()}>
              <RotateCcw className="h-4 w-4" />
              Neu schreiben lassen
            </Button>
          </form>
        ) : null}
        <Fold label="Prüfpfad">
          <dl className="grid gap-x-6 gap-y-1.5 text-xs sm:grid-cols-[max-content_minmax(0,1fr)]">
            {[
              ["Geschrieben von", writer],
              ["Erstellt", longWhen(toMillis(draft.created_at))],
              ["Zuletzt geändert", longWhen(toMillis(draft.updated_at))],
              ["Prüfsumme", draft.audit_hash || "entsteht beim ersten Speichern oder Senden"],
            ].map(([label, value]) => (
              <div key={label} className="contents">
                <dt className="text-[var(--ds-text-muted)]">{label}</dt>
                <dd className="break-all select-text">{value}</dd>
              </div>
            ))}
          </dl>
          {draft.source_task_id ? (
            <Button size="xs" className="mt-2!" onClick={() => goTo(`/app/operations?tab=kanban&task=${encodeURIComponent(draft.source_task_id ?? "")}`)}>
              Zur Aufgabe
            </Button>
          ) : null}
        </Fold>
      </div>

      {open || writing ? (
        <div className="shrink-0 space-y-2 border-t border-[var(--ds-border)] px-4 py-3">
          {error ? <Hint tone="bad">{error}</Hint> : null}
          {discarding ? (
            <form
              className="flex flex-wrap items-center gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void run("discard", () => call("/reject", { reason: reason.trim() || "Vom Operator manuell verworfen", user_id: actor() }), "Entwurf verworfen.");
              }}
            >
              <span className="min-w-[200px] flex-1">
                <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Grund, zum Beispiel veraltet oder falscher Empfänger" aria-label="Grund" />
              </span>
              <Button variant="ghost" onClick={() => setDiscarding(false)}>
                Abbrechen
              </Button>
              <Button type="submit" variant="danger" disabled={Boolean(busy)}>
                Endgültig verwerfen
              </Button>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setDiscarding(true)}>
                Verwerfen
              </Button>
              <ActionMenu
                align="start"
                className="[&_.os-action-menu-panel]:top-auto [&_.os-action-menu-panel]:bottom-full [&_.os-action-menu-panel]:mb-1"
                trigger={
                  <Button disabled={locked}>
                    <Clock className="h-4 w-4" />
                    Später erinnern
                  </Button>
                }
                items={SNOOZE.map(([hours, label]) => ({
                  label,
                  onClick: () => void run("snooze", () => call("/snooze", { hours, user_id: actor() }), "Entwurf zurückgestellt."),
                }))}
              />
              <span className="ml-auto flex gap-2">
                <Button disabled={locked || !changed || !complete} onClick={() => void run("save", save, "Gespeichert.")}>
                  <Save className="h-4 w-4" />
                  Speichern
                </Button>
                <Button
                  variant="primary"
                  disabled={locked || !complete}
                  onClick={() =>
                    void run(
                      "send",
                      async () => {
                        if (changed) await save();
                        return call("/approve", { approver_id: actor() });
                      },
                      "Gesendet.",
                    )
                  }
                >
                  <Send className="h-4 w-4" />
                  {busy === "send" ? "Wird gesendet …" : "Freigeben und senden"}
                </Button>
              </span>
            </div>
          )}
        </div>
      ) : null}
    </Pane>
  );
}
