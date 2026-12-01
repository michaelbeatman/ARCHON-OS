/**
 * Zahlen-, Datums- und Größenformatierung für die Operations-Übersicht.
 *
 * Reine Funktionen ohne React-Bezug; `lang` wird aus `useI18n()` durchgereicht
 * (die Locale-Codes von `SUPPORTED_LOCALES` sind gültige BCP-47-Tags).
 */

/** BCP-47-Tag für `Intl`. Deutsch ist der Default des Produkts. */
export function intlLocale(lang: string | undefined): string {
  return lang && lang.trim() ? lang : "de";
}

/** Kompakte Ganzzahl: 12.480 → „12.480“, 1.240.000 → „1,2 Mio.“ (via `compact`). */
export function formatInt(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  return new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: 0 }).format(num);
}

/** Token-Mengen werden schnell groß — deshalb kompakt („2,4 Mio.“). */
export function formatTokens(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0";
  if (Math.abs(num) < 100_000) return formatInt(num, lang);
  return new Intl.NumberFormat(intlLocale(lang), {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(num);
}

/** Euro-Betrag. Unter 1 € mit 3 Nachkommastellen, sonst 2. */
export function formatEur(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0,00 €";
  const digits = Math.abs(num) > 0 && Math.abs(num) < 1 ? 3 : 2;
  return `${new Intl.NumberFormat(intlLocale(lang), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(num)} €`;
}

/** Betrag mit explizitem Vorzeichen — für `cost_delta_eur` (Ist − Schätzung). */
export function formatEurDelta(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num === 0) return formatEur(0, lang);
  const sign = num > 0 ? "+" : "−";
  return `${sign}${formatEur(Math.abs(num), lang)}`;
}

/** Prozentzahl ohne Nachkommastelle: `83 %`. */
export function formatPct(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return "0 %";
  return `${new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: 0 }).format(num)} %`;
}

/** Dateigröße: B / KB / MB, wie im Legacy-UI auf ganze KB gerundet. */
export function formatBytes(value: number | null | undefined, lang?: string): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num) || num <= 0) return "0 KB";
  if (num < 1024) return `${formatInt(num, lang)} B`;
  if (num < 1024 * 1024) return `${formatInt(Math.round(num / 1024), lang)} KB`;
  return `${new Intl.NumberFormat(intlLocale(lang), { maximumFractionDigits: 1 }).format(
    num / (1024 * 1024),
  )} MB`;
}

/** Parst ISO-Strings defensiv; `null` bei allem, was kein Datum ergibt. */
export function parseDate(value: string | number | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number") {
    const ms = value > 1e12 ? value : value * 1000;
    const fromNumber = new Date(ms);
    return Number.isNaN(fromNumber.getTime()) ? null : fromNumber;
  }
  const text = String(value).trim();
  if (!text) return null;
  const parsed = new Date(text);
  if (!Number.isNaN(parsed.getTime())) return parsed;
  // `YYYY-MM-DD HH:MM` (ohne T) interpretiert Safari sonst nicht.
  const normalized = new Date(text.replace(" ", "T"));
  return Number.isNaN(normalized.getTime()) ? null : normalized;
}

/** Kurzes Datum (`12.11.2026`); mit `withTime` zusätzlich `14:05`. */
export function formatDate(
  value: string | number | null | undefined,
  lang?: string,
  withTime = false,
): string {
  const date = parseDate(value);
  if (!date) return "—";
  return new Intl.DateTimeFormat(intlLocale(lang), {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(date);
}

/** ISO-Tag (`YYYY-MM-DD`) in lokaler Zeit — für `date_from`/`date_to`. */
export function toIsoDay(value: string | number | Date | null | undefined): string {
  const date = value instanceof Date ? value : parseDate(value);
  if (!date) return "";
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/**
 * Aufgaben-Nummer aus dem Erstellungsdatum, identisch zu `formatTaskNumber()`
 * im Legacy-UI: `T-<YY><MM><DD>-<HHMM>`.
 */
export function taskNumberFromDate(value: string | number | null | undefined): string {
  const date = parseDate(value);
  if (!date) return "";
  const yy = String(date.getFullYear()).slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  const hh = String(date.getHours()).padStart(2, "0");
  const mi = String(date.getMinutes()).padStart(2, "0");
  return `T-${yy}${mm}${dd}-${hh}${mi}`;
}

/** Setzt `value` in die Grenzen `[min, max]`; ungültige Eingaben fallen auf `min`. */
export function clampNumber(value: number | null | undefined, min: number, max: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  return Math.min(max, Math.max(min, num));
}

/** Wie `clampNumber`, aber Integer — für Token-Budgets und Concurrency. */
export function clampInt(value: number | null | undefined, min: number, max: number): number {
  return Math.round(clampNumber(value, min, max));
}

/**
 * Initialen für den Avatar-Platzhalter: „Robert Müller“ → „RM“, „orchestrator“
 * → „OR“. Es werden keine externen Bilder geladen (Avatare können fehlen).
 */
export function initials(name: string | null | undefined): string {
  const text = String(name ?? "").trim();
  if (!text) return "··";
  const words = text.split(/[\s_-]+/).filter(Boolean);
  if (words.length === 0) return "··";
  const single = words[0];
  if (words.length === 1) return (single ?? "").slice(0, 2).toUpperCase();
  const first = words[0]?.[0] ?? "";
  const last = words[words.length - 1]?.[0] ?? "";
  return `${first}${last}`.toUpperCase();
}

/** Ordnerlabel für die Dateiliste; `Root` wird auf Deutsch benannt. */
export function projectDirLabel(dir: string, rootLabel: string): string {
  return dir === "Root" ? rootLabel : dir;
}

/** Freitextsuche über mehrere Felder, case-insensitiv. */
export function matchesQuery(haystack: ReadonlyArray<string | undefined | null>, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return haystack.some((part) => String(part ?? "").toLowerCase().includes(needle));
}

/** Fortschritt 0–100, defensiv geklemmt (Backend kann >100 liefern). */
export function clampProgress(value: number | null | undefined): number {
  return clampNumber(value, 0, 100);
}
