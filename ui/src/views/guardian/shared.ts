import type { I18nParams } from "@/lib/i18n";
import type { BadgeTone } from "@/components/ui";
import { ApiError, type GuardianBudget, type GuardianLimits, type GuardianTimeframe } from "@/lib/api";

export const GUARDIAN_API = "/api/guardian";

export type TFn = (key: string, fallback?: string, params?: I18nParams) => string;

/* -------------------------------------------------------------------------- */
/* Sub-tabs (mirrors `setGuardianSubTab` in static/js/guardian.js)            */
/* -------------------------------------------------------------------------- */

export type GuardianSubTab = "overview" | "budgets" | "limits" | "plugins";

export interface SubTabDef {
  id: GuardianSubTab;
  labelKey: string;
  labelFallback: string;
  titleKey: string;
  titleFallback: string;
}

export const SUB_TABS: ReadonlyArray<SubTabDef> = [
  {
    id: "overview",
    labelKey: "view.guardian.tab_overview",
    labelFallback: "Übersicht",
    titleKey: "ui.guardian.header_overview_title",
    titleFallback: "Token Guard — Übersicht",
  },
  {
    id: "budgets",
    labelKey: "view.guardian.tab_budgets",
    labelFallback: "Budget-Kontrolle",
    titleKey: "ui.guardian.header_budgets_title",
    titleFallback: "Token Guard — Rollen-Budgets & Concurrency",
  },
  {
    id: "limits",
    labelKey: "view.guardian.tab_throttle",
    labelFallback: "Drosselung",
    titleKey: "ui.guardian.header_concurrency_title",
    titleFallback: "Token Guard — Task-Drosselung",
  },
  {
    id: "plugins",
    labelKey: "view.guardian.plugins_title",
    labelFallback: "Erweiterungen & Module",
    titleKey: "view.guardian.plugins_title",
    titleFallback: "Erweiterungen & Module",
  },
];

/* -------------------------------------------------------------------------- */
/* Timeframes                                                                 */
/* -------------------------------------------------------------------------- */

export interface TimeframeDef {
  id: GuardianTimeframe;
  labelKey: string;
  labelFallback: string;
}

/**
 * `GET /stats` rejects anything outside this set with 400
 * `guardian_unknown_timeframe`, so the UI must never send a custom value.
 */
export const TIMEFRAMES: ReadonlyArray<TimeframeDef> = [
  { id: "24h", labelKey: "ui.guardian.timeframe_24h", labelFallback: "24 Std." },
  { id: "7d", labelKey: "ui.guardian.timeframe_7d", labelFallback: "7 Tage" },
  { id: "30d", labelKey: "ui.guardian.timeframe_30d", labelFallback: "30 Tage" },
  { id: "all", labelKey: "ui.guardian.timeframe_all", labelFallback: "Gesamt" },
];

/* -------------------------------------------------------------------------- */
/* Editable limit fields                                                      */
/* -------------------------------------------------------------------------- */

/**
 * The two budgets live in `cfg.budget` on the wire, not in `cfg.limits`, but the
 * router's save model accepts them flat next to the limits — so the form treats
 * both groups as one editable surface.
 */
export type LimitFieldKey = keyof GuardianLimits | keyof GuardianBudget;

export interface LimitFieldDef {
  key: LimitFieldKey;
  kind: "int" | "money" | "bool";
  labelKey: string;
  labelFallback: string;
  hintKey: string;
  hintFallback: string;
  /** Server-side Pydantic bound: `Field(ge=..., le=...)`. */
  min?: number;
  max?: number;
  step?: number;
}

/** Order + copy mirror the „Schutz-Schranken & Budgets" card of the legacy view. */
export const LIMIT_FIELDS: ReadonlyArray<LimitFieldDef> = [
  {
    key: "max_context_tokens",
    kind: "int",
    labelKey: "view.guardian.limit_context",
    labelFallback: "Max Kontext (Tokens)",
    hintKey: "view.guardian.limit_context_hint",
    hintFallback: "Schneidet Prompt ab",
    min: 1,
    max: 10_000_000,
  },
  {
    key: "max_history_messages",
    kind: "int",
    labelKey: "view.guardian.limit_history",
    labelFallback: "Max Chat-Historie",
    hintKey: "view.guardian.limit_history_hint",
    hintFallback: "Letzte N Nachrichten",
    min: 0,
    max: 100_000,
  },
  {
    key: "daily_budget",
    kind: "money",
    labelKey: "view.guardian.limit_daily_budget",
    labelFallback: "Tages-Budget ($)",
    hintKey: "view.guardian.limit_daily_budget_hint",
    hintFallback: "Tägliche Obergrenze",
    min: 0,
    max: 1_000_000,
    step: 0.1,
  },
  {
    key: "task_budget",
    kind: "money",
    labelKey: "view.guardian.limit_per_task",
    labelFallback: "Max pro Task ($)",
    hintKey: "view.guardian.limit_per_task_hint",
    hintFallback: "Limit pro Anfrage",
    min: 0,
    max: 1_000_000,
    step: 0.05,
  },
  {
    key: "max_steps_per_task",
    kind: "int",
    labelKey: "view.guardian.limit_steps",
    labelFallback: "Max Steps / Task",
    hintKey: "view.guardian.limit_steps_hint",
    hintFallback: "Stoppt Schleifen",
    min: 1,
    max: 100_000,
  },
  {
    key: "session_timeout_seconds",
    kind: "int",
    labelKey: "view.guardian.limit_timeout",
    labelFallback: "Session Timeout (s)",
    hintKey: "view.guardian.limit_timeout_hint",
    hintFallback: "Max Laufzeit",
    min: 1,
    max: 86_400,
  },
  {
    key: "cache_ttl_hours",
    kind: "int",
    labelKey: "view.guardian.limit_cache_ttl",
    labelFallback: "Cache TTL (Stunden)",
    hintKey: "view.guardian.limit_cache_ttl_hint",
    hintFallback: "Speicherungsdauer",
    min: 0,
    max: 87_600,
  },
  {
    key: "max_cache_entries",
    kind: "int",
    labelKey: "view.guardian.limit_cache_entries",
    labelFallback: "Max. Cache-Einträge",
    hintKey: "view.guardian.limit_cache_entries_hint",
    hintFallback: "Obergrenze der Einträge",
    min: 0,
    max: 1_000_000,
  },
  {
    key: "watchdog_interval_seconds",
    kind: "int",
    labelKey: "view.guardian.limit_watchdog",
    labelFallback: "Watchdog Intervall (s)",
    hintKey: "view.guardian.limit_watchdog_hint",
    hintFallback: "Prüfintervall",
    min: 1,
    max: 86_400,
  },
  {
    key: "loop_detection_enabled",
    kind: "bool",
    labelKey: "view.guardian.limit_loop_detection",
    labelFallback: "Schleifen-Erkennung",
    hintKey: "view.guardian.limit_loop_detection_hint",
    hintFallback: "Bricht wiederholte Tool-Aufrufe ab",
  },
];

/* -------------------------------------------------------------------------- */
/* Formatting                                                                 */
/* -------------------------------------------------------------------------- */

export function formatInt(value: number | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n)) return "0";
  return Math.round(n).toLocaleString();
}

export function formatCost(value: number | undefined, digits = 2): string {
  const n = Number(value ?? 0);
  return `$${(Number.isFinite(n) ? n : 0).toFixed(digits)}`;
}

/** Chart/X-axis: 1_234_567 → "1.2M", 12_300 → "12.3k". */
export function compactNumber(value: number | undefined): string {
  const n = Number(value ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(Math.round(n));
}

/** `2026-11-30` → `30.11.` */
export function shortDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${match[3]}.${match[2]}.`;
}

export function shortSessionId(id: string | undefined): string {
  if (!id) return "—";
  return id.length > 18 ? `${id.slice(0, 16)}…` : id;
}

/* -------------------------------------------------------------------------- */
/* Plugin categories                                                          */
/* -------------------------------------------------------------------------- */

export const CATEGORY_ALL = "ALL";

/** Distinct categories in insertion order, prefixed with the "all" pseudo-entry. */
export function pluginCategories(plugins: ReadonlyArray<{ category?: string }>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const plugin of plugins) {
    const category = plugin.category?.trim();
    if (!category || seen.has(category)) continue;
    seen.add(category);
    out.push(category);
  }
  return out.sort((a, b) => a.localeCompare(b));
}

export function pluginTone(enabled: boolean | undefined): BadgeTone {
  return enabled ? "success" : "neutral";
}

/* -------------------------------------------------------------------------- */
/* Trend bars                                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Maps a bar's share of the maximum onto one of ten Tailwind height classes.
 * Inline `style={{…}}` is forbidden in this codebase and a computed percentage
 * has no static class equivalent, so the bar is quantised into buckets.
 */
const BAR_HEIGHT_CLASSES: ReadonlyArray<string> = [
  "h-[2px]",
  "h-[10%]",
  "h-[20%]",
  "h-[30%]",
  "h-[40%]",
  "h-[50%]",
  "h-[60%]",
  "h-[70%]",
  "h-[85%]",
  "h-full",
];

export function barHeightClass(value: number, max: number): string {
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(max) || max <= 0) {
    return BAR_HEIGHT_CLASSES[0] ?? "h-[2px]";
  }
  const ratio = Math.min(1, value / max);
  const index = Math.min(BAR_HEIGHT_CLASSES.length - 1, Math.max(1, Math.round(ratio * (BAR_HEIGHT_CLASSES.length - 1))));
  return BAR_HEIGHT_CLASSES[index] ?? "h-[2px]";
}

/* -------------------------------------------------------------------------- */
/* Error classification                                                       */
/* -------------------------------------------------------------------------- */

export type GuardianErrorKind = "forbidden" | "session" | "not_found" | "generic";

export interface GuardianError {
  kind: GuardianErrorKind;
  message: string;
  status?: number;
  code?: string;
}

/**
 * All three write endpoints (`/config`, `/plugins/toggle`, `/plugins/{id}/config`,
 * `/cache/clear`) are admin-only. `require_admin_or_503` answers **503** — not
 * 401/403 — when there is no verified admin session, while a viewer session is
 * rejected by `forbid_viewer_writes` with 403. Both must be told apart from real
 * server faults so the operator knows whether to re-authenticate or retry.
 */
export function classifyError(err: unknown): GuardianError {
  if (err instanceof ApiError) {
    if (err.status === 503 || err.status === 401) {
      return { kind: "session", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 403) {
      return { kind: "forbidden", message: err.message, status: err.status, code: err.code };
    }
    if (err.status === 404) {
      return { kind: "not_found", message: err.message, status: err.status, code: err.code };
    }
    return { kind: "generic", message: err.message, status: err.status, code: err.code };
  }
  if (err instanceof Error) return { kind: "generic", message: err.message };
  return { kind: "generic", message: String(err) };
}

export function errorHint(kind: GuardianErrorKind, t: TFn): string {
  switch (kind) {
    case "session":
      return t(
        "view.guardian.err_hint_session",
        "Admin-Session fehlt oder ist abgelaufen — bitte neu anmelden und erneut versuchen.",
      );
    case "forbidden":
      return t(
        "view.guardian.err_hint_forbidden",
        "Nur ein verifizierter Admin darf Wächter-Einstellungen schreiben.",
      );
    case "not_found":
      return t(
        "view.guardian.err_hint_not_found",
        "Das Modul existiert nicht (mehr) — Plugin-Liste aktualisieren.",
      );
    default:
      return "";
  }
}

/* -------------------------------------------------------------------------- */
/* Draft handling for the limits form                                         */
/* -------------------------------------------------------------------------- */

export type LimitDraft = Record<string, string | boolean>;

/** Seeds the form from the server payload. Booleans stay booleans, numbers become text. */
export function buildLimitDraft(limits: GuardianLimits | undefined, budget: GuardianBudget | undefined): LimitDraft {
  const merged: Record<string, number | boolean | undefined> = {
    ...(limits ?? {}),
    ...(budget ?? {}),
  };
  const draft: LimitDraft = {};
  for (const field of LIMIT_FIELDS) {
    const raw = merged[field.key];
    if (field.kind === "bool") draft[field.key] = raw !== false;
    else draft[field.key] = raw === undefined || raw === null ? "" : String(raw);
  }
  return draft;
}

/**
 * Builds the PATCH-style payload. Returns `null` together with the offending
 * field when a value is empty or outside the server's Pydantic bounds — the
 * router would answer 422 for those, so we block the round-trip up front.
 */
export function buildLimitPayload(
  draft: LimitDraft,
): { payload: Record<string, number | boolean>; invalidField: string | null; invalidReason: "empty" | "range" | "nan" | null } {
  const payload: Record<string, number | boolean> = {};
  for (const field of LIMIT_FIELDS) {
    const raw = draft[field.key];
    if (field.kind === "bool") {
      payload[field.key] = raw === true;
      continue;
    }
    const text = String(raw ?? "").trim();
    if (text === "") {
      // Only the two budgets are mandatory in the legacy form; the rest fall back.
      if (field.key === "daily_budget" || field.key === "task_budget") {
        return { payload, invalidField: field.key, invalidReason: "empty" };
      }
      continue;
    }
    const num = field.kind === "money" ? Number.parseFloat(text) : Number.parseInt(text, 10);
    if (!Number.isFinite(num)) return { payload, invalidField: field.key, invalidReason: "nan" };
    if (field.min !== undefined && num < field.min) {
      return { payload, invalidField: field.key, invalidReason: "range" };
    }
    if (field.max !== undefined && num > field.max) {
      return { payload, invalidField: field.key, invalidReason: "range" };
    }
    payload[field.key] = num;
  }
  return { payload, invalidField: null, invalidReason: null };
}

export function limitFieldLabel(field: LimitFieldDef, t: TFn): string {
  return t(field.labelKey, field.labelFallback);
}

