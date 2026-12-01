/**
 * Schreib-Aktionen der Operations-Übersicht.
 *
 * Nur drei Endpunkte sind mutierend und **alle** laufen über
 * `require_admin_or_503()` (→ HTTP 503 ohne Admin-Rolle) plus die Router-
 * Dependency `forbid_viewer_writes` (→ 403 im Betrachter-Modus). Die Hooks
 * geben deshalb nie Exceptions nach oben, sondern liefern ein Ergebnisobjekt,
 * das die Panels in ein Banner übersetzen.
 *
 * Der `DELETE /org-hierarchy` (Reset auf die 6 Standard-Teams) wird bewusst
 * NICHT hier bestätigt — die Zwei-Stufen-Bestätigung lebt im Panel und ruft
 * diese Funktion erst nach der zweiten Zustimmung.
 */

import { useCallback, useState } from "react";
import { apiFetch } from "@/lib/api";
import type {
  ConcurrencySettings,
  ConcurrencyUpdatePayload,
  ConcurrencyUpdateResponse,
  OrgHierarchyData,
  OrgHierarchyResetResponse,
  OrgHierarchySavePayload,
  OrgHierarchySaveResponse,
  RoleBudgetPolicyPayload,
  RoleBudgetPolicyResponse,
  RoleBudgetsResponse,
} from "@/lib/api";
import { toOrgError, type OrgError } from "./errors";
import {
  CONCURRENCY_API,
  ORG_HIERARCHY_API,
  ORG_WRITE_TIMEOUT_MS,
  ROLE_BUDGETS_API,
} from "./shared";

export interface ActionResult<T> {
  ok: boolean;
  data?: T;
  error?: OrgError;
}

/** Zwei-Stufen-Bestätigung: `"reset-idle"` → `"reset-armed"` → bestätigt. */
export type ConfirmStep = "idle" | "armed";

export interface OrgActions {
  savingHierarchy: boolean;
  resettingHierarchy: boolean;
  savingBudget: boolean;
  savingConcurrency: boolean;
  saveHierarchy: (
    payload: OrgHierarchySavePayload,
  ) => Promise<ActionResult<OrgHierarchySaveResponse>>;
  resetHierarchy: () => Promise<ActionResult<OrgHierarchyData>>;
  saveBudget: (
    payload: RoleBudgetPolicyPayload,
  ) => Promise<ActionResult<RoleBudgetPolicyResponse>>;
  saveConcurrency: (
    payload: ConcurrencyUpdatePayload,
  ) => Promise<ActionResult<ConcurrencyUpdateResponse>>;
}

export function useOrgActions(onBudgetsChanged?: (budgets: RoleBudgetsResponse) => void): OrgActions {
  const [savingHierarchy, setSavingHierarchy] = useState(false);
  const [resettingHierarchy, setResettingHierarchy] = useState(false);
  const [savingBudget, setSavingBudget] = useState(false);
  const [savingConcurrency, setSavingConcurrency] = useState(false);

  const saveHierarchy = useCallback(
    async (payload: OrgHierarchySavePayload): Promise<ActionResult<OrgHierarchySaveResponse>> => {
      setSavingHierarchy(true);
      try {
        const response = await apiFetch<OrgHierarchySaveResponse>(ORG_HIERARCHY_API, {
          method: "POST",
          body: payload,
          timeoutMs: ORG_WRITE_TIMEOUT_MS,
        });
        return { ok: true, data: response };
      } catch (error) {
        return { ok: false, error: toOrgError(error) };
      } finally {
        setSavingHierarchy(false);
      }
    },
    [],
  );

  const resetHierarchy = useCallback(async (): Promise<ActionResult<OrgHierarchyData>> => {
    setResettingHierarchy(true);
    try {
      const response = await apiFetch<OrgHierarchyResetResponse>(ORG_HIERARCHY_API, {
        method: "DELETE",
        timeoutMs: ORG_WRITE_TIMEOUT_MS,
      });
      if (!response?.data) {
        return {
          ok: false,
          error: { kind: "unknown", status: 0, message: "reset_response_empty" },
        };
      }
      return { ok: true, data: response.data };
    } catch (error) {
      return { ok: false, error: toOrgError(error) };
    } finally {
      setResettingHierarchy(false);
    }
  }, []);

  const saveBudget = useCallback(
    async (payload: RoleBudgetPolicyPayload): Promise<ActionResult<RoleBudgetPolicyResponse>> => {
      setSavingBudget(true);
      try {
        const response = await apiFetch<RoleBudgetPolicyResponse>(ROLE_BUDGETS_API, {
          method: "POST",
          body: payload,
          timeoutMs: ORG_WRITE_TIMEOUT_MS,
        });
        // Der POST liefert nur die geänderte Rolle; die Liste wird neu geladen.
        if (onBudgetsChanged) {
          try {
            const budgets = await apiFetch<RoleBudgetsResponse>(ROLE_BUDGETS_API, {
              timeoutMs: ORG_WRITE_TIMEOUT_MS,
            });
            if (budgets) onBudgetsChanged(budgets);
          } catch {
            /* Der Schreibvorgang war erfolgreich — ein fehlgeschlagener
             * Refresh darf ihn nicht als Fehler erscheinen lassen. */
          }
        }
        return { ok: true, data: response };
      } catch (error) {
        return { ok: false, error: toOrgError(error) };
      } finally {
        setSavingBudget(false);
      }
    },
    [onBudgetsChanged],
  );

  const saveConcurrency = useCallback(
    async (payload: ConcurrencyUpdatePayload): Promise<ActionResult<ConcurrencyUpdateResponse>> => {
      setSavingConcurrency(true);
      try {
        const response = await apiFetch<ConcurrencyUpdateResponse>(CONCURRENCY_API, {
          method: "POST",
          body: payload,
          timeoutMs: ORG_WRITE_TIMEOUT_MS,
        });
        return { ok: true, data: response };
      } catch (error) {
        return { ok: false, error: toOrgError(error) };
      } finally {
        setSavingConcurrency(false);
      }
    },
    [],
  );

  return {
    savingHierarchy,
    resettingHierarchy,
    savingBudget,
    savingConcurrency,
    saveHierarchy,
    resetHierarchy,
    saveBudget,
    saveConcurrency,
  };
}

/** Liefert das aktuelle `ConcurrencySettings`-Objekt nach einem erfolgreichen POST. */
export function concurrencyFromResponse(
  response: ConcurrencyUpdateResponse | undefined,
  previous: ConcurrencySettings | null,
): ConcurrencySettings | null {
  if (!response) return previous;
  const maxTasks = Number(response.max_tasks ?? previous?.max_tasks ?? 0);
  const active = Number(previous?.active_semaphore_slots ?? 0);
  return {
    status: response.status,
    max_tasks: maxTasks,
    active_semaphore_slots: Math.min(active, maxTasks),
    available_slots: Math.max(0, maxTasks - active),
  };
}
