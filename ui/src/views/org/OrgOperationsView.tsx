/**
 * Operations-Übersicht: Organigramm & Teams, Budgets & Concurrency,
 * Projekt-Zentrale & Output-Economics.
 *
 * Route: `/org` (registriert in `ui/src/views/registry.tsx` via `lazy()`).
 *
 * Konsumierte Endpunkte (read-only bzw. admin-gated, **nicht verändert**):
 *  - `GET  /api/operations/org-chart`
 *  - `GET  /api/operations/org-hierarchy`
 *  - `POST /api/operations/org-hierarchy`      (admin → 503)
 *  - `DELETE /api/operations/org-hierarchy`    (admin → 503, 2-Stufen-Confirm)
 *  - `GET  /api/operations/org/budgets`
 *  - `POST /api/operations/org/budgets`        (admin → 503, 409 bei Cap-Opt-out)
 *  - `GET  /api/operations/governance/concurrency`
 *  - `POST /api/operations/governance/concurrency` (admin → 503)
 *  - `GET  /api/operations/projects/overview`
 *  - `GET  /api/operations/projects/{id}/files`
 *  - `GET  /api/operations/kpi/output-economics`
 *
 * Design: ausschließlich Tokens aus `tokens.css` und Primitives aus
 * `@/components/ui`. Kein `dangerouslySetInnerHTML`, kein `style={{…}}` —
 * Fortschritts- und Anteilsbalken setzen ihre Breite imperativ per
 * `node.style.setProperty("width", …)`, weil die Primitives kein `style`-Prop
 * anbieten.
 */

import React, { useCallback, useMemo } from "react";
import { Coins, Network, Wallet } from "lucide-react";
import { Badge, Button, Tabs, type TabItem } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import type { OrgHierarchyData, RoleBudgetPolicyPayload } from "@/lib/api";
import { BudgetsPanel } from "./BudgetsPanel";
import { GateBanner } from "./Feedback";
import { OrgHierarchyPanel } from "./OrgHierarchyPanel";
import { ProjectsOverviewPanel } from "./ProjectsOverviewPanel";
import { isAdminGated } from "./errors";
import { concurrencyFromResponse, useOrgActions } from "./useOrgActions";
import { useOrgOperations } from "./useOrgOperations";
import { ORG_CHART_API, type OrgTab, type TFn } from "./shared";

export default function OrgOperationsView() {
  const { t, lang } = useI18n();
  const typedT = t as unknown as TFn;

  const controller = useOrgOperations();
  const actions = useOrgActions(controller.applyBudgets);

  const [tab, setTab] = React.useState<OrgTab>("org");

  const chartCount = controller.data.chart?.teams?.length ?? 0;
  const pausedCount = controller.data.budgets?.paused_roles_count ?? 0;
  const projectCount = controller.data.projects?.total ?? 0;

  /** Ein Berechtigungsfehler auf irgendeinem Schreibpfad blendet den Hinweis ein. */
  const showGate = useMemo(
    () =>
      isAdminGated(controller.data.errors.chart) ||
      isAdminGated(controller.data.errors.hierarchy) ||
      isAdminGated(controller.data.errors.budgets),
    [controller.data.errors],
  );

  const handleSaveHierarchy = useCallback(
    async (payload: Parameters<typeof actions.saveHierarchy>[0]) => {
      const result = await actions.saveHierarchy(payload);
      return result.ok;
    },
    [actions],
  );

  const handleResetHierarchy = useCallback(async (): Promise<OrgHierarchyData | null> => {
    const result = await actions.resetHierarchy();
    if (result.ok && result.data) {
      controller.applyHierarchy(result.data, false);
      return result.data;
    }
    return null;
  }, [actions, controller]);

  const handleSaveBudget = useCallback(
    async (payload: RoleBudgetPolicyPayload) => {
      const result = await actions.saveBudget(payload);
      return result.ok;
    },
    [actions],
  );

  const handleSaveConcurrency = useCallback(
    async (maxTasks: number) => {
      const result = await actions.saveConcurrency({ max_tasks: maxTasks });
      if (!result.ok) return false;
      const next = concurrencyFromResponse(result.data, controller.data.concurrency);
      if (next) controller.applyConcurrency(next);
      return true;
    },
    [actions, controller],
  );

  const tabs = useMemo<ReadonlyArray<TabItem<OrgTab>>>(
    () => [
      {
        id: "org",
        label: typedT("view.operations.org_title", "Organigramm & Teams"),
        title: typedT(
          "ui.org.tab_org_title",
          "Organigramm, Teams und Hierarchie lesen und speichern",
        ),
        icon: <Network className="w-3.5 h-3.5" />,
        badge: chartCount > 0 ? chartCount : undefined,
      },
      {
        id: "budgets",
        label: typedT("ui.org.tab_budgets", "Budgets & Concurrency"),
        title: typedT(
          "ui.org.tab_budgets_title",
          "Budget-Grenzen pro Rolle und Concurrency-Throttle",
        ),
        icon: <Wallet className="w-3.5 h-3.5" />,
        badge: pausedCount > 0 ? pausedCount : undefined,
      },
      {
        id: "projects",
        label: typedT("ui.ops.badge", "Projekt-Zentrale"),
        title: typedT(
          "ui.ops.tab_title_operations",
          "Projekt-Karten, Dateien und Output-Economics",
        ),
        icon: <Coins className="w-3.5 h-3.5" />,
        badge: projectCount > 0 ? projectCount : undefined,
      },
    ],
    [typedT, chartCount, pausedCount, projectCount],
  );

  const isLoading = controller.isInitialLoading;
  const reloadAll = useCallback(() => {
    void controller.reload();
  }, [controller]);

  const reloadConcurrency = useCallback(() => {
    void controller.reload();
  }, [controller]);

  return (
    <div className="flex flex-col gap-3 p-3 h-full min-h-0 overflow-y-auto">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h1 className="text-base font-bold text-[var(--text-primary)]">
            {typedT("view.operations.org_title", "Organigramm & Teams")}
          </h1>
          <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
            {typedT(
              "ui.org.subtitle",
              "Hierarchie, Rollen-Budgets, Concurrency-Drosselung und Projekt-Zentrale an einem Ort.",
            )}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {controller.data.budgets && (
            <Badge tone={pausedCount > 0 ? "danger" : "success"}>
              {typedT("ui.org.header_budget_state", "{count} Rollen gestoppt", {
                count: pausedCount,
              })}
            </Badge>
          )}
          {controller.data.concurrency && (
            <Badge tone="info">
              {typedT("ui.org.header_concurrency", "{count} Max-Tasks", {
                count: controller.data.concurrency.max_tasks,
              })}
            </Badge>
          )}
          <Button
            variant="secondary"
            size="sm"
            onClick={reloadAll}
            disabled={isLoading}
            title={typedT("view.operations.title_refresh", "Aktualisieren")}
          >
            {isLoading
              ? typedT("common.loading", "Lädt...")
              : typedT("common.refresh", "Aktualisieren")}
          </Button>
        </div>
      </header>

      {showGate && <GateBanner t={typedT} />}

      <Tabs items={tabs} value={tab} onChange={setTab} className="self-start" />

      <div className="flex-1 min-h-0">
        {tab === "org" && (
          <OrgHierarchyPanel
            t={typedT}
            lang={lang}
            chart={controller.data.chart}
            hierarchyData={controller.data.hierarchy?.data ?? null}
            hierarchyCustom={controller.data.hierarchy?.custom ?? false}
            loading={Boolean(controller.loading.reload)}
            chartError={controller.data.errors.chart}
            hierarchyError={controller.data.errors.hierarchy}
            saving={actions.savingHierarchy}
            resetting={actions.resettingHierarchy}
            onReload={reloadAll}
            onSave={handleSaveHierarchy}
            onReset={handleResetHierarchy}
          />
        )}

        {tab === "budgets" && (
          <BudgetsPanel
            t={typedT}
            lang={lang}
            budgets={controller.data.budgets}
            concurrency={controller.data.concurrency}
            loadingBudgets={Boolean(controller.loading.reload)}
            loadingConcurrency={Boolean(controller.loading.concurrency)}
            budgetsError={controller.data.errors.budgets}
            concurrencyError={controller.data.errors.concurrency}
            savingBudget={actions.savingBudget}
            savingConcurrency={actions.savingConcurrency}
            onSaveBudget={handleSaveBudget}
            onSaveConcurrency={handleSaveConcurrency}
            onReloadConcurrency={reloadConcurrency}
          />
        )}

        {tab === "projects" && (
          <ProjectsOverviewPanel
            t={typedT}
            lang={lang}
            projects={controller.data.projects}
            economics={controller.data.economics}
            loadingProjects={Boolean(controller.loading.projects || controller.loading.reload)}
            loadingEconomics={Boolean(controller.loading.economics)}
            projectsError={controller.data.errors.projects}
            economicsError={controller.data.errors.economics}
            onReloadProjects={() => void controller.reloadProjects()}
            onReloadEconomics={controller.reloadEconomics}
          />
        )}
      </div>

      <footer className="pt-1 text-[10px] font-mono text-[var(--text-muted)]">
        {typedT("ui.org.footer_source", "Quellen: {chart} · {hierarchy} · {budgets} · {projects}", {
          chart: ORG_CHART_API,
          hierarchy: "/api/operations/org-hierarchy",
          budgets: "/api/operations/org/budgets",
          projects: "/api/operations/projects/overview",
        })}
      </footer>
    </div>
  );
}
