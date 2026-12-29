/** Termin ansehen, anlegen und ändern, mit Hinweis auf Überschneidungen. */

import { useEffect, useState } from "react";
import { ExternalLink, Mail, Trash2, TriangleAlert } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Modal, PillFilter, Textarea } from "@/components/ui";
import { apiFetch, type CalendarConflictResponse, type CalendarEvent, type CalendarEventCreatePayload, type CalendarEventUpdatePayload } from "@/lib/api";
import { goTo } from "@/lib/navigate";
import { cn } from "@/lib/cn";
import { FIELD_CLASS, TaskField, TaskSelect, TaskSwitch } from "@/views/operations/NewTaskParts";
import { errorText, type CalendarError } from "./errors";
import { cleanEventTitle, eventDate, originOf, parseIsoDate, timeRange } from "./format";
import { buildEventPayload, EMPTY_EVENT_FORM, endAfter, formFromEvent, forSeries, type EventFormValues } from "./payloads";
import { CALENDAR_API, CATEGORY_OPTIONS, RECURRENCE_OPTIONS, REMINDER_OPTIONS, WEEKDAYS } from "./shared";

export interface EventModalProps {
  /** Vorhandener Termin oder die Vorgaben für einen neuen. */
  event: CalendarEvent | null;
  preset: Partial<EventFormValues>;
  busy: boolean;
  error: CalendarError | null;
  onClose: () => void;
  onCreate: (payload: CalendarEventCreatePayload) => void;
  onUpdate: (eventId: string, payload: CalendarEventUpdatePayload) => void;
  onDelete: (eventId: string, occurrenceDate?: string) => void;
  onInvite: (eventId: string) => void;
}

const RSVP: Record<string, { label: string; tone: "ok" | "bad" | "neutral" }> = {
  accepted: { label: "zugesagt", tone: "ok" },
  declined: { label: "abgesagt", tone: "bad" },
  tentative: { label: "vielleicht", tone: "neutral" },
};

type Scope = "one" | "all";

export function EventModal(props: EventModalProps) {
  return props.event && props.event.source !== "custom" ? <EventInfo event={props.event} onClose={props.onClose} /> : <EventEditor {...props} />;
}

function EventInfo({ event, onClose }: { event: CalendarEvent; onClose: () => void }) {
  const link =
    event.source === "kanban"
      ? { label: "Aufgabe öffnen", url: `/app/operations?tab=kanban&task=${encodeURIComponent(event.id.replace(/^kanban_/, "").replace(/__occ_.*/, ""))}` }
      : event.source === "workflow"
        ? { label: "Zeitplan öffnen", url: "/app/operations?tab=workflows" }
        : event.source === "n8n"
          ? { label: "n8n öffnen", url: "/app/operations?tab=automation" }
          : null;
  const day = parseIsoDate(eventDate(event)).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={cleanEventTitle(event)}
      subtitle={[day, timeRange(event)].filter(Boolean).join(", ")}
      footer={
        link ? (
          <Button
            variant="primary"
            onClick={() => {
              onClose();
              goTo(link.url);
            }}
          >
            <ExternalLink className="h-4 w-4" />
            {link.label}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-2 text-[13px]">
        <Chip>{originOf(event)}</Chip>
        {event.location ? <p>Ort: {event.location}</p> : null}
        {event.notes && event.source === "external" ? <p className="whitespace-pre-wrap">{event.notes}</p> : null}
        <p className="text-[var(--ds-text-muted)]">{event.source === "external" ? "Dieser Termin kommt aus dem verbundenen Kalender und wird dort geändert." : link ? "Dieser Eintrag entsteht von selbst und wird an seiner Quelle geändert." : ""}</p>
      </div>
    </Modal>
  );
}

function EventEditor({ event, preset, busy, error, onClose, onCreate, onUpdate, onDelete, onInvite }: EventModalProps) {
  const series = Boolean(event && event.recurrence && event.recurrence !== "none");
  const [form, setForm] = useState<EventFormValues>(() => (event ? formFromEvent(event) : { ...EMPTY_EVENT_FORM, ...preset }));
  const [scope, setScope] = useState<Scope>(series ? "one" : "all");
  const [deleting, setDeleting] = useState(false);
  const [conflicts, setConflicts] = useState<CalendarEvent[]>([]);
  const [resources, setResources] = useState<string[]>([]);
  const patch = (next: Partial<EventFormValues>) => setForm((current) => ({ ...current, ...next }));

  useEffect(() => {
    apiFetch<{ resources?: string[] }>(`${CALENDAR_API}/resources`)
      .then((res) => setResources(res.resources ?? []))
      .catch(() => setResources([]));
  }, []);

  const eventId = event ? (event.parent_id ?? event.id) : "";
  useEffect(() => {
    setConflicts([]);
    if (form.allDay || form.start.length < 16) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      const query = new URLSearchParams({ start: form.start, end: form.end, date: form.start.slice(0, 10), exclude_id: eventId });
      apiFetch<CalendarConflictResponse>(`${CALENDAR_API}/check-conflict?${query}`, { signal: controller.signal })
        .then((res) => setConflicts(res.conflicts ?? []))
        .catch(() => undefined);
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [form.start, form.end, form.allDay, eventId]);

  const problem = !form.title.trim() ? "Der Titel fehlt noch." : !form.start ? "Der Beginn fehlt noch." : form.end && form.end < form.start ? "Das Ende liegt vor dem Beginn." : "";
  const occurrence = event?.occurrence_date;
  const save = () => {
    // Die Überschneidung steht schon im Fenster, deshalb blockiert auch ein belegter Raum nicht mehr.
    const payload = { ...buildEventPayload(form), allow_conflict: conflicts.length > 0 };
    if (!event) return onCreate(payload);
    if (series && scope === "one") return onUpdate(eventId, { ...payload, occurrence_date: occurrence });
    return onUpdate(eventId, forSeries(payload, event));
  };
  const setStart = (start: string) => {
    // Das Ende wandert mit, die Dauer bleibt.
    const span = Math.max(15, (Date.parse(form.end) - Date.parse(form.start)) / 60_000 || 60);
    patch({ start, end: form.allDay ? (form.end.slice(0, 10) < start ? start : form.end) : endAfter(start, span) });
  };
  const rsvp = Object.entries((event?.rsvp_status ?? {}) as Record<string, string>);

  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={event ? "Termin bearbeiten" : "Neuer Termin"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {event && !deleting ? (
            <Button variant="ghost" onClick={() => setDeleting(true)}>
              <Trash2 className="h-4 w-4" />
              Löschen
            </Button>
          ) : null}
          {event && deleting ? (
            <>
              <Button variant="danger" disabled={busy} onClick={() => onDelete(eventId, series && scope === "one" ? occurrence : undefined)}>
                {series ? (scope === "one" ? "Nur diesen Tag löschen" : "Ganze Serie löschen") : "Wirklich löschen"}
              </Button>
              <Button variant="ghost" onClick={() => setDeleting(false)}>
                Doch nicht
              </Button>
            </>
          ) : null}
          {event && !deleting && form.attendees.trim() ? (
            <Button disabled={busy} onClick={() => onInvite(eventId)} title="Legt E-Mail-Entwürfe mit Kalenderdatei in den Eingang. Verschickt wird nichts.">
              <Mail className="h-4 w-4" />
              Einladung entwerfen
            </Button>
          ) : null}
          <span className="ml-auto flex items-center gap-3">
            {problem ? <span className="text-xs text-[var(--ds-text-muted)]">{problem}</span> : null}
            <Button variant="primary" disabled={busy || Boolean(problem)} onClick={save}>
              {conflicts.length ? "Trotzdem eintragen" : event ? "Speichern" : "Eintragen"}
            </Button>
          </span>
        </div>
      }
    >
      <div className="space-y-4">
        {error ? <Hint tone="bad">{errorText(error)}</Hint> : null}
        {series ? (
          <PillFilter
            aria-label="Umfang der Änderung"
            items={[
              { id: "one", label: `Nur am ${parseIsoDate(occurrence || eventDate(event ?? {})).toLocaleDateString("de-DE", { day: "numeric", month: "long" })}` },
              { id: "all", label: "Ganze Serie" },
            ]}
            value={scope}
            onChange={setScope}
          />
        ) : null}
        <TaskField label="Titel" htmlFor="cal-title">
          <Input id="cal-title" autoFocus value={form.title} onChange={(e) => patch({ title: e.target.value })} className={FIELD_CLASS} />
        </TaskField>
        <div className="grid gap-4 sm:grid-cols-2">
          <TaskField label="Beginn" htmlFor="cal-start">
            <Input id="cal-start" type={form.allDay ? "date" : "datetime-local"} value={form.start.slice(0, form.allDay ? 10 : 16)} onChange={(e) => setStart(e.target.value)} className={FIELD_CLASS} />
          </TaskField>
          <TaskField label="Ende" htmlFor="cal-end">
            <Input id="cal-end" type={form.allDay ? "date" : "datetime-local"} value={form.end.slice(0, form.allDay ? 10 : 16)} onChange={(e) => patch({ end: e.target.value })} className={FIELD_CLASS} />
          </TaskField>
        </div>
        {conflicts.length ? (
          <Hint tone="warn" icon={<TriangleAlert />}>
            Überschneidet sich mit {conflicts.slice(0, 3).map((c) => `„${cleanEventTitle(c)}“ (${timeRange(c)})`).join(", ")}
          </Hint>
        ) : null}
        <TaskSwitch label="Ganzer Tag" description="" checked={form.allDay} onChange={(allDay) => patch(allDay ? { allDay, start: form.start.slice(0, 10), end: form.end.slice(0, 10) } : { allDay, start: `${form.start.slice(0, 10)}T09:00`, end: `${form.start.slice(0, 10)}T10:00` })} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TaskSelect id="cal-cat" label="Art" value={form.category} options={CATEGORY_OPTIONS} onChange={(category) => patch({ category })} />
          <TaskSelect id="cal-rem" label="Erinnerung" value={String(form.reminderMin)} options={REMINDER_OPTIONS.some((o) => o.id === String(form.reminderMin)) ? REMINDER_OPTIONS : [...REMINDER_OPTIONS, { id: String(form.reminderMin), label: `${form.reminderMin} Min vorher` }]} onChange={(v) => patch({ reminderMin: Number(v) })} />
          {series && scope === "one" ? null : <TaskSelect id="cal-rec" label="Wiederholung" value={form.recurrence} options={RECURRENCE_OPTIONS} onChange={(recurrence) => patch({ recurrence })} />}
        </div>
        {form.recurrence !== "none" && !(series && scope === "one") ? (
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_200px]">
            {form.recurrence === "weekly" ? (
              <TaskField label="An diesen Tagen">
                <div className="flex flex-wrap gap-1.5">
                  {WEEKDAYS.map((name, i) => {
                    const on = form.recurrenceDays.includes(i);
                    return (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={on}
                        onClick={() => patch({ recurrenceDays: on ? form.recurrenceDays.filter((d) => d !== i) : [...form.recurrenceDays, i] })}
                        className={cn("h-[38px] w-10 cursor-pointer rounded-[10px] text-[13px]", on ? "bg-[var(--ds-text-primary)] text-[var(--ds-bg-page)]" : "bg-[var(--ds-bg-subtle)]")}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              </TaskField>
            ) : (
              <span />
            )}
            <TaskField label="Bis (leer: ohne Ende)" htmlFor="cal-until">
              <Input id="cal-until" type="date" value={form.recurrenceUntil} onChange={(e) => patch({ recurrenceUntil: e.target.value })} className={FIELD_CLASS} />
            </TaskField>
          </div>
        ) : null}
        <Fold label="Ort, Personen und Notizen" defaultOpen={Boolean(form.location || form.meetingUrl || form.attendees || form.resource || form.notes)}>
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <TaskField label="Ort" htmlFor="cal-loc">
                <Input id="cal-loc" value={form.location} onChange={(e) => patch({ location: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskField label="Link zum Gespräch" htmlFor="cal-url">
                <Input id="cal-url" value={form.meetingUrl} placeholder="https://…" onChange={(e) => patch({ meetingUrl: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskField label="Teilnehmer" htmlFor="cal-att" hint="E-Mail-Adressen, mit Komma getrennt">
                <Input id="cal-att" value={form.attendees} onChange={(e) => patch({ attendees: e.target.value })} className={FIELD_CLASS} />
              </TaskField>
              <TaskSelect id="cal-res" label="Raum oder Gerät" value={form.resource} options={[{ id: "", label: "Keiner" }, ...[...new Set([...resources, form.resource])].filter(Boolean).map((r) => ({ id: r, label: r }))]} onChange={(resource) => patch({ resource })} />
            </div>
            {rsvp.length ? (
              <div className="flex flex-wrap gap-1.5">
                {rsvp.map(([mail, state]) => (
                  <Chip key={mail} tone={RSVP[state]?.tone ?? "neutral"}>
                    {mail}: {RSVP[state]?.label ?? "offen"}
                  </Chip>
                ))}
              </div>
            ) : null}
            <TaskField label="Notizen" htmlFor="cal-notes">
              <Textarea id="cal-notes" rows={4} value={form.notes} onChange={(e) => patch({ notes: e.target.value })} />
            </TaskField>
          </div>
        </Fold>
      </div>
    </Modal>
  );
}
