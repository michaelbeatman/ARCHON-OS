import type { FreeTierTier } from "@/lib/api";

export const WATCHDOG_BASE = "/api/v1/watchdog";
export const FREE_TIER_BASE = `${WATCHDOG_BASE}/free-tier`;

export type WatchdogSubTab = "radar" | "freetier" | "youtube" | "market" | "basket" | "sources" | "options";
export type TierFilter = "all" | FreeTierTier;

export const SOURCE_DEFS: ReadonlyArray<{ key: string; label: string }> = [
  { key: "opencode_zen", label: "OpenCode Zen" },
  { key: "vercel_gateway", label: "Vercel AI Gateway" },
  { key: "kilo_gateway", label: "Kilo Gateway" },
  { key: "aipromonow", label: "AIPromoNow (Deals)" },
  { key: "openrouter", label: "OpenRouter" },
];

export const FREE_TIER_INTERVALS: ReadonlyArray<{ value: number; i18nKey: string; fallback: string }> = [
  { value: 30, i18nKey: "view.watchdog.interval_30", fallback: "30 Min." },
  { value: 60, i18nKey: "view.watchdog.ft_interval_1h", fallback: "1 Std." },
  { value: 180, i18nKey: "view.watchdog.ft_interval_3h", fallback: "3 Std." },
  { value: 360, i18nKey: "view.watchdog.ft_interval_6h", fallback: "6 Std." },
];

export const WATCHDOG_INTERVALS: ReadonlyArray<{ value: number; i18nKey: string; fallback: string }> = [
  { value: 15, i18nKey: "view.watchdog.interval_15", fallback: "15 Min." },
  { value: 30, i18nKey: "view.watchdog.interval_30", fallback: "30 Min." },
  { value: 60, i18nKey: "view.watchdog.interval_60", fallback: "1 Std." },
  { value: 120, i18nKey: "view.watchdog.interval_120", fallback: "2 Std." },
  { value: 360, i18nKey: "view.watchdog.interval_360", fallback: "6 Std." },
];

export const CATEGORY_FILTERS: ReadonlyArray<{ id: string; i18nKey: string; fallback: string }> = [
  { id: "all", i18nKey: "view.watchdog.cat_all", fallback: "Alle" },
  { id: "Markt & Bau", i18nKey: "view.watchdog.cat_market", fallback: "Markt & Bau" },
  { id: "KI & Tech", i18nKey: "view.watchdog.cat_ai", fallback: "KI & Tech" },
  { id: "Wettbewerb", i18nKey: "view.watchdog.cat_competitors", fallback: "Wettbewerb" },
];

export function formatClock(iso?: string | null, lang?: string): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(lang, { hour: "2-digit", minute: "2-digit" });
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
