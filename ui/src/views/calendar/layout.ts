/** Anordnung im Zeitraster: gleichzeitige Termine stehen nebeneinander. */

import { eventDate, eventTime, minutesOf, type CalendarEventLike } from "./format.ts";

export const SNAP = 15;

export interface Placed<T> {
  event: T;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

/** Beginn und Ende in Minuten; `null` bei ganztägigen Terminen. Ohne Ende gilt eine Stunde. */
export function spanOf(event: CalendarEventLike): { start: number; end: number } | null {
  const start = minutesOf(eventTime(event));
  if (start === null) return null;
  const endRaw = String(event.end || "");
  const end = minutesOf(endRaw.slice(11, 16));
  if (end === null) return { start, end: Math.min(1440, start + 60) };
  if (endRaw.slice(0, 10) > eventDate(event)) return { start, end: 1440 };
  return { start, end: end > start ? end : Math.min(1440, start + 60) };
}

export function placeEvents<T extends CalendarEventLike>(events: readonly T[]): Placed<T>[] {
  const items = events
    .flatMap((event) => {
      const span = spanOf(event);
      return span ? [{ event, ...span, lane: 0, lanes: 1 }] : [];
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);
  let group: Placed<T>[] = [];
  let groupEnd = -1;
  const close = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    for (const g of group) g.lanes = lanes;
    group = [];
  };
  for (const item of items) {
    if (item.start >= groupEnd) close();
    const taken = new Set(group.filter((g) => g.end > item.start).map((g) => g.lane));
    while (taken.has(item.lane)) item.lane += 1;
    group.push(item);
    groupEnd = Math.max(group.length === 1 ? -1 : groupEnd, item.end);
  }
  close();
  return items;
}

export function clock(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

/** Neuer Beginn und neues Ende nach dem Verschieben; die Dauer bleibt. */
export function movedTo(event: CalendarEventLike, day: string, start: number | null): { start: string; end: string; date: string; time: string } {
  const span = spanOf(event);
  if (!span) return { start: day, end: day, date: day, time: "" };
  const from = Math.max(0, Math.min(start ?? span.start, 1440 - SNAP));
  const to = Math.min(1439, from + span.end - span.start);
  return { start: `${day}T${clock(from)}`, end: `${day}T${clock(to)}`, date: day, time: clock(from) };
}
