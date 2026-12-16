import { useCallback, useMemo, useState } from "react";
import { RefreshCw, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge, Button, Card, PageHeader, PageShell, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { CacheClearCard } from "@/views/guardian/CacheClearCard";
import { ErrorBanner } from "@/views/guardian/Feedback";
import { GuardianBudgetsPanel } from "@/views/guardian/GuardianBudgetsPanel";
import { GuardianConfigPanel } from "@/views/guardian/GuardianConfigPanel";
import { GuardianOverviewPanel } from "@/views/guardian/GuardianOverviewPanel";
import { GuardianPluginsPanel } from "@/views/guardian/GuardianPluginsPanel";
import { GuardianStatsCards, GuardianStatusStrip } from "@/views/guardian/GuardianStatsCards";
import { useGuardian } from "@/views/guardian/useGuardian";
import {
  SUB_TABS,
  TIMEFRAMES,
  type GuardianSubTab,
  type TimeframeDef,
} from "@/views/guardian/shared";

export function GuardianView() {
  const { t } = useI18n();
  const guardian = useGuardian();
  const [subTab, setSubTab] = useState<GuardianSubTab>("overview");

  const tabs = useMemo<ReadonlyArray<TabItem<GuardianSubTab>>>(
    () => {
      const iconMap: Record<GuardianSubTab, string> = {
        overview: "/static/img/cadre_icons/guardian_overview.png",
        budgets: "/static/img/cadre_icons/finance_analytics.png",
        limits: "/static/img/cadre_icons/guardian_limits.png",
        plugins: "/static/img/cadre_icons/guardian_sessions.png",
      };
      return SUB_TABS.map((def) => ({
        id: def.id,
        label: t(def.labelKey, def.labelFallback),
        title: t(def.titleKey, def.titleFallback),
        icon: <img src={iconMap[def.id]} alt="" className="h-8 w-8 object-contain" />,
        badge:
          def.id === "plugins"
            ? guardian.plugins.filter((plugin) => plugin.enabled).length || undefined
            : undefined,
      }));
    },
    [t, guardian.plugins],
  );

  const reload = useCallback(() => {
    void guardian.reload(true);
  }, [guardian]);

  const healthy = !guardian.statsError && !guardian.configError;

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={t("nav.guardian", "Token Guard")}
          subtitle={t(
            "ui.guardian.header_overview_subtitle",
            "Kostenkontrolle, Schleifenschutz und Echtzeit-Telemetrie aller Agenten",
          )}
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-mono font-bold",
                  healthy
                    ? "bg-[var(--ds-success-soft)] text-[var(--ds-success)] border-[color-mix(in_srgb,var(--ds-success)_40%,transparent)]"
                    : "bg-[var(--ds-warning-soft)] text-[var(--ds-warning)] border-[color-mix(in_srgb,var(--ds-warning)_40%,transparent)]",
                )}
              >
                {healthy ? (
                  <ShieldCheck className="w-2.5 h-2.5" />
                ) : (
                  <ShieldAlert className="w-2.5 h-2.5" />
                )}
                {healthy
                  ? t("view.guardian.status_active", "Wächter aktiv")
                  : t("view.guardian.status_degraded", "Teilweise nicht erreichbar")}
              </span>
              <Badge tone="neutral" className="text-[9.5px]">
                {t("view.guardian.tf_label_total", "Gesamt")}: {guardian.stats?.timeframe ?? guardian.timeframe}
              </Badge>
            </span>
          }
          actions={
            <>
          <div className="inline-flex items-center gap-1 p-1 rounded-[var(--radius-md)] bg-[var(--surface-muted)] border border-[var(--border-subtle)]">
            {TIMEFRAMES.map((frame: TimeframeDef) => (
              <button
                key={frame.id}
                type="button"
                onClick={() => guardian.setTimeframe(frame.id)}
                aria-selected={guardian.timeframe === frame.id}
                className={cn(
                  "px-2.5 py-1 rounded-[var(--radius-sm)] text-[11px] font-semibold transition-colors cursor-pointer",
                  guardian.timeframe === frame.id
                    ? "bg-[var(--surface-card)] text-[var(--text-primary)] shadow-[var(--shadow-xs)] border border-[var(--border-subtle)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)] border border-transparent",
                )}
              >
                {t(frame.labelKey, frame.labelFallback)}
              </button>
            ))}
          </div>
            <Button
              size="sm"
              variant="secondary"
              onClick={reload}
              disabled={guardian.refreshing}
              title={t("view.guardian.refresh_title", "Guardian-Telemetrie jetzt aktualisieren")}
            >
              <RefreshCw className={cn("w-3.5 h-3.5", guardian.refreshing && "animate-spin")} />
              {t("view.guardian.refresh", "Aktualisieren")}
            </Button>
            </>
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={subTab}
              onChange={setSubTab}
              aria-label={t("nav.guardian", "Token Guard")}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex-1 min-h-0 archon-scroll overflow-y-auto px-4 pt-3 pb-4 space-y-3">
        {guardian.error && <ErrorBanner error={guardian.error} t={t} />}

        {guardian.loading && !guardian.stats ? (
          <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        ) : (
          <GuardianStatsCards
            t={t}
            stats={guardian.stats}
            config={guardian.config}
            plugins={guardian.plugins}
            loading={guardian.loading}
          />
        )}

        <GuardianStatusStrip t={t} stats={guardian.stats} />

        {guardian.statsError && !guardian.stats && (
          <ErrorBanner error={guardian.statsError} t={t} title={t("view.guardian.stats_error", "Telemetrie nicht erreichbar")} />
        )}
        {guardian.configError && !guardian.config && (
          <ErrorBanner error={guardian.configError} t={t} title={t("view.guardian.config_error", "Guardian-Konfiguration nicht erreichbar")} />
        )}

        {subTab === "overview" && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 items-start">
            <div className="xl:col-span-2 min-w-0">
              <GuardianOverviewPanel t={t} stats={guardian.stats} loading={guardian.loading} />
            </div>
            <div className="space-y-3 min-w-0">
              <GuardianConfigPanel
                t={t}
                config={guardian.config}
                loading={guardian.loading}
                onSaved={reload}
              />
              <CacheClearCard t={t} onCleared={reload} />
            </div>
          </div>
        )}

        {subTab === "budgets" && <GuardianBudgetsPanel />}

        {subTab === "limits" && (
          <div className="grid grid-cols-1 xl:grid-cols-3 gap-3 items-start">
            <div className="xl:col-span-2 min-w-0">
              <GuardianConfigPanel
                t={t}
                config={guardian.config}
                loading={guardian.loading}
                onSaved={reload}
              />
            </div>
            <div className="space-y-3 min-w-0">
              <Card className="p-3 space-y-1.5">
                <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                  {t("view.guardian.throttle_title", "Globaler Task-Drossler & Hardwareschutz (Asyncio Semaphore)")}
                </p>
                <p className="text-[10.5px] text-[var(--text-muted)] leading-snug">
                  {t(
                    "view.guardian.throttle_desc",
                    "Begrenzt die Anzahl gleichzeitig rechnender autonomer Agenten-Tasks und LLM-Aufrufe. Verhindert plötzliche 99% CPU-Spitzen, Pufferüberläufe und System-Einfrieren. Überschüssige Tasks warten geordnet in der FIFO-Warteschlange.",
                  )}
                </p>
              </Card>
              <CacheClearCard t={t} onCleared={reload} />
            </div>
          </div>
        )}

        {subTab === "plugins" && (
          <GuardianPluginsPanel
            t={t}
            plugins={guardian.plugins}
            loading={guardian.loading}
            onChanged={reload}
          />
        )}
      </div>
    </PageShell>
  );
}
