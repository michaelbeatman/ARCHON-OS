/**
 * Datums-Arithmetik und Termin-Aufbereitung des Operations-Kalenders.
 *
 * Alle Berechnungen laufen in lokaler Zeit — der Kalender arbeitet mit
 * Datums-Strings (`YYYY-MM-DD`), nicht mit Zeitzonen-Instanten.
 */

import type { CalendarMode } from "./shared";

/** `YYYY-MM-DD` aus einem Date in lokaler Zeit. */
export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map((part) => Number.parseInt(part, 10));
  if (!y || !m || !d) return new Date();
  return new Date(y, m - 1, d);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/** Montag 00:00 der Woche, in der `d` liegt. */
export function startOfWeek(d: Date): Date {
  const weekday = (d.getDay() + 6) % 7;
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - weekday);
}

export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

export function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

export function isWeekend(d: Date): boolean {
  const wd = d.getDay();
  return wd === 0 || wd === 6;
}

/** ISO-8601-Kalenderwoche (Donnerstags-Regel). */
export function isoWeek(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/**
 * Die 42 Zellen (6 Wochen × 7 Tage) der Monatsansicht, inklusive der
 * Randtage des Vormonats bzw. Folgemonats.
 */
export function monthGridDays(cursor: Date): Date[] {
  const first = startOfMonth(cursor);
  const gridStart = startOfWeek(first);
  const days: Date[] = [];
  for (let i = 0; i < 42; i += 1) {
    days.push(addDays(gridStart, i));
  }
  return days;
}

/** Erster und letzter Tag des sichtbaren Zeitfensters (`getDateWindow`). */
export function dateWindowFor(cursor: Date, mode: CalendarMode): { startIso: string; endIso: string } {
  if (mode === "month") {
    const days = monthGridDays(cursor);
    const first = days[0] ?? startOfMonth(cursor);
    const last = days[days.length - 1] ?? startOfMonth(cursor);
    return { startIso: toIsoDate(first), endIso: toIsoDate(last) };
  }
  // Listenansicht: 30 Tage ab Monatsbeginn, damit der Vorlauf mitlaeuft.
  const from = startOfMonth(addMonths(cursor, -1));
  return { startIso: toIsoDate(from), endIso: toIsoDate(addDays(from, 75)) };
}

/** Datum eines Termins, unabhaengig davon, ob `date` oder nur `start` gefuellt ist. */
export function eventDate(event: { date?: string; start?: string }): string {
  const raw = String(event.date || event.start || "");
  return raw.slice(0, 10);
}

/** Uhrzeit als `HH:MM`, leer bei Ganztagsterminen. */
export function eventTime(event: { time?: string; start?: string; all_day?: boolean }): string {
  if (event.all_day) return "";
  const direct = String(event.time || "");
  if (direct) return direct.slice(0, 5);
  const start = String(event.start || "");
  return start.length >= 16 ? start.slice(11, 16) : "";
}

export function minutesOf(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number.parseInt(m[1] ?? "", 10);
  const min = Number.parseInt(m[2] ?? "", 10);
  if (Number.isNaN(h) || Number.isNaN(min)) return null;
  return h * 60 + min;
}

/** `09:30 – 10:15` oder `Ganztägig`. */
export function eventTimeRange(event: CalendarEventLike, allDayLabel: string): string {
  if (event.all_day) return allDayLabel;
  const start = eventTime(event);
  if (!start) return allDayLabel;
  const endRaw = String(event.end || "");
  const end = endRaw.length >= 16 ? endRaw.slice(11, 16) : "";
  return end ? `${start} – ${end}` : start;
}

export interface CalendarEventLike {
  date?: string;
  time?: string;
  start?: string;
  end?: string;
  all_day?: boolean;
  source?: string;
  category?: string;
  color?: string;
  title?: string;
  location?: string;
  attendees?: string;
  notes?: string;
  resource?: string;
  id?: string;
}

/** Gruppiert Termine nach `YYYY-MM-DD`. */
export function groupByDay<T extends CalendarEventLike>(events: readonly T[]): Map<string, T[]> {
  const map = new Map<string, T[]>();
  for (const ev of events) {
    const key = eventDate(ev);
    if (!key) continue;
    const bucket = map.get(key);
    if (bucket) bucket.push(ev);
    else map.set(key, [ev]);
  }
  for (const bucket of map.values()) {
    bucket.sort((a, b) => {
      if (!!a.all_day !== !!b.all_day) return a.all_day ? -1 : 1;
      return eventTime(a).localeCompare(eventTime(b));
    });
  }
  return map;
}

/** Suchtext ueber die Felder, die auch das Legacy-JS durchsucht. */
export function matchesQuery(event: CalendarEventLike, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const hay = [
    event.title,
    event.notes,
    event.attendees,
    event.location,
    event.resource,
    event.category,
  ]
    .map((part) => String(part ?? ""))
    .join(" ")
    .toLowerCase();
  return hay.includes(q);
}

/** Ein Monatsname in der Sprache des i18n-Dictionaries (`2026-12`-Format). */
export function monthKey(cursor: Date): string {
  const m = String(cursor.getMonth() + 1).padStart(2, "0");
  return `${cursor.getFullYear()}-${m}`;
}

/** Lange Datumsanzeige fuer Kopfzeilen, z. B. `1. Dezember 2026`. */
export function formatLongDate(d: Date, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric" }).format(d);
  } catch {
    return toIsoDate(d);
  }
}

/** `Dezember 2026`. */
export function formatMonthYear(d: Date, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(d);
  } catch {
    return monthKey(d);
  }
}

/** `Mo, 1. Dez.` fuer die Listenansicht. */
export function formatShortDay(iso: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { weekday: "short", day: "numeric", month: "short" }).format(
      parseIsoDate(iso),
    );
  } catch {
    return iso;
  }
}
