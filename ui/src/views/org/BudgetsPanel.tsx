/**
 * Budgets je Person und die Zahl gleichzeitiger Aufgaben.
 *
 * Gestoppte Rollen stehen oben mit Grund. Limits lassen sich einzeln oder für
 * mehrere Personen auf einmal setzen. Der harte Stopp selbst ist nicht
 * abschaltbar, deshalb steht dazu kein Schalter hier.
 */

import { useMemo, useState } from "react";
import { ListChecks, Pencil, Search, Wallet } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Input, Meter, Pane, Select, Skeleton } from "@/components/ui";
import type { ConcurrencySettings, RoleBudgetEntry, RoleBudgetPolicyPayload, RoleBudgetsResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { BudgetLimitModal } from "./BudgetLimitModal";
import { isPaused, pauseReason, sortRoles, type BudgetSort } from "./budgetReason";
import { ConcurrencyPane } from "./ConcurrencyPane";
import { ErrorBanner } from "./Feedback";
import type { OrgError } from "./errors";
import { formatEur, formatTokens } from "./format";
import { avatarOf } from "./people";
import type { TFn } from "./shared";

const BANNERS = 2;
const COLUMNS = "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-4 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_auto]";

export interface BudgetsPanelProps {
  t: TFn;
  lang: string;
  budgets: RoleBudgetsResponse | null;
  concurrency: ConcurrencySettings | null;
  loadingBudgets: boolean;
  loadingConcurrency: boolean;
  budgetsError?: OrgError;
  concurrencyError?: OrgError;
  savingConcurrency: boolean;
  onSaveBudget: (payload: RoleBudgetPolicyPayload) => Promise<boolean>;
  onSaveConcurrency: (maxTasks: number) => Promise<boolean>;
  /** Bilder aus dem Kader; ohne Angabe gilt das Bild mit der Kennung der Rolle. */
  avatars?: ReadonlyMap<string, string | null | undefined>;
}

function nameOf(role: RoleBudgetEntry): string {
  return role.person_name?.trim() || role.role_name?.trim() || role.agent_id;
}

export function BudgetsPanel({
  t,
  lang,
  budgets,
  concurrency,
  loadingBudgets,
  loadingConcurrency,
  budgetsError,
  concurrencyError,
  savingConcurrency,
  onSaveBudget,
  onSaveConcurrency,
  avatars,
}: BudgetsPanelProps) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<BudgetSort>("usage");
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [editing, setEditing] = useState<RoleBudgetEntry[]>([]);

  const roles = useMemo(() => budgets?.roles ?? [], [budgets]);
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      sortRoles(
        roles.filter((r) => `${nameOf(r)} ${r.agent_id} ${r.role_name ?? ""} ${r.category ?? ""}`.toLowerCase().includes(needle)),
        sort,
      ),
    [roles, needle, sort],
  );
  const paused = useMemo(() => sortRoles(roles.filter(isPaused), "usage"), [roles]);
  const src = (role: RoleBudgetEntry) => avatarOf({ id: role.agent_id, avatar: avatars?.get(role.agent_id) });
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const allPicked = picked !== null && visible.length > 0 && visible.every((r) => picked.has(r.agent_id));

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        {paused.slice(0, BANNERS).map((role) => (
          <div key={role.agent_id} className="flex flex-wrap items-center gap-3 rounded-[12px] bg-red-50 px-3.5 py-2.5 text-red-700 dark:bg-red-950/40 dark:text-red-300">
            <Avatar src={src(role)} name={nameOf(role)} size={30} />
            <div className="min-w-0 flex-1 text-[13px]">
              <p className="font-semibold">{nameOf(role)} ist gestoppt</p>
              <p>{pauseReason(role, lang)}</p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => setEditing([role])}>
              <Pencil className="h-3.5 w-3.5" />
              Limit ändern
            </Button>
          </div>
        ))}
        {paused.length > BANNERS ? (
          <p className="text-xs text-[var(--ds-text-muted)]">Weitere {paused.length - BANNERS} gestoppte Rollen stehen oben in der Liste.</p>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          <span className="w-[230px]">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rolle oder Person suchen"
              aria-label="Rolle oder Person suchen"
              leadingIcon={<Search className="h-3.5 w-3.5" />}
            />
          </span>
          <Select aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as BudgetSort)}>
            <option value="usage">Sortiert nach Verbrauch</option>
            <option value="name">Sortiert nach Name</option>
            <option value="limit">Sortiert nach Limit</option>
          </Select>
          <span className="ml-auto flex items-center gap-2">
            {picked ? (
              <>
                <Button variant="ghost" onClick={() => setPicked(null)}>
                  Abbrechen
                </Button>
                <Button variant="primary" disabled={!picked.size} onClick={() => setEditing(roles.filter((r) => picked.has(r.agent_id)))}>
                  Limit für {picked.size} setzen
                </Button>
              </>
            ) : (
              <Button variant="secondary" disabled={!roles.length} onClick={() => setPicked(new Set())}>
                <ListChecks className="h-4 w-4" />
                Limit für mehrere setzen
              </Button>
            )}
          </span>
        </div>

        <ErrorBanner error={budgetsError} t={t} />

        <Pane className="min-h-0 flex-initial overflow-y-auto">
          {loadingBudgets && !roles.length ? (
            <div className="space-y-2 p-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 rounded-[10px]" />
              ))}
            </div>
          ) : !visible.length ? (
            <EmptyState icon={<Wallet className="h-4 w-4" />} title="Niemand gefunden" description={needle ? "Versuche einen anderen Namen." : "Es sind noch keine Budgets geladen."} />
          ) : (
            <>
              <div className={cn(COLUMNS, "sticky top-0 z-10 border-b border-[var(--ds-border)] bg-[var(--ds-bg-surface)] py-2.5 text-xs text-[var(--ds-text-muted)]")}>
                <span className="flex items-center gap-3">
                  {picked ? (
                    <input
                      type="checkbox"
                      aria-label="Alle sichtbaren auswählen"
                      checked={allPicked}
                      onChange={() => setPicked(allPicked ? new Set() : new Set(visible.map((r) => r.agent_id)))}
                      className="h-4 w-4 cursor-pointer accent-[var(--ds-text-primary)]"
                    />
                  ) : null}
                  Person
                </span>
                <span className="hidden md:block">Kosten heute</span>
                <span className="hidden md:block">Tokens heute</span>
                <span className="w-[52px]" />
              </div>
              {visible.map((role) => {
                const stopped = isPaused(role);
                const usage = Math.max(role.cost_utilization_pct, 0);
                const costs = `${formatEur(role.cost_eur_today, lang)} von ${formatEur(role.daily_cost_limit_eur, lang)}`;
                const tokens = `${formatTokens(role.tokens_used_today, lang)} von ${formatTokens(role.daily_token_budget, lang)}`;
                return (
                  <div key={role.agent_id} className={cn(COLUMNS, "border-b border-[var(--ds-border)] py-2 last:border-b-0")}>
                    <span className="flex min-w-0 items-center gap-3">
                      {picked ? (
                        <input
                          type="checkbox"
                          aria-label={`${nameOf(role)} auswählen`}
                          checked={picked.has(role.agent_id)}
                          onChange={() => toggle(role.agent_id)}
                          className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--ds-text-primary)]"
                        />
                      ) : null}
                      <Avatar src={src(role)} name={nameOf(role)} size={30} />
                      <span className="min-w-0">
                        <span className="flex items-center gap-2 text-[13px] font-semibold">
                          <span className="truncate" title={role.agent_id}>
                            {nameOf(role)}
                          </span>
                          {stopped ? <Chip tone="bad">Gestoppt</Chip> : role.budget_status === "warning" ? <Chip tone="warn">Fast erreicht</Chip> : null}
                          {role.ephemeral ? <Chip title="Von einem Agenten für eine Aufgabe eingestellt">auf Zeit</Chip> : null}
                        </span>
                        <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">{(role.category || role.role_name || "").replace(/^\d+\.\s*/, "")}</span>
                        <span className="block text-[11.5px] text-[var(--ds-text-muted)] md:hidden">
                          {costs}, {tokens} Tokens
                        </span>
                      </span>
                    </span>
                    <span className="hidden items-center gap-3 text-[13px] md:flex">
                      <Meter percent={usage} tone={stopped ? "bad" : usage >= 80 ? "warn" : undefined} className="w-14 shrink-0" />
                      <span className="whitespace-nowrap">{costs}</span>
                    </span>
                    <span className="hidden text-[13px] whitespace-nowrap text-[var(--ds-text-muted)] md:block">{tokens}</span>
                    <button
                      type="button"
                      onClick={() => setEditing([role])}
                      aria-label={`Limit von ${nameOf(role)} ändern`}
                      className="w-[52px] cursor-pointer text-right text-[13px] font-medium text-[var(--ds-text-secondary)] hover:text-[var(--ds-text-primary)] hover:underline"
                    >
                      Ändern
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </Pane>
      </div>

      <ConcurrencyPane t={t} concurrency={concurrency} loading={loadingConcurrency} error={concurrencyError} saving={savingConcurrency} onSave={onSaveConcurrency} />

      {editing.length ? (
        <BudgetLimitModal
          roles={editing}
          nameOf={nameOf}
          onClose={() => {
            setEditing([]);
            setPicked(null);
          }}
          onSave={onSaveBudget}
        />
      ) : null}
    </div>
  );
}
