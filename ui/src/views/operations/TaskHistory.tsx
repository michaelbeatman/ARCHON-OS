/** Verlauf einer Aufgabe: Kommentare und Ereignisse in einer Liste, zwei Zeilen offen. */

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import type { KanbanComment, KanbanEvent } from "@/lib/api";
import { cn } from "@/lib/cn";
import { formatMoment, parseTimestamp } from "@/views/operations/format";

export const EVENT_TEXT: Record<string, string> = {
  created: "Aufgabe angelegt",
  task_edited: "Angaben geändert",
  bulk_assignee_changed: "Agent geändert",
  started: "Arbeit begonnen",
  completed: "Ergebnis geliefert",
  failed: "Lauf fehlgeschlagen",
  cancelled: "Abgebrochen",
  approval_granted: "Freigegeben",
  waiting_for_dependency: "Wartet auf eine andere Aufgabe",
  worker_timeout: "Zeit überschritten",
  zombie_reset: "Zurückgesetzt, weil sie hing",
};

const FIELD_TEXT: Record<string, string> = {
  title: "Titel",
  body: "Auftrag",
  assignee: "Agent",
  priority: "Priorität",
  model_override: "Modell",
};

const STATUS_TEXT: Record<string, string> = {
  todo: "Zu erledigen",
  ready: "Bereit",
  in_progress: "In Arbeit",
  review: "Prüfung",
  blocked: "Wartet auf dich",
  done: "Fertig",
  failed: "Fehlgeschlagen",
  archived: "Archiviert",
};

interface Entry {
  key: string;
  at: number;
  who: string;
  text: string;
  raw?: string;
}

function readPayload(payload: unknown): Record<string, unknown> {
  if (payload && typeof payload === "object") return payload as Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(String(payload ?? ""));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function eventEntry(event: KanbanEvent, index: number): Entry {
  const kind = String(event.kind ?? "");
  const data = readPayload(event.payload);
  let text = EVENT_TEXT[kind] ?? kind.replace(/_/g, " ");
  const to = String(data.to ?? data.status ?? data.new_status ?? "");
  if (/status/.test(kind) && to) text = `Status: ${STATUS_TEXT[to] ?? to}`;
  if (kind === "task_edited" && Array.isArray(data.fields)) {
    text = `Geändert: ${data.fields.map((f) => FIELD_TEXT[String(f)] ?? String(f)).join(", ")}`;
  }
  const reason = String(data.reason ?? data.summary ?? "").trim();
  if (reason) text = `${text}. ${reason}`;
  return {
    key: `e${index}`,
    at: parseTimestamp(event.created_at) ?? 0,
    who: "Archon",
    text,
    raw: `${kind} ${typeof event.payload === "string" ? event.payload : JSON.stringify(event.payload ?? {})}`,
  };
}

export function TaskHistory({ comments, events, agentName, approved = false }: { comments: readonly KanbanComment[]; events: readonly KanbanEvent[]; agentName: string; approved?: boolean }) {
  const [open, setOpen] = useState(false);
  const entries = useMemo(() => {
    const list: Entry[] = [
      ...comments.map((c, i) => ({
        key: `c${i}`,
        at: parseTimestamp(c.created_at) ?? 0,
        who: c.author === "Master Architect" ? "Du" : c.author || agentName,
        text: String(c.body ?? ""),
      })),
      // Bei Freigaben heißt „erledigt“ nur: freigegeben. Ob der Auftrag geklappt hat, steht im Eintrag danach.
      ...events.map(eventEntry).map((e) => (approved && e.text === "Status: Fertig" ? { ...e, text: "Freigegeben" } : e)),
    ];
    return list.sort((a, b) => b.at - a.at);
  }, [comments, events, agentName, approved]);

  if (!entries.length) return null;
  const shown = open ? entries : entries.slice(0, 2);

  return (
    <section>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        disabled={entries.length <= 2}
        className="flex w-full cursor-pointer items-center justify-between py-1 text-left disabled:cursor-default"
      >
        <span className="text-[13px] font-semibold">Verlauf</span>
        <span className="flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
          {entries.length} {entries.length === 1 ? "Eintrag" : "Einträge"}
          {entries.length > 2 ? <ChevronDown className={cn("h-3.5 w-3.5 transition-transform", open && "rotate-180")} /> : null}
        </span>
      </button>
      <ol className="flex flex-col gap-1">
        {shown.map((entry) => (
          <li key={entry.key} title={entry.raw} className="flex items-baseline gap-2.5 text-[13px]">
            <span className="w-[84px] shrink-0 text-xs text-[var(--ds-text-muted)]">{formatMoment(entry.at)}</span>
            <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
              <b className="font-semibold">{entry.who}</b> {entry.text}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
