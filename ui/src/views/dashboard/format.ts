export const euro = (value: number): string =>
  value.toLocaleString("de-DE", { style: "currency", currency: "EUR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function duration(minutes: number | null): string {
  if (minutes === null) return "";
  if (minutes < 1) return "gerade eben";
  if (minutes < 60) return `${minutes} Min.`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} Std.`;
  const days = Math.floor(minutes / 1440);
  return days === 1 ? "1 Tag" : `${days} Tage`;
}

/** Wie lange etwas wartet, im Dativ: „seit 3 Tagen“. */
export function waited(minutes: number | null): string {
  const text = duration(minutes);
  return !text || minutes === null ? "" : minutes < 1 ? text : `seit ${text.replace("Tage", "Tagen")}`;
}
