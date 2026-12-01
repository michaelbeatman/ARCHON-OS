/* Chat formatting helpers — no React, no HTTP. */

const LOCALE_MAP: Record<string, string> = {
  de: "de-DE",
  en: "en-GB",
  es: "es-ES",
  fr: "fr-FR",
  it: "it-IT",
  nl: "nl-NL",
  pt: "pt-PT",
  ru: "ru-RU",
  ja: "ja-JP",
  ko: "ko-KR",
  zh: "zh-CN",
};

/** Maps an i18n locale code to a BCP-47 tag for `Intl`. */
export function intlLocale(lang: string): string {
  return LOCALE_MAP[lang] ?? "de-DE";
}

/** `"14:32"` — the bubble timestamp, matching the legacy `toLocaleTimeString`. */
export function formatClock(epochMs: number | undefined, lang: string): string {
  if (!epochMs || !Number.isFinite(epochMs)) return "";
  try {
    return new Intl.DateTimeFormat(intlLocale(lang), {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(epochMs));
  } catch {
    return "";
  }
}

/** `"Heute"`-style relative day label for the session list. */
export function formatDay(epochSeconds: number | undefined, lang: string): string {
  if (!epochSeconds || !Number.isFinite(epochSeconds)) return "";
  const date = new Date(epochSeconds * 1000);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();
  try {
    if (sameDay) {
      return new Intl.DateTimeFormat(intlLocale(lang), {
        hour: "2-digit",
        minute: "2-digit",
      }).format(date);
    }
    return new Intl.DateTimeFormat(intlLocale(lang), {
      day: "2-digit",
      month: "2-digit",
      year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
    }).format(date);
  } catch {
    return "";
  }
}

/** `12345` → `"12.3k"`, `1234567` → `"1.2M"`. */
export function formatTokens(value: number | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return "";
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

/** `1234567` → `"1.2 MB"`. */
export function formatBytes(bytes: number | undefined): string {
  if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Derives display initials without importing the profile module — the kit must
 * stay usable for non-profile callers (help widget, system messages).
 */
export function initialsOf(label: string | undefined): string {
  const source = (label ?? "").trim();
  if (!source) return "?";
  const parts = source.split(/\s+/).filter(Boolean);
  const first = parts[0];
  if (!first) return "?";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

/**
 * Collapses very long labels for display; the full text stays in `title`
 * and in the clipboard payload.
 */
export function clipLength(value: string, max: number): string {
  if (value.length <= max) return value;
  return `${value.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

/** `true` when the content has anything renderable. */
export function hasContent(value: string | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}
