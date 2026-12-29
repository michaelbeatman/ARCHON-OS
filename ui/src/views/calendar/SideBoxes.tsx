/** Rechte Spalte des Kalenders: schnell eintragen, freie Zeit finden, was als Nächstes kommt. */

import { useEffect, useMemo, useState } from "react";
import { Bell, TriangleAlert } from "lucide-react";
import { Button, Hint, Input, Modal, Pane, PaneHead, Textarea, TextLink } from "@/components/ui";
import { apiFetch, type CalendarConflictResponse, type CalendarEvent, type CalendarEventCreatePayload, type CalendarFocusSlot, type CalendarFreeBusyResponse } from "@/lib/api";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { isAbort, toCalendarError } from "./errors";
import { cleanEventTitle, dayLabel, eventDate, eventTime, toIsoDate } from "./format";
import { CALENDAR_API, EVENTS_API, QUICK_ADD_API } from "./shared";

const hour = (iso: string) => iso.slice(11, 16).replace(/^0/, "");

export function QuickAdd({ busy, onCreate }: { busy: boolean; onCreate: (payload: CalendarEventCreatePayload) => Promise<unknown> }) {
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<CalendarConflictResponse | null>(null);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    setDraft(null);
    setProblem("");
    if (text.trim().length < 3) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      apiFetch<CalendarConflictResponse>(QUICK_ADD_API, { method: "POST", body: { text, preview: true }, signal: controller.signal })
        .then(setDraft)
        .catch((err: unknown) => {
          if (!isAbort(err) && !controller.signal.aborted) setProblem(toCalendarError(err).message);
        });
    }, 350);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [text]);

  const event = draft?.event;
  const conflicts = draft?.conflicts ?? [];
  const submit = () => {
    if (!event) return;
    void onCreate({ ...event, allow_conflict: true }).then((done) => done && setText(""));
  };
  return (
    <Pane className="space-y-2.5 p-4">
      <h2 className="text-[14px] font-semibold">Schnell eintragen</h2>
      <form
        className="space-y-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Morgen 14 Uhr Anruf 45 Min" aria-label="Termin in einem Satz" className={FIELD_CLASS} />
        {problem ? <p className="text-xs text-red-700 dark:text-red-300">{problem}</p> : null}
        {event ? (
          <p className="text-xs text-[var(--ds-text-muted)]">
            Erkannt: {event.title}, {dayLabel(event.date ?? "")}, {hour(event.start ?? "")} bis {hour(event.end ?? "")}
          </p>
        ) : null}
        {conflicts.length ? (
          <Hint tone="warn" icon={<TriangleAlert />}>
            Überschneidet sich mit „{cleanEventTitle(conflicts[0] ?? {})}“{conflicts.length > 1 ? ` und ${conflicts.length - 1} weiteren` : ""}
          </Hint>
        ) : null}
        {event ? (
          <Button type="submit" disabled={busy} className="w-full">
            {conflicts.length ? "Trotzdem eintragen" : "Eintragen"}
          </Button>
        ) : null}
      </form>
    </Pane>
  );
}

const selectClass = "cursor-pointer rounded-[6px] bg-transparent py-0.5 text-xs text-[var(--ds-text-muted)] outline-none hover:text-[var(--ds-text-primary)]";

export function FreeTime({ slots, duration, days, busy, onDuration, onDays, onTake }: { slots: CalendarFocusSlot[]; duration: number; days: number; busy: boolean; onDuration: (n: number) => void; onDays: (n: number) => void; onTake: (slot: CalendarFocusSlot) => void }) {
  return (
    <Pane className="space-y-2 p-4">
      <PaneHead
        title="Freie Zeit finden"
        action={
          <>
            <select aria-label="Dauer" value={duration} onChange={(e) => onDuration(Number(e.target.value))} className={selectClass}>
              {[30, 45, 60, 90, 120, 180, 240].map((n) => (
                <option key={n} value={n}>
                  {n} Min
                </option>
              ))}
            </select>
            <select aria-label="Zeitraum" value={days} onChange={(e) => onDays(Number(e.target.value))} className={selectClass}>
              {[1, 3, 5, 7, 14].map((n) => (
                <option key={n} value={n}>
                  {n === 1 ? "bis morgen" : `${n} Tage`}
                </option>
              ))}
            </select>
          </>
        }
      />
      {slots.slice(0, 5).map((slot) => (
        <div key={slot.start} className="flex items-center justify-between text-[13px]">
          <span>
            {dayLabel(slot.start.slice(0, 10))}, {hour(slot.start)}
          </span>
          <TextLink disabled={busy} title="Als Fokuszeit eintragen" onClick={() => onTake(slot)}>
            Eintragen
          </TextLink>
        </div>
      ))}
      {slots.length ? null : <p className="text-xs text-[var(--ds-text-muted)]">Zwischen 9 und 18 Uhr ist nichts frei.</p>}
    </Pane>
  );
}

/** Die nächsten Termine ab jetzt, unabhängig vom gezeigten Zeitraum. */
export function NextUp({ version, onOpen }: { version: unknown; onOpen: (event: CalendarEvent) => void }) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  useEffect(() => {
    const now = new Date();
    const until = new Date(now.getTime() + 14 * 86_400_000);
    apiFetch<{ events?: CalendarEvent[] }>(`${EVENTS_API}?start_date=${toIsoDate(now)}&end_date=${toIsoDate(until)}&source=all`)
      .then((res) => setEvents(res.events ?? []))
      .catch(() => setEvents([]));
  }, [version]);
  const next = useMemo(() => {
    const now = new Date();
    const stamp = `${toIsoDate(now)}T${now.toTimeString().slice(0, 5)}`;
    return events
      .filter((ev) => ["custom", "external", "kanban"].includes(String(ev.source)) && `${eventDate(ev)}T${eventTime(ev) || "24"}` >= stamp)
      .sort((a, b) => `${eventDate(a)}${eventTime(a)}`.localeCompare(`${eventDate(b)}${eventTime(b)}`))
      .slice(0, 3);
  }, [events]);
  const today = toIsoDate(new Date());
  return (
    <Pane className="space-y-2.5 p-4">
      <h2 className="text-[14px] font-semibold">Als Nächstes</h2>
      {next.map((ev) => {
        const time = hour(`${eventDate(ev)}T${eventTime(ev)}`);
        const reminds = ev.source === "custom" && time && Number(ev.reminder_min ?? 0) > 0;
        return (
          <button key={ev.id} type="button" onClick={() => onOpen(ev)} className="flex w-full cursor-pointer items-start gap-2.5 text-left hover:opacity-75">
            <Bell className={reminds ? "mt-0.5 h-4 w-4 shrink-0" : "mt-0.5 h-4 w-4 shrink-0 opacity-25"} />
            <span className="min-w-0">
              <span className="block truncate text-[13px]">{[cleanEventTitle(ev), eventDate(ev) === today ? "" : dayLabel(eventDate(ev)), time].filter(Boolean).join(", ")}</span>
              <span className="block text-xs text-[var(--ds-text-muted)]">{reminds ? `Erinnerung ${ev.reminder_min} Min vorher` : ev.source === "custom" ? "ohne Erinnerung" : ev.source === "kanban" ? "Frist aus dem Kanban" : "aus verbundenem Kalender"}</span>
            </span>
          </button>
        );
      })}
      {next.length ? null : <p className="text-xs text-[var(--ds-text-muted)]">In den nächsten zwei Wochen steht nichts an.</p>}
    </Pane>
  );
}

/** Räume, Geräte und Personen eines Tages mit ihren belegten Zeiten. */
export function RoomsBox({ day, version, onCreate }: { day: string; version: unknown; onCreate: (resource: string) => void }) {
  const [busy, setBusy] = useState<CalendarFreeBusyResponse["busy"]>({});
  const [editing, setEditing] = useState<string | null>(null);
  const [problem, setProblem] = useState("");
  const [reload, setReload] = useState(0);
  useEffect(() => {
    apiFetch<CalendarFreeBusyResponse>(`${CALENDAR_API}/free-busy?date=${day}`)
      .then((res) => setBusy(res.busy ?? {}))
      .catch(() => setBusy({}));
  }, [day, version, reload]);
  const names = Object.keys(busy ?? {});
  const save = async () => {
    setProblem("");
    try {
      await apiFetch(`${CALENDAR_API}/resources`, { method: "POST", body: { resources: (editing ?? "").split("\n").map((l) => l.trim()).filter(Boolean) } });
      setEditing(null);
      setReload((n) => n + 1);
    } catch (err) {
      setProblem(toCalendarError(err).message);
    }
  };
  return (
    <Pane className="space-y-2.5 p-4">
      <PaneHead title="Räume und Personen" action={<TextLink onClick={() => setEditing(names.join("\n"))}>Bearbeiten</TextLink>} />
      {names.map((name) => {
        const list = busy?.[name] ?? [];
        return (
          <button key={name} type="button" title="Termin damit anlegen" onClick={() => onCreate(name)} className="block w-full cursor-pointer text-left hover:opacity-75">
            <span className="flex justify-between gap-2 text-[13px]">
              <span className="truncate">{name.replace(/^Team:\s*/, "")}</span>
              <span className="shrink-0 text-xs text-[var(--ds-text-muted)]">{list.length ? list.map((b) => `${b.start} bis ${b.end}`).join(", ") : "frei"}</span>
            </span>
            <span className="relative mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--ds-bg-subtle)]">
              {list.map((b) => (
                <span key={b.start + b.end} title={b.title} className="absolute inset-y-0 bg-[var(--ds-text-primary)]" style={{ left: `${share(b.start)}%`, width: `${Math.max(2, share(b.end) - share(b.start))}%` }} />
              ))}
            </span>
          </button>
        );
      })}
      {names.length ? <p className="text-[11px] text-[var(--ds-text-muted)]">Balken von 8 bis 20 Uhr</p> : <p className="text-xs text-[var(--ds-text-muted)]">Noch nichts angelegt.</p>}
      {editing !== null ? (
        <Modal
          open
          size="sm"
          onClose={() => setEditing(null)}
          title="Räume und Personen"
          subtitle="Ein Eintrag je Zeile"
          footer={
            <Button variant="primary" onClick={() => void save()}>
              Speichern
            </Button>
          }
        >
          {problem ? <Hint tone="bad">{problem}</Hint> : null}
          <Textarea rows={8} value={editing} onChange={(e) => setEditing(e.target.value)} aria-label="Räume und Personen, einer je Zeile" />
        </Modal>
      ) : null}
    </Pane>
  );
}

/** Lage einer Uhrzeit auf dem Balken von 8 bis 20 Uhr. */
function share(time: string): number {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return Math.max(0, Math.min(100, ((h * 60 + m - 480) / 720) * 100));
}
