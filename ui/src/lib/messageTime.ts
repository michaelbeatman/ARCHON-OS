/** Zeitpunkt aus ISO-Text, „JJJJ-MM-TT HH:MM“ oder Unix-Sekunden; 0, wenn unlesbar. */
export function toMillis(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === "") return 0;
  const numeric = typeof value === "number" ? value : /^\d{9,13}(\.\d+)?$/.test(value) ? Number(value) : NaN;
  if (Number.isFinite(numeric)) return numeric > 1e12 ? numeric : numeric * 1000;
  const parsed = Date.parse(String(value).replace(" ", "T"));
  if (Number.isFinite(parsed)) return parsed;
  const loose = Date.parse(String(value));
  return Number.isFinite(loose) ? loose : 0;
}

/** Heute nur die Uhrzeit, sonst „gestern“ oder das Datum. */
export function shortWhen(millis: number): string {
  if (!millis) return "";
  const date = new Date(millis);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000);
  if (days === 0) return date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "gestern";
  return date.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", ...(date.getFullYear() === today.getFullYear() ? {} : { year: "2-digit" }) });
}

/** „heute, 12:31“, „gestern, 09:03“ oder „18.12., 14:20“. */
export function longWhen(millis: number): string {
  if (!millis) return "";
  const time = new Date(millis).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const short = shortWhen(millis);
  return short === time ? `heute, ${time}` : `${short}, ${time}`;
}
