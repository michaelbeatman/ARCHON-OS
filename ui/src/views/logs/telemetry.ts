/** Reine Helfer für Telemetrie & Logs: Zeilen lesen, Gleiches zusammenfassen. */

export type LineLevel = "info" | "warn" | "error";

export interface ParsedLine {
  time: string;
  level: LineLevel;
  text: string;
  source: string;
}

const STAMP = /\d{4}-\d{2}-\d{2}[T\s](\d{2}:\d{2}:\d{2})(?:[.,]\d+)?(?:Z|[+-]\d{2}:?\d{2})?/;
const ERROR = /ERROR|FAIL|CRITICAL|EXCEPTION|TRACEBACK/i;
const WARN = /WARN|CONFLICT/i;

export function parseLine(line: string): ParsedLine {
  let rest = line;
  let source = "";
  const prefix = /^\[([a-zA-Z0-9_-]+)\]\s*/.exec(rest);
  if (prefix) {
    source = prefix[1] ?? "";
    rest = rest.slice(prefix[0].length);
  }
  const stamp = STAMP.exec(rest);
  const time = stamp?.[1] ?? "";
  if (stamp && stamp.index === 0) rest = rest.slice(stamp[0].length);
  rest = rest.replace(/^[\s|:-]*(INFO|DEBUG|WARNING|WARN|ERROR|CRITICAL)\b[\s|:-]*/i, "").trim();
  const level: LineLevel = ERROR.test(line) ? "error" : WARN.test(line) ? "warn" : "info";
  return { time, level, text: rest || line, source };
}

export type EventOutcome = "fired" | "none" | "failed" | "waiting" | "live";

export function eventOutcome(status: string): EventOutcome {
  const s = status.toLowerCase();
  if (s === "triggered") return "fired";
  if (s === "no_match" || s === "matched_skipped") return "none";
  if (s === "awaiting_hitl") return "waiting";
  if (s === "live") return "live";
  return "failed";
}

export interface BusEvent {
  key: string;
  type: string;
  source: string;
  title: string;
  status: string;
  at: number;
  raw: unknown;
}

export interface EventGroup {
  key: string;
  type: string;
  source: string;
  outcome: EventOutcome;
  items: BusEvent[];
}

/** Gleiche Art aus gleicher Quelle mit gleichem Ergebnis ergibt eine Zeile. */
export function groupEvents(events: ReadonlyArray<BusEvent>): EventGroup[] {
  const groups = new Map<string, EventGroup>();
  for (const event of [...events].sort((a, b) => b.at - a.at)) {
    const outcome = eventOutcome(event.status);
    const key = `${event.source}|${event.type}|${outcome}`;
    const group = groups.get(key);
    if (group) group.items.push(event);
    else groups.set(key, { key, type: event.type, source: event.source, outcome, items: [event] });
  }
  return [...groups.values()];
}

export interface Repeated<T> {
  item: T;
  repeats: T[];
}

/** Wiederholt sich eine Meldung, bleibt nur ihr letztes Vorkommen, mit allen gezählt. */
export function collapseRepeats<T>(items: ReadonlyArray<T>, keyOf: (item: T) => string): Array<Repeated<T>> {
  const all = new Map<string, T[]>();
  const lastAt = new Map<string, number>();
  items.forEach((item, index) => {
    const key = keyOf(item);
    all.set(key, [...(all.get(key) ?? []), item]);
    lastAt.set(key, index);
  });
  return items.flatMap((item, index) => (lastAt.get(keyOf(item)) === index ? [{ item, repeats: all.get(keyOf(item))! }] : []));
}
