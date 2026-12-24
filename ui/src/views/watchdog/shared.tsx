import React from "react";
import type { FreeTierTier } from "@/lib/api";
import { cn } from "@/lib/cn";
import type { BadgeTone } from "@/components/ui";

export const WATCHDOG_BASE = "/api/v1/watchdog";
export const FREE_TIER_BASE = `${WATCHDOG_BASE}/free-tier`;

export type WatchdogSubTab = "radar" | "freetier" | "youtube" | "market" | "basket" | "sources" | "options";
export type TierFilter = "all" | FreeTierTier;

export const TIER_FILTERS: ReadonlyArray<{ id: TierFilter; i18nKey: string; fallback: string }> = [
  { id: "all", i18nKey: "view.watchdog.cat_all", fallback: "Alle" },
  { id: "fresh_drop", i18nKey: "view.watchdog.ft_tier_fresh", fallback: "Frisch (≤14T)" },
  { id: "curated_promo", i18nKey: "view.watchdog.ft_tier_promo", fallback: "Aktions-Deal" },
  { id: "codename_test", i18nKey: "view.watchdog.ft_tier_codename", fallback: "Codename" },
  { id: "gateway_exclusive", i18nKey: "view.watchdog.ft_tier_exclusive", fallback: "Gateway Exklusiv" },
  { id: "shared_pool", i18nKey: "view.watchdog.ft_tier_shared", fallback: "Shared Pool" },
];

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

export const TARGET_TYPES: ReadonlyArray<{ value: string; i18nKey: string; fallback: string }> = [
  { value: "search_feed", i18nKey: "view.watchdog.opt_google_news", fallback: "Google News / Suchbegriff" },
  { value: "rss", i18nKey: "view.watchdog.opt_rss", fallback: "Direkter RSS-/Atom-Feed" },
  { value: "web_diff", i18nKey: "view.watchdog.opt_web_diff", fallback: "Webseiten-Diff (URL)" },
];

/** The locale catalog ships literal leading numbers in some KPI keys ("0 Frisch (≤14T)"). */
export function leadingCount(template: string, count: number): string {
  return template.replace(/^\s*\d+\s*/, `${count} `);
}

export function formatContextLabel(contextLength?: number): string {
  const n = Number(contextLength ?? 0);
  if (!Number.isFinite(n) || n <= 0) return "—";
  if (n >= 1_000_000) {
    const millions = n / 1_048_576;
    return millions >= 0.95 && millions <= 1.05 ? "1M ctx" : `${(n / 1_000_000).toFixed(1)}M ctx`;
  }
  return `${Math.round(n / 1000)}k ctx`;
}

export function tierBadgeTone(tier?: string): BadgeTone {
  switch (tier) {
    case "fresh_drop":
      return "danger";
    case "curated_promo":
      return "success";
    case "codename_test":
      return "warning";
    case "gateway_exclusive":
      return "info";
    default:
      return "neutral";
  }
}

export function tierBadgeLabel(tier?: string): string {
  switch (tier) {
    case "fresh_drop":
      return "FRISCHER DROP";
    case "curated_promo":
      return "AKTIONS-DEAL";
    case "codename_test":
      return "CODENAME-TEST";
    case "gateway_exclusive":
      return "GATEWAY EXKLUSIV";
    default:
      return "SHARED POOL · LIMITIERT";
  }
}

export function formatAgeBadge(days?: number | null): string {
  if (days === null || days === undefined) return "";
  const d = Number(days);
  if (!Number.isFinite(d)) return "";
  if (d === 0) return "heute";
  if (d === 1) return "vor 1 T.";
  return `vor ${d} T.`;
}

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

export function SectionHeading({
  icon,
  title,
  trailing,
}: {
  icon?: React.ReactNode;
  title: string;
  trailing?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--border-subtle)]">
      <div className="flex items-center gap-1.5 min-w-0">
        {icon}
        <h3 className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
          {title}
        </h3>
      </div>
      {trailing}
    </div>
  );
}

export function FilterChip({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cn(
        "px-2 py-0.5 rounded-[var(--radius-xs)] border text-xs font-mono font-sans! cursor-pointer transition-colors",
        active
          ? "bg-[var(--surface-subtle)] text-[var(--text-primary)] border-[var(--border-strong)] font-bold"
          : "bg-transparent text-[var(--text-muted)] border-[var(--border-subtle)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-muted)]",
      )}
    >
      {children}
    </button>
  );
}

export function CheckboxRow({
  checked,
  onChange,
  label,
  title,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  title?: string;
}) {
  return (
    <label
      className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none"
      title={title}
    >
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="accent-[var(--accent-primary)] cursor-pointer"
      />
      <span>{label}</span>
    </label>
  );
}
