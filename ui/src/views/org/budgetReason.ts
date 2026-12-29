import type { RoleBudgetEntry } from "@/lib/api";
import { formatEur, formatTokens } from "./format";

export function isPaused(role: RoleBudgetEntry): boolean {
  return role.budget_status === "paused_budget";
}

/** Warum eine Rolle ruht, in einem Satz. */
export function pauseReason(role: RoleBudgetEntry, lang: string): string {
  const day = role.daily_cost_limit_eur;
  const month = role.monthly_cost_limit_eur;
  if (day <= 0 && month !== undefined && month <= 0) return "Tages- und Monatslimit stehen auf 0,00 €, deshalb ruht die Arbeit.";
  if (day <= 0) return "Das Tageslimit steht auf 0,00 €, deshalb ruht die Arbeit.";
  if (month !== undefined && month <= 0) return "Das Monatslimit steht auf 0,00 €, deshalb ruht die Arbeit.";
  if (role.cost_eur_today >= day) return `Das Tageslimit von ${formatEur(day, lang)} ist erreicht.`;
  if (role.tokens_used_today >= role.daily_token_budget)
    return `Das Tageslimit von ${formatTokens(role.daily_token_budget, lang)} Tokens ist erreicht.`;
  if (month !== undefined && (role.cost_eur_month ?? 0) >= month) return `Das Monatslimit von ${formatEur(month, lang)} ist erreicht.`;
  return "Diese Rolle wurde ausdrücklich angehalten und wartet auf eine Freigabe.";
}

export type BudgetSort = "usage" | "name" | "limit";

export function sortRoles(roles: ReadonlyArray<RoleBudgetEntry>, sort: BudgetSort): RoleBudgetEntry[] {
  const name = (r: RoleBudgetEntry) => r.person_name || r.role_name || r.agent_id;
  const byName = (a: RoleBudgetEntry, b: RoleBudgetEntry) => name(a).localeCompare(name(b));
  const rank: Record<BudgetSort, (a: RoleBudgetEntry, b: RoleBudgetEntry) => number> = {
    usage: (a, b) => b.cost_eur_today - a.cost_eur_today || b.tokens_used_today - a.tokens_used_today || byName(a, b),
    limit: (a, b) => b.daily_cost_limit_eur - a.daily_cost_limit_eur || byName(a, b),
    name: byName,
  };
  // Gestoppte Rollen stehen immer oben.
  return [...roles].sort((a, b) => Number(isPaused(b)) - Number(isPaused(a)) || rank[sort](a, b));
}
