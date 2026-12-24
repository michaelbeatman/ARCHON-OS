/**
 * Bausteine der Rollen-Budget-Tabelle: Zeile, Zahlenkacheln, Eingabefeld.
 *
 * Ausgelagert aus `BudgetsPanel.tsx`, damit die Panel-Datei unter der
 * Zeilenobergrenze bleibt. Reine Präsentation — kein Fetch, kein State.
 */

import React from "react";
import { Badge, Card, CardContent, Button, Input } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { RoleBudgetEntry } from "@/lib/api";
import { formatEur, formatPct, formatTokens } from "./format";
import { budgetStatusTone, utilizationTone, type TFn } from "./shared";

export interface StatCardProps {
  label: string;
  value: string;
  tone?: "neutral" | "danger";
  icon?: React.ReactNode;
}

/** Kopfkachel (Rollen, Tokens, Kosten, Pausiert). */
export function StatCard({ label, value, tone = "neutral", icon }: StatCardProps) {
  return (
    <Card>
      <CardContent className="p-2.5">
        <p className="text-xs uppercase tracking-wide text-[var(--text-muted)] truncate">
          {label}
        </p>
        <p
          className={cn(
            "mt-0.5 inline-flex items-center gap-1 text-sm font-bold font-mono font-sans!",
            tone === "danger" ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]",
          )}
        >
          {icon}
          {value}
        </p>
      </CardContent>
    </Card>
  );
}

export interface MiniStatProps {
  label: string;
  value: string;
}

/** Kleine Kennzahl innerhalb der Concurrency-Karte. */
export function MiniStat({ label, value }: MiniStatProps) {
  return (
    <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-2 py-1.5">
      <p className="text-xs uppercase tracking-wide text-[var(--text-muted)] truncate">
        {label}
      </p>
      <p className="text-xs font-bold font-mono font-sans! text-[var(--text-primary)]">{value}</p>
    </div>
  );
}

export interface BudgetRowProps {
  role: RoleBudgetEntry;
  t: TFn;
  lang: string;
  active: boolean;
  onEdit: () => void;
}

/** Eine Rollenzeile: Anzeigename, Status, Verbrauch, Bearbeiten-Knopf. */
export function BudgetRow({ role, t, lang, active, onEdit }: BudgetRowProps) {
  const label = role.person_name?.trim() || role.role_name?.trim() || role.agent_id;
  const statusLabel =
    role.budget_status === "paused_budget"
      ? t("ui.org.budget_status_paused", "Gestoppt")
      : role.budget_status === "warning"
        ? t("ui.org.budget_status_warning", "Warnung")
        : t("ui.org.budget_status_ok", "OK");

  return (
    <div
      className={cn(
        "flex items-center gap-2 py-1.5 px-1 rounded-[var(--radius-sm)]",
        active && "bg-[var(--accent-soft)]",
      )}
    >
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 min-w-0">
          <p
            className="truncate text-xs font-semibold text-[var(--text-primary)]"
            title={label}
          >
            {label}
          </p>
          {role.ephemeral && (
            <Badge
              tone="neutral"
              title={t("ui.org.budget_ephemeral", "Autonom eingestellter Sub-Agent")}
            >
              {t("ui.org.budget_ephemeral_short", "ephemer")}
            </Badge>
          )}
          <Badge tone={budgetStatusTone(role.budget_status)}>{statusLabel}</Badge>
        </div>
        <p className="truncate text-xs text-[var(--text-muted)]">
          {role.agent_id}
          {role.category ? ` · ${role.category}` : ""}
        </p>
      </div>

      <div className="hidden md:flex items-center gap-3 text-xs font-mono font-sans! text-[var(--text-secondary)]">
        <span title={t("ui.org.field_tokens_used", "Tokens heute")}>
          {formatTokens(role.tokens_used_today, lang)} /{" "}
          {formatTokens(role.daily_token_budget, lang)}
        </span>
        <Badge tone={utilizationTone(role.token_utilization_pct)}>
          {formatPct(role.token_utilization_pct, lang)}
        </Badge>
        <span title={t("ui.org.field_cost_used", "Kosten heute")}>
          {formatEur(role.cost_eur_today, lang)} / {formatEur(role.daily_cost_limit_eur, lang)}
        </span>
      </div>

      <Button variant="ghost" size="xs" onClick={onEdit}>
        {t("common.edit", "Bearbeiten")}
      </Button>
    </div>
  );
}

export interface DraftFieldProps {
  label: string;
  hint: string;
  value: string;
  onChange: (value: string) => void;
}

/** Zahleneingabe mit Hilfszeile (Untergrenze des Servers). */
export function DraftField({ label, hint, value, onChange }: DraftFieldProps) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-medium text-[var(--text-secondary)]">{label}</span>
      <Input
        type="number"
        inputMode="decimal"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="font-mono font-sans!"
      />
      <span className="text-xs text-[var(--text-muted)]">{hint}</span>
    </label>
  );
}
