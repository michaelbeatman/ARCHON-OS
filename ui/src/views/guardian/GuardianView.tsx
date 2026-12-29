import { useCallback, useEffect, useState } from "react";
import { Gauge, Puzzle, ShieldCheck, Wallet } from "lucide-react";
import { PageHeader, PageShell, SyncHeaderButton, Tabs, type TabItem } from "@/components/ui";
import { apiFetch, type RoleBudgetEntry, type RoleBudgetPolicyPayload, type RoleBudgetsResponse } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { isPaused } from "@/views/org/budgetReason";
import { ROLE_BUDGETS_API } from "@/views/org/shared";
import { useOrgActions } from "@/views/org/useOrgActions";
import { BudgetTab } from "./BudgetTab";
import { ErrorBanner } from "./Feedback";
import { GuardianPluginsPanel } from "./GuardianPluginsPanel";
import { LimitsTab } from "./LimitsTab";
import { classifyError, type GuardianSubTab } from "./shared";
import { UsageTab } from "./UsageTab";
import { useGuardian } from "./useGuardian";

const TABS: ReadonlyArray<TabItem<GuardianSubTab>> = [
  { id: "overview", label: "Verbrauch", icon: <Gauge className="h-5 w-5" /> },
  { id: "budgets", label: "Budgets", icon: <Wallet className="h-5 w-5" /> },
  { id: "limits", label: "Grenzen", icon: <ShieldCheck className="h-5 w-5" /> },
  { id: "plugins", label: "Module", icon: <Puzzle className="h-5 w-5" /> },
];

export function GuardianView() {
  const { t } = useI18n();
  const guardian = useGuardian();
  const [subTab, setSubTab] = useState<GuardianSubTab>(() => {
    const wanted = new URLSearchParams(window.location.search).get("tab");
    return (TABS.find((tab) => tab.id === wanted)?.id as GuardianSubTab | undefined) ?? "overview";
  });
  const [budgets, setBudgets] = useState<RoleBudgetsResponse | null>(null);
  const [loadingBudgets, setLoadingBudgets] = useState(true);
  const [budgetsError, setBudgetsError] = useState<string | null>(null);

  const loadBudgets = useCallback(async () => {
    setLoadingBudgets(true);
    setBudgetsError(null);
    try {
      setBudgets(await apiFetch<RoleBudgetsResponse>(ROLE_BUDGETS_API, { timeoutMs: 12_000 }));
    } catch (err) {
      setBudgetsError(`Budgets nicht erreichbar: ${classifyError(err).message}`);
    }
    setLoadingBudgets(false);
  }, []);
  useEffect(() => {
    void loadBudgets();
  }, [loadBudgets]);

  const actions = useOrgActions((next) => setBudgets(next));
  const saveBudget = useCallback(
    async (payload: RoleBudgetPolicyPayload) => {
      const result = await actions.saveBudget(payload);
      if (result.ok) void loadBudgets();
      return result.ok;
    },
    [actions, loadBudgets],
  );

  const reload = useCallback(() => {
    void guardian.reload(true);
    void loadBudgets();
  }, [guardian, loadBudgets]);

  const roles: ReadonlyArray<RoleBudgetEntry> = budgets?.roles ?? [];
  const paused = roles.filter(isPaused).length;
  const degraded = Boolean(guardian.statsError || guardian.configError);
  const subtitle: Record<GuardianSubTab, string> = {
    overview: degraded ? "Teilweise nicht erreichbar" : paused ? pausedText(paused) : "Alles im grünen Bereich",
    budgets: paused ? pausedText(paused) : "Wie viel jeder Agent verbrauchen darf",
    limits: "Schutz vor hohen Kosten und Endlosschleifen",
    plugins: "Zusätze des Wächters ein- und ausschalten",
  };

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={t("nav.guardian", "Token Guard")}
          subtitle={subtitle[subTab]}
          actions={
            <SyncHeaderButton onClick={reload} disabled={guardian.refreshing} spinning={guardian.refreshing} title={t("view.guardian.refresh_title", "Jetzt aktualisieren")} />
          }
          tabs={<Tabs variant="tiles" items={TABS} value={subTab} onChange={setSubTab} aria-label={t("nav.guardian", "Token Guard")} />}
        />
      }
    >
      <div className="flex h-full min-h-0 flex-1 flex-col gap-3 px-5 pt-1 pb-3">
        {guardian.statsError && !guardian.stats ? <ErrorBanner error={guardian.statsError} t={t} title={t("view.guardian.stats_error", "Verbrauchsdaten nicht erreichbar")} /> : null}
        {guardian.configError && !guardian.config ? <ErrorBanner error={guardian.configError} t={t} title={t("view.guardian.config_error", "Einstellungen nicht erreichbar")} /> : null}
        <div className="min-h-0 flex-1">
          {subTab === "overview" && (
            <UsageTab stats={guardian.stats} config={guardian.config} loading={guardian.loading} roles={roles} timeframe={guardian.timeframe} onTimeframe={guardian.setTimeframe} />
          )}
          {subTab === "budgets" && (
            <BudgetTab
              roles={roles}
              totals={budgets ? { tokens: budgets.total_tokens_today, cost: budgets.total_cost_eur_today } : null}
              loading={loadingBudgets}
              error={budgetsError}
              onSave={saveBudget}
              onReload={() => void loadBudgets()}
            />
          )}
          {subTab === "limits" && <LimitsTab t={t} config={guardian.config} loading={guardian.loading} onSaved={reload} />}
          {subTab === "plugins" && <GuardianPluginsPanel t={t} plugins={guardian.plugins} loading={guardian.loading} onChanged={reload} />}
        </div>
      </div>
    </PageShell>
  );
}

function pausedText(n: number): string {
  return n === 1 ? "1 Agent ist pausiert" : `${n} Agenten sind pausiert`;
}
