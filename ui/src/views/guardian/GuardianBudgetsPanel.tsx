/**
 * Token Guard Sub-Tab „Budget-Kontrolle“ — bindet das gemeinsame BudgetsPanel
 * (Rollen-Budgets + Concurrency-Throttle) direkt in den Token Guard ein.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  ConcurrencySettings,
  RoleBudgetPolicyPayload,
  RoleBudgetsResponse,
} from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { BudgetsPanel } from "@/views/org/BudgetsPanel";
import { toOrgError, type OrgError } from "@/views/org/errors";
import { CONCURRENCY_API, ROLE_BUDGETS_API, type TFn } from "@/views/org/shared";
import { useOrgActions } from "@/views/org/useOrgActions";

export function GuardianBudgetsPanel() {
  const { t, lang } = useI18n();
  const typedT: TFn = t;

  const [budgets, setBudgets] = useState<RoleBudgetsResponse | null>(null);
  const [concurrency, setConcurrency] = useState<ConcurrencySettings | null>(null);
  const [loadingBudgets, setLoadingBudgets] = useState(true);
  const [loadingConcurrency, setLoadingConcurrency] = useState(true);
  const [budgetsError, setBudgetsError] = useState<OrgError | undefined>(undefined);
  const [concurrencyError, setConcurrencyError] = useState<OrgError | undefined>(undefined);

  const loadBudgets = useCallback(async () => {
    setLoadingBudgets(true);
    setBudgetsError(undefined);
    try {
      const res = await apiFetch<RoleBudgetsResponse>(ROLE_BUDGETS_API, { timeoutMs: 12_000 });
      setBudgets(res);
    } catch (err) {
      setBudgetsError(toOrgError(err));
    } finally {
      setLoadingBudgets(false);
    }
  }, []);

  const loadConcurrency = useCallback(async () => {
    setLoadingConcurrency(true);
    setConcurrencyError(undefined);
    try {
      const res = await apiFetch<ConcurrencySettings>(CONCURRENCY_API, { timeoutMs: 10_000 });
      setConcurrency(res);
    } catch (err) {
      setConcurrencyError(toOrgError(err));
    } finally {
      setLoadingConcurrency(false);
    }
  }, []);

  useEffect(() => {
    void loadBudgets();
    void loadConcurrency();
  }, [loadBudgets, loadConcurrency]);

  const actions = useOrgActions((nextBudgets) => {
    setBudgets(nextBudgets);
  });

  const handleSaveBudget = useCallback(
    async (payload: RoleBudgetPolicyPayload) => {
      const result = await actions.saveBudget(payload);
      if (result.ok) {
        void loadBudgets();
      }
      return result.ok;
    },
    [actions, loadBudgets],
  );

  const handleSaveConcurrency = useCallback(
    async (maxTasks: number) => {
      const result = await actions.saveConcurrency({ max_tasks: maxTasks });
      if (!result.ok) return false;
      const next = result.data;
      if (next && typeof next.max_tasks === "number") {
        setConcurrency((prev) =>
          prev
            ? { ...prev, max_tasks: next.max_tasks }
            : {
                status: "ok",
                max_tasks: next.max_tasks,
                active_semaphore_slots: 0,
                available_slots: next.max_tasks,
              },
        );
      }
      void loadConcurrency();
      return true;
    },
    [actions, loadConcurrency],
  );

  return (
    <BudgetsPanel
      t={typedT}
      lang={lang}
      budgets={budgets}
      concurrency={concurrency}
      loadingBudgets={loadingBudgets}
      loadingConcurrency={loadingConcurrency}
      budgetsError={budgetsError}
      concurrencyError={concurrencyError}
      savingBudget={actions.savingBudget}
      savingConcurrency={actions.savingConcurrency}
      onSaveBudget={handleSaveBudget}
      onSaveConcurrency={handleSaveConcurrency}
      onReloadConcurrency={() => void loadConcurrency()}
    />
  );
}
