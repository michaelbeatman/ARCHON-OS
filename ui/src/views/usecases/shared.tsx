import type { I18nParams } from "@/lib/i18n";
import type { BadgeTone } from "@/components/ui";
import type { UsecaseEntry, UsecaseScope } from "@/lib/api";

export const USECASE_API = "/api/usecases";

/** Page size used by the legacy controller (`p.set("limit", "48")`). */
export const PAGE_SIZE = 48;

/* -------------------------------------------------------------------------- */
/* Filter option tables (values stay stable, labels come from the locale set) */
/* -------------------------------------------------------------------------- */

export interface OptionDef {
  value: string;
  i18nKey: string;
  fallback: string;
}

export const SCOPE_OPTIONS: ReadonlyArray<OptionDef> = [
  { value: "shortlist", i18nKey: "view.usecase_catalog.scope_shortlist", fallback: "Shortlist" },
  { value: "archive", i18nKey: "view.usecase_catalog.scope_archive", fallback: "Archiv" },
];

export const RATING_OPTIONS: ReadonlyArray<OptionDef> = [
  { value: "0", i18nKey: "view.usecase_catalog.opt_all_ratings", fallback: "Alle Ratings" },
  { value: "5", i18nKey: "", fallback: "★★★★★" },
  { value: "4", i18nKey: "view.usecase_catalog.opt_rating_min4", fallback: "ab ★★★★" },
  { value: "3", i18nKey: "view.usecase_catalog.opt_rating_min3", fallback: "ab ★★★" },
];

export const EVIDENCE_OPTIONS: ReadonlyArray<OptionDef> = [
  { value: "0", i18nKey: "view.usecase_catalog.opt_all_evidence", fallback: "Alle Belege" },
  { value: "1", i18nKey: "view.usecase_catalog.opt_evidence_min_b1", fallback: "ab B1" },
  { value: "2", i18nKey: "view.usecase_catalog.opt_evidence_min_b2", fallback: "ab B2" },
  { value: "3", i18nKey: "view.usecase_catalog.opt_evidence_b3", fallback: "B3" },
];

export const SOURCE_KINDS: ReadonlyArray<OptionDef> = [
  { value: "manual", i18nKey: "", fallback: "manual" },
  { value: "web", i18nKey: "", fallback: "web" },
  { value: "reddit", i18nKey: "", fallback: "reddit" },
  { value: "discourse_json", i18nKey: "", fallback: "discourse_json" },
  { value: "official_json", i18nKey: "", fallback: "official_json" },
];

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

/**
 * Legacy `loc(e, field)` contract: `<field>_<lang>` → `<field>_en` → `<field>_de`
 * → raw `<field>`. Language is the first two characters of the active locale.
 */
export function localizedField(entry: UsecaseEntry, field: "name" | "quote", lang: string): string {
  const short = (lang || "en").slice(0, 2).toLowerCase();
  const candidates = [
    entry[`${field}_${short}`],
    entry[`${field}_en`],
    entry[`${field}_de`],
    entry[field],
  ];
  for (const value of candidates) {
    if (typeof value === "string" && value.trim()) return value;
  }
  return "";
}

/** Only http(s) links are rendered as anchors — mirrors the backend egress guard. */
export function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(String(raw).trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function clampRating(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(5, Math.round(n)));
}

export function stars(value: unknown): string {
  const n = clampRating(value);
  return "★".repeat(n) + "☆".repeat(5 - n);
}

export function evidenceTone(level?: number): BadgeTone {
  const n = Number(level ?? 0);
  if (n >= 3) return "success";
  if (n === 2) return "info";
  if (n === 1) return "warning";
  return "neutral";
}

export function ratingTone(value?: number): BadgeTone {
  const n = clampRating(value);
  if (n >= 4) return "success";
  if (n === 3) return "info";
  if (n === 2) return "warning";
  return "neutral";
}

/** `2026-06-23` → as-is; anything unparsable → empty string. */
export function formatIsoDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso).slice(0, 10);
  return date.toISOString().slice(0, 10);
}

export function formatDateTime(iso?: string | null, lang?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString(lang, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/* -------------------------------------------------------------------------- */
/* Small presentational helpers                                                */
/* -------------------------------------------------------------------------- */

/** Status line below the toolbar; `tone` maps onto the shared status tokens. */
export function StatusBanner({
  message,
  tone,
  onDismiss,
}: {
  message: string;
  tone: "success" | "danger" | "info";
  onDismiss?: () => void;
}) {
  if (!message) return null;
  const toneClass =
    tone === "success"
      ? "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]"
      : tone === "danger"
        ? "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
        : "bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]";

  return (
    <div
      role="status"
      className={`shrink-0 mx-4 mt-3 px-3 py-2 rounded-[var(--radius-md)] border text-[11px] flex items-start justify-between gap-3 ${toneClass}`}
    >
      <span className="leading-relaxed break-words min-w-0">{message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Schließen"
          className="shrink-0 cursor-pointer opacity-70 hover:opacity-100 transition-opacity"
        >
          ✕
        </button>
      )}
    </div>
  );
}

/** Derived category list from already-loaded entries (the router has no category endpoint). */
export function deriveCategories(entries: ReadonlyArray<UsecaseEntry>): ReadonlyArray<string> {
  const set = new Set<string>();
  for (const entry of entries) {
    const category = (entry.category ?? "").trim();
    if (category) set.add(category);
  }
  return Array.from(set).sort((a, b) => a.localeCompare(b));
}

export function scopeOf(value: string): UsecaseScope {
  return value === "archive" ? "archive" : "shortlist";
}
