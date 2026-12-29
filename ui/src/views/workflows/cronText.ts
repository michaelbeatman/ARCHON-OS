/** Zeitplan lesen und schreiben: aus „0 8 * * 1“ wird „Jeden Montag um 8 Uhr“ und zurück. */

const DAY_NAMES = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];

export const DAY_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "*", label: "Jeden Tag" },
  { id: "1-5", label: "Montag bis Freitag" },
  ...[1, 2, 3, 4, 5, 6, 0].map((day) => ({ id: String(day), label: `Jeden ${DAY_NAMES[day]}` })),
  { id: "month", label: "Am 1. des Monats" },
];

const ALIASES: Record<string, string> = {
  "@every_5m": "*/5 * * * *",
  "@every_15m": "*/15 * * * *",
  "@hourly": "0 * * * *",
  "@daily": "0 8 * * *",
  "@weekly": "0 8 * * 1",
};

function parts(cron: string): string[] | null {
  const clean = cron.trim();
  const list = (ALIASES[clean.toLowerCase()] ?? clean).split(/\s+/);
  return list.length === 5 ? list : null;
}

/** Tag und Uhrzeit, wenn sich der Ausdruck mit den beiden Feldern zeigen lässt. */
export function simpleSchedule(cron: string): { day: string; time: string } | null {
  const p = parts(cron);
  if (!p || p[3] !== "*" || !/^\d{1,2}$/.test(p[0]!) || !/^\d{1,2}$/.test(p[1]!)) return null;
  const time = `${p[1]!.padStart(2, "0")}:${p[0]!.padStart(2, "0")}`;
  if (p[2] === "1" && p[4] === "*") return { day: "month", time };
  return p[2] === "*" && DAY_OPTIONS.some((d) => d.id === p[4]) ? { day: p[4]!, time } : null;
}

export function toCron(day: string, time: string): string {
  const [hour = "8", minute = "0"] = time.split(":");
  const clock = `${Number(minute) || 0} ${Number(hour) || 0}`;
  return day === "month" ? `${clock} 1 * *` : `${clock} * * ${day}`;
}

function clockText(hour: string, minute: string): string {
  return Number(minute) ? `${Number(hour)}:${minute.padStart(2, "0")} Uhr` : `${Number(hour)} Uhr`;
}

function daysText(days: string): string | null {
  if (days === "*") return "Jeden Tag";
  if (days === "1-5") return "Montag bis Freitag";
  const list = days.split(",").map((d) => DAY_NAMES[Number(d) % 7]);
  if (!/^\d(,\d)*$/.test(days) || list.some((name) => !name)) return null;
  return list.length === 1 ? `Jeden ${list[0]}` : `${list.slice(0, -1).join(", ")} und ${list.at(-1)}`;
}

/** Ein Satz für Menschen; Unbekanntes bleibt als Ausdruck stehen. */
export function cronSentence(cron: string): string {
  const p = parts(cron);
  if (!p) return cron.trim() ? `Unlesbarer Zeitplan: ${cron}` : "";
  const [minute, hour, dayOfMonth, month, days] = p as [string, string, string, string, string];
  const every = /^\*\/(\d+)$/.exec(minute);
  if (every && hour === "*" && dayOfMonth === "*" && days === "*") return `Alle ${every[1]} Minuten`;
  if (/^\d+$/.test(minute) && hour === "*" && dayOfMonth === "*" && days === "*") return "Jede Stunde";
  if (/^\d+$/.test(minute) && /^\d+$/.test(hour) && month === "*") {
    const clock = clockText(hour, minute);
    if (/^\d+$/.test(dayOfMonth) && days === "*") return `Am ${dayOfMonth}. des Monats um ${clock}`;
    const named = dayOfMonth === "*" ? daysText(days) : null;
    if (named) return `${named} um ${clock}`;
  }
  return `Nach Zeitplan ${p.join(" ")}`;
}

function matches(field: string, value: number, min: number): boolean {
  return field.split(",").some((part) => {
    const [range = "*", step] = part.split("/");
    const [from, to] = range === "*" ? [min, 99] : range.includes("-") ? range.split("-").map(Number) : [Number(range), step ? 99 : Number(range)];
    return value >= from! && value <= to! && (value - from!) % (Number(step) || 1) === 0;
  });
}

/** Die nächsten Termine in der Uhrzeit dieses Rechners, höchstens ein Jahr voraus. */
export function nextRuns(cron: string, count: number, after: Date = new Date()): Date[] {
  const p = parts(cron);
  if (!p || p.some((field) => !/^[\d*,/-]+$/.test(field))) return [];
  const [minute, hour, dayOfMonth, month, days] = p as [string, string, string, string, string];
  const found: Date[] = [];
  for (let offset = 0; offset <= 366 && found.length < count; offset += 1) {
    const date = new Date(after.getFullYear(), after.getMonth(), after.getDate() + offset);
    if (!matches(month, date.getMonth() + 1, 1)) continue;
    const byDate = matches(dayOfMonth, date.getDate(), 1);
    const byDay = matches(days, date.getDay(), 0);
    if (dayOfMonth === "*" || days === "*" ? !(byDate && byDay) : !(byDate || byDay)) continue;
    for (let clock = 0; clock < 1440 && found.length < count; clock += 1) {
      if (!matches(hour, Math.floor(clock / 60), 0) || !matches(minute, clock % 60, 0)) continue;
      const run = new Date(date.getFullYear(), date.getMonth(), date.getDate(), Math.floor(clock / 60), clock % 60);
      if (run > after) found.push(run);
    }
  }
  return found;
}
