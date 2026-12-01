/**
 * Payload-Builder fuer den Kalender-Editor.
 *
 * Feldnamen exakt nach `backend/calendar_models.py`. Da alle Schemas
 * `extra="ignore"` setzen, wuerde ein Tippfehler stillschweigend verworfen
 * statt einen Fehler zu erzeugen — die Namen hier sind daher verbindlich.
 */

import { eventDate, eventTime, toIsoDate, type CalendarEventLike } from "./format";

export interface EventFormValues {
  title: string;
  /** Wert eines `<input type="datetime-local">`, also `YYYY-MM-DDTHH:MM`. */
  start: string;
  end: string;
  allDay: boolean;
  category: string;
  recurrence: string;
  recurrenceDays: number[];
  recurrenceUntil: string;
  reminderMin: number;
  location: string;
  meetingUrl: string;
  attendees: string;
  resource: string;
  allowConflict: boolean;
  notes: string;
}

export const EMPTY_EVENT_FORM: EventFormValues = {
  title: "",
  start: "",
  end: "",
  allDay: false,
  category: "appointment",
  recurrence: "none",
  recurrenceDays: [],
  recurrenceUntil: "",
  reminderMin: 15,
  location: "",
  meetingUrl: "",
  attendees: "",
  resource: "",
  allowConflict: false,
  notes: "",
};

/** `YYYY-MM-DDTHH:MM` aus Datum + Uhrzeit, oder nur das Datum bei Ganztag. */
export function composeStart(dateIso: string, time: string, allDay: boolean): string {
  if (allDay) return dateIso.slice(0, 10);
  return time ? `${dateIso.slice(0, 10)}T${time}` : dateIso.slice(0, 10);
}

/**
 * Baut den Create-/Update-Body. Es werden ausschliesslich Felder gesetzt, die
 * in `CalendarEventCreateRequest` deklariert sind; leere optionale Felder
 * bleiben weg, damit der Server seine Defaults anwendet.
 */
export function buildEventPayload(form: EventFormValues): {
  title: string;
  start: string;
  end: string;
  date: string;
  time: string;
  all_day: boolean;
  category: string;
  recurrence: string;
  recurrence_days: number[];
  recurrence_until: string;
  reminder_min: number;
  location: string;
  meeting_url: string;
  attendees: string;
  resource: string;
  allow_conflict: boolean;
  notes: string;
} {
  const start = form.allDay ? form.start.slice(0, 10) : form.start;
  const dateIso = start.slice(0, 10);
  const time = form.allDay ? "" : start.slice(11, 16);
  return {
    title: form.title.trim(),
    start,
    end: form.allDay ? form.end.slice(0, 10) : form.end,
    date: dateIso,
    time,
    all_day: form.allDay,
    category: form.category || "appointment",
    recurrence: form.recurrence || "none",
    recurrence_days: form.recurrence === "weekly" ? [...form.recurrenceDays].sort((a, b) => a - b) : [],
    recurrence_until: form.recurrenceUntil || "",
    reminder_min: form.reminderMin,
    location: form.location.trim(),
    meeting_url: form.meetingUrl.trim(),
    attendees: form.attendees.trim(),
    resource: form.resource,
    allow_conflict: form.allowConflict,
    notes: form.notes,
  };
}

/** Formularwerte aus einem bestehenden Termin (Editor-Vorbelegung). */
export function formFromEvent(event: CalendarEventLike & {
  recurrence?: string;
  recurrence_days?: number[];
  recurrence_until?: string;
  reminder_min?: number;
  meeting_url?: string;
  resource?: string;
  location?: string;
  attendees?: string;
  notes?: string;
  category?: string;
  title?: string;
  all_day?: boolean;
}): EventFormValues {
  const dateIso = eventDate(event) || toIsoDate(new Date());
  const time = eventTime(event) || "09:00";
  const start = composeStart(dateIso, time, Boolean(event.all_day));
  const endRaw = String(event.end || "");
  const end = endRaw.length >= 16 ? endRaw.slice(0, 16) : `${dateIso}T10:00`;
  return {
    title: String(event.title ?? ""),
    start,
    end,
    allDay: Boolean(event.all_day),
    category: String(event.category || "appointment"),
    recurrence: String(event.recurrence || "none"),
    recurrenceDays: Array.isArray(event.recurrence_days) ? [...event.recurrence_days] : [],
    recurrenceUntil: String(event.recurrence_until || ""),
    reminderMin: Number(event.reminder_min ?? 15),
    location: String(event.location ?? ""),
    meetingUrl: String(event.meeting_url ?? ""),
    attendees: String(event.attendees ?? ""),
    resource: String(event.resource ?? ""),
    allowConflict: false,
    notes: String(event.notes ?? ""),
  };
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
