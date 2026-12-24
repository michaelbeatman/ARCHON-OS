import { Activity, Coins, Moon, Puzzle, type LucideIcon, TrendingUp, Zap } from "lucide-react";
import { Badge, Card, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { GuardianConfig, GuardianPlugin, GuardianStats } from "@/lib/api";
import {
  formatCost,
  formatInt,
  type TFn,
} from "@/views/guardian/shared";

export interface GuardianStatsCardsProps {
  t: TFn;
  stats: GuardianStats | null;
  config: GuardianConfig | null;
  plugins: GuardianPlugin[];
  loading: boolean;
}

interface KpiDef {
  id: string;
  label: string;
  value: string;
  /** Sub-line under the value. */
  meta?: string;
  icon: LucideIcon;
  tone: "accent" | "success" | "warning" | "info";
}

const TONE_BG: Record<KpiDef["tone"], string> = {
  accent: "bg-[var(--accent-soft)] text-[var(--accent-primary)]",
  success: "bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning: "bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  info: "bg-[var(--status-info-bg)] text-[var(--status-info)]",
};

export function GuardianStatsCards({ t, stats, config, plugins, loading }: GuardianStatsCardsProps) {
  const topProfile = stats?.profiles?.[0];
  const activePlugins = plugins.filter((plugin) => plugin.enabled).length;
  const dailyBudget = config?.budget?.daily_budget ?? 2.0;
  const spentToday = stats?.grand_total_cost ?? 0;
  const budgetRatio = dailyBudget > 0 ? spentToday / dailyBudget : 0;

  const cards: KpiDef[] = [
    {
      id: "tokens",
      label: t("view.guardian.th_tokens", "Tokens"),
      value: formatInt(stats?.grand_total_tokens),
      meta: t("view.guardian.label_in_period", "im Zeitraum"),
      icon: Zap,
      tone: "accent",
    },
    {
      id: "calls",
      label: t("view.guardian.th_calls", "Calls"),
      value: t("ui.guardian.calls_value", "{value} Calls", { value: formatInt(stats?.grand_total_calls) }),
      meta: `${formatInt(stats?.sessions?.length)} ${t("view.guardian.tab_sessions", "Sessions")}`,
      icon: Activity,
      tone: "info",
    },
    {
      id: "cost",
      label: t("view.guardian.th_cost", "Kosten ($)"),
      value: formatCost(stats?.grand_total_cost, 2),
      meta: t("view.guardian.label_daily_budget", "Tages-Budget:") + ` ${formatCost(dailyBudget, 2)}`,
      icon: Coins,
      tone: budgetRatio >= 0.85 ? "warning" : "success",
    },
    {
      id: "top",
      label: t("view.guardian.kpi_top_label", "Top-Verursacher"),
      value: topProfile?.profile ?? t("ui.guardian.no_data", "Keine Daten"),
      meta: topProfile
        ? t("ui.guardian.tokens_value", "{value} Tokens", { value: formatInt(topProfile.total_tokens) })
        : t("ui.guardian.no_data", "Keine Daten"),
      icon: TrendingUp,
      tone: "success",
    },
    {
      id: "idle",
      label: t("view.guardian.idle_label", "Inaktiv:"),
      value: stats?.idle_str || "—",
      meta: t("view.guardian.idle_hint", "Zeit seit dem letzten Tokenverbrauch"),
      icon: Moon,
      tone: "info",
    },
    {
      id: "plugins",
      label: t("view.guardian.kpi_plugins_label", "Aktive Plugins"),
      value: `${activePlugins} / ${plugins.length}`,
      meta: t("view.guardian.plugins_title", "Erweiterungen & Module"),
      icon: Puzzle,
      tone: "accent",
    },
  ];

  if (loading && !stats) {
    return (
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
        {cards.map((card) => (
          <Card key={card.id} className="p-3 space-y-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-2.5 w-24" />
          </Card>
        ))}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <Card key={card.id} className="p-3 flex flex-col gap-1.5 min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-xs uppercase tracking-wide font-semibold text-[var(--text-muted)] truncate">
                {card.label}
              </span>
              <span
                className={cn(
                  "w-5 h-5 rounded-[var(--radius-sm)] flex items-center justify-center shrink-0",
                  TONE_BG[card.tone],
                )}
              >
                <Icon className="w-3 h-3" />
              </span>
            </div>
            <div
              className="text-[15px] font-bold font-mono font-sans! tabular-nums text-[var(--text-primary)] truncate select-text"
              title={card.value}
            >
              {card.value}
            </div>
            {card.meta && (
              <div className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate" title={card.meta}>
                {card.meta}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

/** Small status strip: idle badge + "Stand: HH:MM:SS" + window note. */
export function GuardianStatusStrip({ t, stats }: { t: TFn; stats: GuardianStats | null }) {
  return (
    <div className="flex items-center gap-2 flex-wrap text-xs font-mono font-sans! text-[var(--text-muted)]">
      <Badge tone={stats?.idle_seconds ? "info" : "success"} className="text-xs">
        {stats?.idle_str || "—"}
      </Badge>
      <span className="select-text">
        {t("ui.guardian.stand_label", "Stand: {time}", { time: stats?.checked_at || "—" })}
      </span>
      <span className="select-text">
        {t("view.guardian.last_activity", "Letzte Aktivität: {time}", {
          time: stats?.last_activity_str || "—",
        })}
      </span>
      {stats?.window_note && (
        <span className="hidden xl:inline truncate max-w-[46ch]" title={stats.window_note}>
          {stats.window_note}
        </span>
      )}
    </div>
  );
}
