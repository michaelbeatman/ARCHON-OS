/**
 * Budget eines Projekts: Tages- und Monatslimit in EUR.
 *
 * Ein leeres Feld bedeutet „kein Limit“. Ungültige Eingaben werden gemeldet und
 * nie als „kein Limit“ gespeichert — deshalb Textfelder statt `type="number"`,
 * das bei einem Tippfehler einen leeren Wert liefert.
 */

import { useEffect, useState } from "react";
import { Wallet } from "lucide-react";
import { Button, Card, CardContent, Input } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import type { ProjectBudget, ProjectBudgetResponse } from "@/lib/api";
import { Banner, ErrorBanner } from "./Feedback";
import { toOrgError, type OrgError } from "./errors";
import { formatEur } from "./format";
import { ORG_READ_TIMEOUT_MS, ORG_WRITE_TIMEOUT_MS, projectBudgetApi, type TFn } from "./shared";

/** `null` = kein Limit, `undefined` = ungültige Eingabe. */
export function parseLimit(input: string): number | null | undefined {
  const text = input.trim();
  if (!text) return null;
  if (!/^\d+([.,]\d{1,2})?$/.test(text)) return undefined;
  const value = Number(text.replace(",", "."));
  return value > 0 ? value : undefined;
}

function limitText(limit: number | null): string {
  return limit === null ? "" : String(limit).replace(".", ",");
}

interface LimitRowProps {
  label: string;
  used: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
}

function LimitRow({ label, used, value, placeholder, onChange }: LimitRowProps) {
  return (
    <label className="flex min-w-0 flex-1 flex-col gap-1">
      <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      <Input
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
      <span className="text-xs text-[var(--text-muted)]">{used}</span>
    </label>
  );
}

export interface ProjectBudgetPanelProps {
  t: TFn;
  lang: string;
  projectId: string;
}

export function ProjectBudgetPanel({ t, lang, projectId }: ProjectBudgetPanelProps) {
  const [budget, setBudget] = useState<ProjectBudget | null>(null);
  const [daily, setDaily] = useState("");
  const [monthly, setMonthly] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<OrgError | null>(null);

  const apply = (next: ProjectBudget) => {
    setBudget(next);
    setDaily(limitText(next.daily_cost_limit_eur));
    setMonthly(limitText(next.monthly_cost_limit_eur));
  };

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<ProjectBudgetResponse>(projectBudgetApi(projectId), {
      signal: controller.signal,
      timeoutMs: ORG_READ_TIMEOUT_MS,
    })
      .then((response) => {
        if (!controller.signal.aborted) apply(response.budget);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted) setError(toOrgError(caught));
      });
    return () => controller.abort();
  }, [projectId]);

  const dailyLimit = parseLimit(daily);
  const monthlyLimit = parseLimit(monthly);
  const invalid = dailyLimit === undefined || monthlyLimit === undefined;

  const edit = (setter: (value: string) => void) => (value: string) => {
    setter(value);
    setSaved(false);
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const response = await apiFetch<ProjectBudgetResponse>(projectBudgetApi(projectId), {
        method: "PUT",
        body: { daily_cost_limit_eur: dailyLimit, monthly_cost_limit_eur: monthlyLimit },
        timeoutMs: ORG_WRITE_TIMEOUT_MS,
      });
      apply(response.budget);
      setSaved(true);
    } catch (caught: unknown) {
      setError(toOrgError(caught));
    } finally {
      setSaving(false);
    }
  };

  const noLimit = t("ui.org.project_budget_none", "kein Limit");
  const used = (value: number) =>
    t("ui.org.project_budget_used", "{amount} verbraucht", { amount: formatEur(value, lang) });

  return (
    <Card>
      <CardContent className="flex flex-col gap-2 p-3">
        <div className="flex items-center gap-1.5">
          <Wallet className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden />
          <p className="text-xs font-semibold text-[var(--text-primary)]">
            {t("ui.org.project_budget_title", "Projektbudget")}
          </p>
        </div>
        <ErrorBanner error={error} t={t} />
        {budget && (
          <>
            <div className="flex gap-2">
              <LimitRow
                label={t("ui.org.project_budget_daily", "Limit pro Tag (€)")}
                used={used(budget.cost_eur_today)}
                value={daily}
                placeholder={noLimit}
                onChange={edit(setDaily)}
              />
              <LimitRow
                label={t("ui.org.project_budget_monthly", "Limit pro Monat (€)")}
                used={used(budget.cost_eur_month)}
                value={monthly}
                placeholder={noLimit}
                onChange={edit(setMonthly)}
              />
            </div>
            {invalid && (
              <p role="alert" className="text-xs text-[var(--status-danger)]">
                {t("ui.org.project_budget_invalid", "Bitte einen Betrag über 0 eingeben, zum Beispiel 2,50. Leer bedeutet kein Limit.")}
              </p>
            )}
            {saved && <Banner tone="success" description={t("ui.org.project_budget_saved", "Projektbudget gespeichert.")} />}
            <Button size="sm" variant="secondary" disabled={saving || invalid} onClick={() => void save()}>
              {t("ui.common.save", "Speichern")}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
