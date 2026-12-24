/**
 * Zeitreihe für die Token-Graphen (Dashboard und Token Guard).
 * Abschnitte vor Beginn der Aufzeichnung sind `missing`, nicht null Verbrauch.
 */

/** 0 = 10 Min, 1 = Stunden, 2 = Tage, 3 = Wochen, 4 = Monate, 5 = Jahre. */
export type TokenResolution = 0 | 1 | 2 | 3 | 4 | 5;

export const TOKEN_RESOLUTION_MAX = 5;

export interface TokenSessionPoint {
  ts: number;
  tokens: number;
  cost?: number;
  calls?: number;
}

export interface TokenHistoryPoint {
  /** `YYYY-MM-DD`. */
  date: string;
  tokens: number;
  cost?: number;
  calls?: number;
}

export interface TokenBucket {
  key: string;
  label: string;
  full: string;
  tokens: number;
  cost: number;
  calls: number;
  /** Zeitraum liegt komplett vor der ersten Aufzeichnung. */
  missing: boolean;
}

const pad = (n: number): string => String(n).padStart(2, "0");
const dayMonth = (d: Date): string => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.`;
const fullDate = (d: Date): string => `${dayMonth(d)}${d.getFullYear()}`;

function parseDay(iso: string | undefined): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : null;
}

/** `2026-12-05` wird zu `05.12.2026`. */
export function formatDataSince(iso: string | undefined): string {
  const day = parseDay(iso);
  return day ? fullDate(day) : "";
}

/** ISO-Kalenderwoche des Montags `monday`. */
function isoWeek(monday: Date): number {
  const thursday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 3);
  const jan4 = new Date(thursday.getFullYear(), 0, 4);
  const week1 = new Date(jan4.getFullYear(), 0, 4 - ((jan4.getDay() + 6) % 7));
  return Math.round((monday.getTime() - week1.getTime()) / (7 * 86_400_000)) + 1;
}

/** Beginn des Abschnitts, der `back` Schritte vor dem laufenden liegt (`back = -1`: der nächste). */
function bucketStart(resolution: TokenResolution, now: Date, back: number): Date {
  const y = now.getFullYear();
  const m = now.getMonth();
  const d = now.getDate();
  switch (resolution) {
    case 0:
      return new Date((Math.floor(now.getTime() / 600_000) - back) * 600_000);
    case 1:
      return new Date((Math.floor(now.getTime() / 3_600_000) - back) * 3_600_000);
    case 2:
      return new Date(y, m, d - back);
    case 3:
      return new Date(y, m, d - ((now.getDay() + 6) % 7) - 7 * back);
    case 4:
      return new Date(y, m - back, 1);
    case 5:
      return new Date(y - back, 0, 1);
  }
}

function bucketLabels(resolution: TokenResolution, start: Date, end: Date): { label: string; full: string } {
  switch (resolution) {
    case 0: {
      const time = `${pad(start.getHours())}:${pad(start.getMinutes())}`;
      return { label: time, full: `${dayMonth(start)} ${time}` };
    }
    case 1:
      return { label: `${pad(start.getHours())}h`, full: `${dayMonth(start)} ${pad(start.getHours())}:00` };
    case 2:
      return { label: dayMonth(start), full: fullDate(start) };
    case 3: {
      const sunday = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
      const week = `KW ${isoWeek(start)}`;
      return { label: week, full: `${week} (${dayMonth(start)} bis ${fullDate(sunday)})` };
    }
    case 4: {
      const month = `${pad(start.getMonth() + 1)}/${start.getFullYear()}`;
      return { label: `${pad(start.getMonth() + 1)}/${pad(start.getFullYear() % 100)}`, full: month };
    }
    case 5:
      return { label: String(start.getFullYear()), full: String(start.getFullYear()) };
  }
}

export interface TokenBucketInput {
  resolution: TokenResolution;
  /** Einzelne Sitzungen, für 10 Minuten und Stunden. */
  sessions: readonly TokenSessionPoint[];
  /** Tageswerte über die gesamte Aufzeichnung, ab Tagen aufwärts. */
  history: readonly TokenHistoryPoint[];
  /** Erster Tag mit Aufzeichnung (`YYYY-MM-DD`). */
  dataSince?: string;
  /** Anzahl Balken in der Tagesansicht. */
  days?: number;
  now?: Date;
}

export function buildTokenBuckets(input: TokenBucketInput): TokenBucket[] {
  const { resolution, sessions, history, dataSince, days = 30, now = new Date() } = input;
  const count = [12, 24, days, 12, 12, 5][resolution] ?? 12;
  const since = parseDay(dataSince)?.getTime() ?? Number.POSITIVE_INFINITY;

  const slots = Array.from({ length: count }, (_, i) => {
    const back = count - 1 - i;
    const start = bucketStart(resolution, now, back);
    const end = bucketStart(resolution, now, back - 1);
    const bucket: TokenBucket = {
      key: `r${resolution}-${start.getTime()}`,
      ...bucketLabels(resolution, start, end),
      tokens: 0,
      cost: 0,
      calls: 0,
      missing: end.getTime() <= since,
    };
    return { start: start.getTime(), end: end.getTime(), bucket };
  });

  const add = (ms: number, point: { tokens: number; cost?: number; calls?: number }) => {
    const slot = slots.find((s) => ms >= s.start && ms < s.end);
    if (!slot) return;
    slot.bucket.tokens += point.tokens || 0;
    slot.bucket.cost += point.cost || 0;
    slot.bucket.calls += point.calls || 0;
  };

  if (resolution <= 1) {
    for (const session of sessions) add(session.ts * 1000, session);
  } else {
    for (const point of history) {
      const day = parseDay(point.date);
      if (day) add(day.getTime(), point);
    }
  }
  return slots.map((s) => s.bucket);
}
