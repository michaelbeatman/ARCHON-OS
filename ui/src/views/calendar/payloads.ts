/**
 * Payload-Builder fuer den Kalender-Editor.
 *
 * Feldnamen exakt nach `backend/calendar_models.py`. Da alle Schemas
 * `extra="ignore"` setzen, wuerde ein Tippfehler stillschweigend verworfen
 * statt einen Fehler zu erzeugen — die Namen hier sind daher verbindlich.
 */

import { addDays, eventDate, eventTime, parseIsoDate, toIsoDate, type CalendarEventLike } from "./format";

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

/** Ende nach einer Dauer in Minuten, am selben Tag. */
export function endAfter(start: string, minutes: number): string {
  if (start.length < 16) return start;
  const total = Math.min(1439, Number(start.slice(11, 13)) * 60 + Number(start.slice(14, 16)) + minutes);
  return `${start.slice(0, 10)}T${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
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
  const end = endRaw.length >= 16 ? endRaw.slice(0, 16) : event.all_day && endRaw ? endRaw : endAfter(start, 60);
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

/**
 * Verschiebt die Zeiten einer Änderung an der ganzen Serie auf deren ersten Tag;
 * sonst begänne die Serie erst an dem Tag, den jemand angeklickt hat.
 */
export function forSeries<T extends { start: string; end: string; date: string }>(payload: T, event: { occurrence_date?: string; series_start?: unknown }): T {
  const base = String(event.series_start || "");
  const occurrence = String(event.occurrence_date || "");
  if (!base || !occurrence || base === occurrence) return payload;
  const days = Math.round((parseIsoDate(base).getTime() - parseIsoDate(occurrence).getTime()) / 86_400_000);
  const shift = (value: string) => (value ? toIsoDate(addDays(parseIsoDate(value.slice(0, 10)), days)) + value.slice(10) : value);
  return { ...payload, start: shift(payload.start), end: shift(payload.end), date: shift(payload.date) };
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}
