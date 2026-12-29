/** Reiter „Organisation“: Organigramm und Budgets. */

import { useCallback, useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import { Button, Chip, Modal, Tabs } from "@/components/ui";
import { apiFetch, type OrgHierarchyResponse, type OrgHierarchySavePayload, type RoleBudgetPolicyPayload } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { BudgetsPanel } from "./BudgetsPanel";
import { EconomicsKpiBar } from "./EconomicsKpiBar";
import { GateBanner } from "./Feedback";
import { isAdminGated } from "./errors";
import { formatEur, formatTokens } from "./format";
import { withPositions } from "./orgLayout";
import { OrgHierarchyPanel } from "./OrgHierarchyPanel";
import { ORG_HIERARCHY_API, ORG_READ_TIMEOUT_MS, type OrgTab, type TFn } from "./shared";
import { concurrencyFromResponse, useOrgActions } from "./useOrgActions";
import { useOrgOperations } from "./useOrgOperations";

export default function OrgOperationsView({ onSummary }: { onSummary?: (text: string) => void }) {
  const { t, lang } = useI18n();
  const typedT = t as unknown as TFn;
  const controller = useOrgOperations();
  const actions = useOrgActions(controller.applyBudgets);
  const [tab, setTab] = useState<OrgTab>("org");
  const [costs, setCosts] = useState(false);
  const { data, reload, applyHierarchy, applyConcurrency } = controller;
  const { saveHierarchy, resetHierarchy, saveBudget, saveConcurrency } = actions;

  useEffect(() => {
    const onSync = () => void reload();
    window.addEventListener("archon:sync", onSync);
    return () => window.removeEventListener("archon:sync", onSync);
  }, [reload]);

  const budgets = data.budgets;
  const teams = data.chart?.teams.length ?? 0;
  useEffect(() => {
    if (!budgets) return;
    const extra = budgets.paused_roles_count ? `${budgets.paused_roles_count} gestoppt` : `${teams} Teams`;
    onSummary?.(`${budgets.total_roles} Rollen, ${extra}`);
  }, [budgets, teams, onSummary]);

  /** Ein Berechtigungsfehler beim Laden blendet den Hinweis ein. */
  const showGate = isAdminGated(data.errors.chart) || isAdminGated(data.errors.hierarchy) || isAdminGated(data.errors.budgets);

  const handleSaveHierarchy = useCallback(
    async ({ nodes, links }: Pick<OrgHierarchySavePayload, "nodes" | "links">) => {
      try {
        // Frisch laden: sonst schreibt eine lang offene Seite alte Namen und Avatare in die Profile zurück.
        const now = await apiFetch<OrgHierarchyResponse>(ORG_HIERARCHY_API, { timeoutMs: ORG_READ_TIMEOUT_MS });
        const next = { ...now.data, nodes: withPositions(now.data.nodes, nodes), links };
        const result = await saveHierarchy({
          nodes: next.nodes,
          links,
          canvas_width: next.canvas_width,
          canvas_height: next.canvas_height,
        });
        if (result.ok) applyHierarchy(next, true);
        return result.ok;
      } catch {
        return false;
      }
    },
    [saveHierarchy, applyHierarchy],
  );

  const handleReset = useCallback(async () => {
    const result = await resetHierarchy();
    if (!result.ok || !result.data) return null;
    applyHierarchy(result.data, false);
    return result.data;
  }, [resetHierarchy, applyHierarchy]);

  const handleSaveBudget = useCallback(async (payload: RoleBudgetPolicyPayload) => (await saveBudget(payload)).ok, [saveBudget]);

  const handleSaveConcurrency = useCallback(
    async (maxTasks: number) => {
      const result = await saveConcurrency({ max_tasks: maxTasks });
      const next = result.ok ? concurrencyFromResponse(result.data, data.concurrency) : null;
      if (next) applyConcurrency(next);
      return result.ok;
    },
    [saveConcurrency, applyConcurrency, data.concurrency],
  );

  const avatars = useMemo(() => new Map(data.hierarchy?.data?.nodes?.map((n) => [n.id, n.avatar] as const)), [data.hierarchy]);

  const head = (
    <Tabs
      aria-label="Bereich"
      items={[
        { id: "org" as const, label: "Organigramm" },
        { id: "budgets" as const, label: "Budgets", badge: budgets?.paused_roles_count || undefined },
      ]}
      value={tab}
      onChange={setTab}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 px-5 pt-1 pb-3">
      {showGate ? <GateBanner t={typedT} /> : null}
      <div className={tab === "org" ? "min-h-0 flex-1" : "hidden"}>
        <OrgHierarchyPanel
          t={typedT}
          lang={lang}
          head={head}
          chart={data.chart}
          hierarchyData={data.hierarchy?.data ?? null}
          hierarchyCustom={data.hierarchy?.custom ?? false}
          budgets={budgets?.roles ?? []}
          loading={Boolean(controller.loading.reload)}
          chartError={data.errors.chart}
          hierarchyError={data.errors.hierarchy}
          saving={actions.savingHierarchy}
          onSave={handleSaveHierarchy}
          onReset={handleReset}
        />
      </div>
      {tab === "budgets" ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            {head}
            <span className="ml-auto flex items-center gap-2">
              <Chip>Heute {formatEur(budgets?.total_cost_eur_today, lang)}</Chip>
              <Chip>{formatTokens(budgets?.total_tokens_today, lang)} Tokens</Chip>
              <Button variant="secondary" onClick={() => setCosts(true)}>
                <BarChart3 className="h-4 w-4" />
                Kosten je Ergebnis
              </Button>
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <BudgetsPanel
              t={typedT}
              lang={lang}
              budgets={budgets}
              concurrency={data.concurrency}
              loadingBudgets={Boolean(controller.loading.reload)}
              loadingConcurrency={Boolean(controller.loading.reload)}
              budgetsError={data.errors.budgets}
              concurrencyError={data.errors.concurrency}
              savingConcurrency={actions.savingConcurrency}
              onSaveBudget={handleSaveBudget}
              onSaveConcurrency={handleSaveConcurrency}
              avatars={avatars}
            />
          </div>
        </>
      ) : null}
      {costs ? (
        <Modal open onClose={() => setCosts(false)} size="lg" title="Kosten je Ergebnis" subtitle="Was fertige Aufgaben gekostet haben, geschätzt und tatsächlich">
          <EconomicsKpiBar
            t={typedT}
            lang={lang}
            economics={data.economics}
            loading={Boolean(controller.loading.economics)}
            error={data.errors.economics}
            onReload={controller.reloadEconomics}
            nameOf={(id) => data.projects?.all?.find((p) => p.id === id)?.title ?? id}
          />
        </Modal>
      ) : null}
    </div>
  );
}
