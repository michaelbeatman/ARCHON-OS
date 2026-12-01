/**
 * Payload-Builder für `POST /api/operations/org/budgets`.
 *
 * Der Server nimmt `RoleBudgetPolicyUpdateRequest` mit **genau** diesen fünf
 * Feldern; unbekannte Felder würden von Pydantic (``extra="ignore"``) still
 * verworfen. Die Untergrenzen spiegeln `set_role_budget_policy()`
 * (`max(1000, …)`, `max(0.01, …)`, `max(0.10, …)`).
 */

import type { RoleBudgetEntry, RoleBudgetPolicyPayload } from "@/lib/api";
import { clampInt } from "./format";
import {
  DAILY_COST_LIMIT_MIN_EUR,
  DAILY_TOKEN_BUDGET_MIN,
  MONTHLY_COST_LIMIT_MIN_EUR,
} from "./shared";

/** Obergrenzen sind reine Eingabe-Guards der UI (der Server hat keine). */
const DAILY_TOKEN_BUDGET_MAX = 10_000_000;
const DAILY_COST_LIMIT_MAX_EUR = 10_000;
const MONTHLY_COST_LIMIT_MAX_EUR = 100_000;

export interface BudgetDraft {
  agent_id: string;
  daily_token_budget: string;
  daily_cost_limit_eur: string;
  monthly_cost_limit_eur: string;
}

export function draftFromEntry(entry: RoleBudgetEntry): BudgetDraft {
  return {
    agent_id: entry.agent_id,
    daily_token_budget: String(entry.daily_token_budget ?? ""),
    daily_cost_limit_eur: String(entry.daily_cost_limit_eur ?? ""),
    monthly_cost_limit_eur: String(entry.monthly_cost_limit_eur ?? ""),
  };
}

/** Baut den Request-Body mit den **exakten** Feldnamen des Pydantic-Modells. */
export function buildBudgetPayload(draft: BudgetDraft): RoleBudgetPolicyPayload {
  const tokens = Number(draft.daily_token_budget);
  const dailyEur = Number(draft.daily_cost_limit_eur);
  const monthlyEur = Number(draft.monthly_cost_limit_eur);
  return {
    agent_id: draft.agent_id,
    daily_token_budget: clampInt(tokens, DAILY_TOKEN_BUDGET_MIN, DAILY_TOKEN_BUDGET_MAX),
    daily_cost_limit_eur:
      clampInt(dailyEur * 100, DAILY_COST_LIMIT_MIN_EUR * 100, DAILY_COST_LIMIT_MAX_EUR * 100) / 100,
    monthly_cost_limit_eur:
      clampInt(
        monthlyEur * 100,
        MONTHLY_COST_LIMIT_MIN_EUR * 100,
        MONTHLY_COST_LIMIT_MAX_EUR * 100,
      ) / 100,
    // M05: Ein Opt-out senden wir nie — der Server würde es mit 409 beantworten.
    hard_cap_enabled: true,
  };
}

