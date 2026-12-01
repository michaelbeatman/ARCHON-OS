/**
 * Sub-Tab „Budgets & Concurrency".
 *
 * Links die Rollen-Budgets (`GET /api/operations/org/budgets`), rechts der
 * Concurrency-Throttle (`GET /api/operations/governance/concurrency`).
 *
 * Schreibpfade (beide admin-gated → 503 ohne Admin-Rolle, 403 im Betrachter):
 *  - `POST /org/budgets` mit `RoleBudgetPolicyUpdateRequest` — **genau** die
 *    fünf Felder des Modells, kein geratenes Feld. Der Server clampt selbst
 *    (`max(1000, …)`, `max(0.01, …)`, `max(0.10, …)`), die UI clampt identisch.
 *  - `POST /governance/concurrency` mit `{max_tasks}`, geklemmt auf 1–20.
 *
 * `hard_cap_enabled=false` beantwortet der Server mit **409**
 * `HARD_CAP_OPT_OUT_REQUIRES_TEST_FLAG`, solange `ARCHON_ALLOW_HARD_CAP_OFF`
 * nicht gesetzt ist — die Checkbox wird deshalb gar nicht angeboten.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Gauge, PauseCircle, Save, Search, Wallet } from "lucide-react";
import { Badge, Button, Card, CardContent, EmptyState, Input, Skeleton } from "@/components/ui";
import type {
  ConcurrencySettings,
  RoleBudgetEntry,
  RoleBudgetPolicyPayload,
  RoleBudgetsResponse,
} from "@/lib/api";
import { BudgetRow, DraftField, MiniStat, StatCard } from "./BudgetRows";
import { buildBudgetPayload, draftFromEntry, type BudgetDraft } from "./budgetPayloads";
import { ErrorBanner } from "./Feedback";
import type { OrgError } from "./errors";
import { clampInt, formatEur, formatInt, formatTokens } from "./format";
import {
  CONCURRENCY_MAX,
  CONCURRENCY_MIN,
  DAILY_COST_LIMIT_MIN_EUR,
  DAILY_TOKEN_BUDGET_MIN,
  MONTHLY_COST_LIMIT_MIN_EUR,
  type TFn,
} from "./shared";

export interface BudgetsPanelProps {
  t: TFn;
  lang: string;
  budgets: RoleBudgetsResponse | null;
  concurrency: ConcurrencySettings | null;
  loadingBudgets: boolean;
  loadingConcurrency: boolean;
  budgetsError?: OrgError;
  concurrencyError?: OrgError;
  savingBudget: boolean;
  savingConcurrency: boolean;
  onSaveBudget: (payload: RoleBudgetPolicyPayload) => Promise<boolean>;
  onSaveConcurrency: (maxTasks: number) => Promise<boolean>;
  onReloadConcurrency: () => void;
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
  savingBudget,
  savingConcurrency,
  onSaveBudget,
  onSaveConcurrency,
  onReloadConcurrency,
}: BudgetsPanelProps) {
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState<BudgetDraft | null>(null);
  const [maxTasks, setMaxTasks] = useState<number>(CONCURRENCY_MIN);
  const [notice, setNotice] = useState<{ tone: "success" | "danger"; text: string } | null>(null);

  useEffect(() => {
    if (concurrency) setMaxTasks(clampInt(concurrency.max_tasks, CONCURRENCY_MIN, CONCURRENCY_MAX));
  }, [concurrency]);

  const roles = useMemo(() => budgets?.roles ?? [], [budgets]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = needle
      ? roles.filter((role) =>
          [role.agent_id, role.person_name, role.role_name, role.category]
            .map((value) => String(value ?? "").toLowerCase())
            .some((value) => value.includes(needle)),
        )
      : roles;
    // Pausierte Rollen zuerst — das sind die handlungsrelevanten Zeilen.
    return [...list].sort((a, b) => {
      const rank = (role: RoleBudgetEntry) => (role.budget_status === "paused_budget" ? 0 : 1);
      return rank(a) - rank(b);
    });
  }, [roles, query]);

  const handleSaveBudget = useCallback(async () => {
    if (!draft) return;
    const payload = buildBudgetPayload(draft);
    const ok = await onSaveBudget(payload);
    setNotice(
      ok
        ? {
            tone: "success",
            text: t("ui.org.budget_saved", "Budget-Grenzen für {role} gespeichert.", {
              role: payload.agent_id,
            }),
          }
        : {
            tone: "danger",
            text: t("ui.org.budget_save_failed", "Budget konnte nicht gespeichert werden."),
          },
    );
    if (ok) setDraft(null);
  }, [draft, onSaveBudget, t]);

  const handleSaveConcurrency = useCallback(async () => {
    const value = clampInt(maxTasks, CONCURRENCY_MIN, CONCURRENCY_MAX);
    const ok = await onSaveConcurrency(value);
    setNotice(
      ok
        ? {
            tone: "success",
            text: t("ui.org.concurrency_saved", "Concurrency-Limit auf {count} Tasks gesetzt.", {
              count: value,
            }),
          }
        : {
            tone: "danger",
            text: t(
              "ui.org.concurrency_save_failed",
              "Concurrency-Drosselung konnte nicht gespeichert werden.",
            ),
          },
    );
  }, [maxTasks, onSaveConcurrency, t]);

  const pausedCount = budgets?.paused_roles_count ?? 0;

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <StatCard
          label={t("ui.org.budget_roles", "Rollen im Organigramm")}
          value={formatInt(budgets?.total_roles ?? 0, lang)}
        />
        <StatCard
          label={t("ui.org.budget_tokens_today", "Tokens heute")}
          value={formatTokens(budgets?.total_tokens_today ?? 0, lang)}
        />
        <StatCard
          label={t("ui.org.budget_cost_today", "Kosten heute")}
          value={formatEur(budgets?.total_cost_eur_today ?? 0, lang)}
        />
        <StatCard
          label={t("ui.org.budget_paused", "Pausierte Rollen")}
          value={formatInt(pausedCount, lang)}
          tone={pausedCount > 0 ? "danger" : "neutral"}
          icon={<PauseCircle className="w-3.5 h-3.5" />}
        />
      </div>

      {notice && (
        <div
          className={
            notice.tone === "success"
              ? "rounded-[var(--radius-md)] border px-3 py-2 text-xs bg-[var(--status-success-bg)] border-[var(--status-success-border)] text-[var(--status-success)]"
              : "rounded-[var(--radius-md)] border px-3 py-2 text-xs bg-[var(--status-danger-bg)] border-[var(--status-danger-border)] text-[var(--status-danger)]"
          }
        >
          {notice.text}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-3">
        <Card className="xl:col-span-2">
          <CardContent className="p-3 flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <Wallet className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("ui.org.budget_title", "Budget-Grenzen pro Rolle")}
                </p>
              </div>
              <div className="w-56">
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={t("ui.org.budget_search", "Rolle oder Person suchen…")}
                  leadingIcon={<Search className="w-3.5 h-3.5" />}
                  aria-label={t("ui.org.budget_search", "Rolle oder Person suchen…")}
                />
              </div>
            </div>

            <ErrorBanner error={budgetsError} t={t} />

            {loadingBudgets && roles.length === 0 ? (
              <div className="flex flex-col gap-1.5">
                {Array.from({ length: 5 }).map((_, index) => (
                  <Skeleton key={index} className="h-9 rounded-[var(--radius-md)]" />
                ))}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<Wallet className="w-4 h-4" />}
                title={t("ui.org.budget_empty", "Keine Rollen gefunden")}
                description={t(
                  "ui.org.budget_empty_hint",
                  "Der Endpunkt /api/operations/org/budgets hat keine passenden Rollen geliefert.",
                )}
              />
            ) : (
              <div className="flex flex-col divide-y divide-[var(--border-subtle)] max-h-[26rem] overflow-y-auto">
                {filtered.map((role) => (
                  <BudgetRow
                    key={role.agent_id}
                    role={role}
                    t={t}
                    lang={lang}
                    active={draft?.agent_id === role.agent_id}
                    onEdit={() => setDraft(draftFromEntry(role))}
                  />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="flex flex-col gap-3">
          {draft && (
            <Card className="border-[var(--accent-primary)]/40">
              <CardContent className="p-3 flex flex-col gap-2">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("ui.org.budget_edit_title", "Grenzen anpassen: {role}", {
                    role: draft.agent_id,
                  })}
                </p>
                <DraftField
                  label={t("ui.org.field_daily_tokens", "Tages-Token-Budget")}
                  hint={t("ui.org.hint_daily_tokens", "Minimum {min}", {
                    min: formatInt(DAILY_TOKEN_BUDGET_MIN, lang),
                  })}
                  value={draft.daily_token_budget}
                  onChange={(value) => setDraft({ ...draft, daily_token_budget: value })}
                />
                <DraftField
                  label={t("ui.org.field_daily_cost", "Tages-Kostenlimit (€)")}
                  hint={t("ui.org.hint_daily_cost", "Minimum {min} €", {
                    min: DAILY_COST_LIMIT_MIN_EUR,
                  })}
                  value={draft.daily_cost_limit_eur}
                  onChange={(value) => setDraft({ ...draft, daily_cost_limit_eur: value })}
                />
                <DraftField
                  label={t("ui.org.field_monthly_cost", "Monats-Kostenlimit (€)")}
                  hint={t("ui.org.hint_monthly_cost", "Minimum {min} €", {
                    min: MONTHLY_COST_LIMIT_MIN_EUR,
                  })}
                  value={draft.monthly_cost_limit_eur}
                  onChange={(value) => setDraft({ ...draft, monthly_cost_limit_eur: value })}
                />
                <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                  {t(
                    "ui.org.hard_cap_hint",
                    "Der harte Cap bleibt aktiv. Ein Abschalten ist nur über ARCHON_ALLOW_HARD_CAP_OFF=1 (Test-ENV) möglich und wird hier nicht angeboten.",
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={handleSaveBudget}
                    disabled={savingBudget}
                  >
                    <Save className="w-3.5 h-3.5" />
                    {savingBudget ? t("common.loading", "Lädt...") : t("common.save", "Speichern")}
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                    {t("common.cancel", "Abbrechen")}
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardContent className="p-3 flex flex-col gap-2">
              <div className="flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {t("ui.org.concurrency_title", "Concurrency-Throttle")}
                </p>
              </div>

              <ErrorBanner error={concurrencyError} t={t} />

              {loadingConcurrency && !concurrency ? (
                <Skeleton className="h-16 rounded-[var(--radius-md)]" />
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <MiniStat
                      label={t("ui.org.concurrency_max", "Maximum")}
                      value={formatInt(concurrency?.max_tasks ?? 0, lang)}
                    />
                    <MiniStat
                      label={t("ui.org.concurrency_active", "Belegt")}
                      value={formatInt(concurrency?.active_semaphore_slots ?? 0, lang)}
                    />
                    <MiniStat
                      label={t("ui.org.concurrency_available", "Frei")}
                      value={formatInt(concurrency?.available_slots ?? 0, lang)}
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="range"
                      min={CONCURRENCY_MIN}
                      max={CONCURRENCY_MAX}
                      step={1}
                      value={maxTasks}
                      onChange={(event) => setMaxTasks(Number(event.target.value))}
                      aria-label={t("ui.org.concurrency_slider", "Maximal gleichzeitige Tasks")}
                      className="flex-1 accent-[var(--accent-primary)] cursor-pointer"
                    />
                    <Badge tone="accent">{maxTasks}</Badge>
                  </div>

                  <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
                    {t(
                      "ui.org.concurrency_hint",
                      "Erlaubt sind {min}–{max} gleichzeitige LLM-Tasks. Laufende Tasks behalten ihren Slot; eine Reduktion greift beim nächsten Start.",
                      { min: CONCURRENCY_MIN, max: CONCURRENCY_MAX },
                    )}
                  </p>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={handleSaveConcurrency}
                      disabled={savingConcurrency}
                    >
                      <Save className="w-3.5 h-3.5" />
                      {savingConcurrency
                        ? t("common.loading", "Lädt...")
                        : t("common.save", "Speichern")}
                    </Button>
                    <Button variant="ghost" size="sm" onClick={onReloadConcurrency}>
                      {t("common.refresh", "Aktualisieren")}
                    </Button>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
