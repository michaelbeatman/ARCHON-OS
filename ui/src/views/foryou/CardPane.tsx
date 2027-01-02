import { plainOutput } from "@/lib/plainOutput";
import { useState, type ReactNode } from "react";
import { Check, SquareKanban } from "lucide-react";
import { Button, Chip, Hint, Pane } from "@/components/ui";
import { decideForYou, dismissForYou, retryForYou, type AttentionItem, type ForYouItem } from "@/lib/api/forYou";
import { HarnessChanges } from "@/views/workflows/HarnessChanges";
import { decisionProof } from "@/lib/api/decisionProof";
import { longWhen, toMillis } from "@/lib/messageTime";
import { errorText } from "./errorText";

export function Facts({ entries }: { entries: ReadonlyArray<readonly [string, ReactNode]> }) {
  const shown = entries.filter(([, value]) => value);
  if (!shown.length) return null;
  return (
    <dl className="grid gap-x-6 gap-y-2.5 text-[13.5px] sm:grid-cols-[max-content_1fr]">
      {shown.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[var(--ds-text-muted)]">{label}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Frame({ chip, title, lead, footer, children }: { chip: string; title: string; lead: string; footer: ReactNode; children?: ReactNode }) {
  return (
    <Pane className="flex h-full min-h-[380px] flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <div>
          <Chip>{chip}</Chip>
          <h2 className="mt-2 text-lg font-semibold break-words">{title}</h2>
          <p className="text-[13.5px] text-[var(--ds-text-muted)]">{lead}</p>
        </div>
        {children}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">{footer}</div>
    </Pane>
  );
}

/** Karte mit offener Entscheidung, die nicht zu einem Ablauf gehört. */
export function CardPane({ item, nameOf, onOpen, onDone }: { item: ForYouItem; nameOf: (id: string) => string; onOpen: (id: string) => void; onDone: (notice: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError("");
    try {
      const passkeyProofToken =
        decision === "approve" && item.requires_passkey && item.decision_typ && item.ref_id
          ? await decisionProof(item.decision_typ, item.ref_id, item.id, item.content_hash)
          : null;
      await decideForYou(item.id, decision, { contentHash: item.content_hash, passkeyProofToken });
      onDone(decision === "approve" ? "Freigegeben." : "Abgelehnt.");
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };
  return (
    <Frame
      chip="Aufgabe"
      title={item.title}
      lead={item.instruction}
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpen(item.id)}>
            <SquareKanban className="h-4 w-4" />
            Im Kanban öffnen
          </Button>
          {item.decision_typ ? (
            <span className="ml-auto flex gap-2">
              <Button variant="ghost" disabled={busy} onClick={() => void decide("reject")}>
                Ablehnen
              </Button>
              <Button variant="primary" disabled={busy} onClick={() => void decide("approve")}>
                <Check className="h-4 w-4" />
                Freigeben
              </Button>
            </span>
          ) : null}
        </>
      }
    >
      <Facts
        entries={[
          ["Angefragt von", item.who ? nameOf(item.who) : ""],
          ["Wo", item.where],
          ["Kosten", item.cost],
          ["Rückgängig", item.reversible],
          ["Seit", longWhen(toMillis(item.created_at))],
        ]}
      />
      {item.exact_text ? (
        <pre className={`rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-[13px] leading-relaxed whitespace-pre-wrap break-words ${item.exact_is_code ? "font-mono" : "font-sans"}`}>{item.exact_text}</pre>
      ) : null}
      {error ? <Hint tone="bad">{error}</Hint> : null}
    </Frame>
  );
}

/** Aufgabe, die hängt oder geprüft werden will. Entschieden wird auf der Karte im Kanban. */
/** Wegräumen mit ehrlicher Fehlermeldung, falls es nicht klappt. */
function DismissButton({ id, label, done, onDone, send = dismissForYou }: { id: string; label: string; done: string; onDone: (text: string) => void; send?: (id: string) => Promise<unknown> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dismiss = async () => {
    setBusy(true);
    setError("");
    try {
      await send(id);
      onDone(done);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };
  return (
    <>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      <Button variant="secondary" disabled={busy} onClick={() => void dismiss()}>
        {label}
      </Button>
    </>
  );
}

/** Fertiges Ergebnis eines Agenten-Programms: erst ansehen, dann übernehmen. */
export function ChangesPane({ item, onDone }: { item: ForYouItem; onDone: (text: string) => void }) {
  return (
    <Frame
      chip="Ergebnis"
      title={item.topic || item.title}
      lead={item.instruction}
      footer={
        <span className="ml-auto">
          <DismissButton id={item.id} label="Nicht übernehmen" done="Aus den Freigaben genommen. Du findest das Ergebnis weiter unter Workflows, Läufe." onDone={onDone} />
        </span>
      }
    >
      <HarnessChanges runId={item.run_id} nodeId={item.node_id} onApplied={() => onDone("Änderungen übernommen.")} />
    </Frame>
  );
}

export function AttentionPane({ entry, nameOf, onOpen, onDone }: { entry: AttentionItem; nameOf: (id: string) => string; onOpen: (id: string) => void; onDone: (text: string) => void }) {
  return (
    <Frame
      chip={entry.kind === "agent_question" ? "Rückfrage" : "Aufgabe"}
      title={entry.title}
      lead={entry.reason}
      footer={
        <span className="ml-auto flex items-center gap-2">
          {entry.dismissable ? (
            <>
              <DismissButton id={entry.task_id || entry.id} label="Erledigt" done="Meldung weggeräumt." onDone={onDone} />
              <DismissButton id={entry.task_id || entry.id} label="Erneut starten" done="Neu angelegt. Bitte unten freigeben." send={retryForYou} onDone={onDone} />
            </>
          ) : null}
          <Button variant="primary" onClick={() => onOpen(entry.task_id || entry.id)}>
            <SquareKanban className="h-4 w-4" />
            Im Kanban öffnen
          </Button>
        </span>
      }
    >
      <Facts
        entries={[
          ["Zuständig", entry.agent ? nameOf(entry.agent) : ""],
          ["Seit", longWhen(toMillis(entry.created_at))],
        ]}
      />
      {entry.detail ? <p className="rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">{plainOutput(entry.detail)}</p> : null}
    </Frame>
  );
}
