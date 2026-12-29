export interface Reminder {
  key: string;
  title: string;
  time: string;
}

interface Remindable {
  id: string;
  title: string;
  date: string;
  time?: string;
  start?: string;
  all_day?: boolean;
  reminder_min?: number;
}

/** Termine, deren Erinnerung fällig ist und die noch nicht begonnen haben. */
export function dueReminders(events: readonly Remindable[], now: Date, seen: ReadonlySet<string>): Reminder[] {
  return events.flatMap((ev) => {
    const time = ev.time || String(ev.start ?? "").slice(11, 16);
    const lead = Number(ev.reminder_min ?? 0);
    if (ev.all_day || !time || lead <= 0) return [];
    const start = new Date(`${ev.date}T${time}`).getTime();
    // Ein verschobener Termin meldet sich neu.
    const key = `${ev.id}|${ev.date}T${time}`;
    if (!Number.isFinite(start) || seen.has(key) || now.getTime() < start - lead * 60_000 || now.getTime() >= start) return [];
    return [{ key, title: ev.title, time }];
  });
}
