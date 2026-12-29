/**
 * Datums-Arithmetik und Termin-Aufbereitung des Operations-Kalenders.
 *
 * Alle Berechnungen laufen in lokaler Zeit — der Kalender arbeitet mit
 * Datums-Strings (`YYYY-MM-DD`), nicht mit Zeitzonen-Instanten.
 */

import { WEEKDAYS, type CalendarMode } from "./shared.ts";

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

/** Die Tage der Tages- oder Wochenansicht. */
export function timeGridDays(cursor: Date, mode: CalendarMode): Date[] {
  if (mode === "day") return [cursor];
  const monday = startOfWeek(cursor);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Erster und letzter Tag des geladenen Zeitraums. */
export function dateWindowFor(cursor: Date, mode: CalendarMode): { startIso: string; endIso: string } {
  if (mode === "year") return { startIso: `${cursor.getFullYear()}-01-01`, endIso: `${cursor.getFullYear()}-12-31` };
  if (mode === "list") {
    const from = startOfMonth(cursor);
    return { startIso: toIsoDate(from), endIso: toIsoDate(addDays(addMonths(from, 1), -1)) };
  }
  const days = mode === "month" ? monthGridDays(cursor) : timeGridDays(cursor, mode);
  return { startIso: toIsoDate(days[0] ?? cursor), endIso: toIsoDate(days[days.length - 1] ?? cursor) };
}

/** Ein Schritt vor oder zurück in der gewählten Ansicht. */
export function stepCursor(cursor: Date, mode: CalendarMode, delta: number): Date {
  if (mode === "day") return addDays(cursor, delta);
  if (mode === "week") return addDays(cursor, delta * 7);
  if (mode === "year") return new Date(cursor.getFullYear() + delta, cursor.getMonth(), 1);
  return addMonths(cursor, delta);
}

const dayMonth = (d: Date) => d.toLocaleDateString("de-DE", { day: "numeric", month: "long" });

/** Überschrift neben „Heute“. */
export function headline(cursor: Date, mode: CalendarMode): string {
  if (mode === "year") return String(cursor.getFullYear());
  if (mode === "day") return cursor.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  return cursor.toLocaleDateString("de-DE", { month: "long", year: "numeric" });
}

/** Untertitel der Seite, z. B. „28. Dezember bis 3. Januar, KW 53“. */
export function rangeSummary(cursor: Date, mode: CalendarMode): string {
  if (mode === "week") {
    const days = timeGridDays(cursor, mode);
    return `${dayMonth(days[0] ?? cursor)} bis ${dayMonth(days[6] ?? cursor)}, KW ${isoWeek(cursor)}`;
  }
  return mode === "day" ? `${dayMonth(cursor)}, KW ${isoWeek(cursor)}` : headline(cursor, mode);
}

/** „Mi 30.12.“ */
export function dayLabel(iso: string): string {
  const d = parseIsoDate(iso);
  return `${WEEKDAYS[(d.getDay() + 6) % 7]} ${d.getDate()}.${d.getMonth() + 1}.`;
}

/** Titel ohne die technischen Vorsätze der Sammelquellen. */
export function cleanEventTitle(event: { title?: string; source_name?: unknown }): string {
  let title = String(event.title ?? "").replace(/^\[(Kanban|n8n|Workflow|ERP)\]\s*/i, "").replace(/\s*\([A-Z]{2}\)$/, "");
  const from = typeof event.source_name === "string" ? `[${event.source_name}] ` : "";
  if (from && title.startsWith(from)) title = title.slice(from.length);
  return title || "Ohne Titel";
}

/** Woher ein Termin stammt, in einem Wort. */
export function originOf(event: { source?: string; category?: string; source_name?: unknown }): string {
  switch (event.source) {
    case "kanban":
      return "Kanban";
    case "workflow":
      return "Workflow geplant";
    case "n8n":
      return "n8n";
    case "erp":
      return "ERP";
    case "external":
      return String(event.source_name || "Verbundener Kalender");
    case "holiday":
      return "Feiertag";
    case "school_holiday":
      return "Schulferien";
    default:
      return "";
  }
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

/** „14:00 bis 14:45“, leer bei ganztägig. */
export function timeRange(event: CalendarEventLike): string {
  const start = eventTime(event);
  const end = String(event.end || "").slice(11, 16);
  return start && end ? `${start} bis ${end}` : start;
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
  source_name?: unknown;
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
