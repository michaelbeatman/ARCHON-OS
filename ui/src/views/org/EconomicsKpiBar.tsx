/**
 * Output-Economics-KPI-Leiste (`GET /api/operations/kpi/output-economics`).
 *
 * Der Endpunkt liefert `summary` (Gesamt-Bucket + `deliverable_count` /
 * `general_count`), `groups` (je `group_by`) und `time_series`. Die Leiste
 * zeigt die Kopfzahlen, die Gruppenverteilung (Top 5 nach Ist-Kosten) und
 * lässt `group_by`, `period` sowie einen Datumsbereich umschalten.
 *
 * Alle Zahlen sind rein lesend; der Endpunkt ist nicht admin-gated.
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Coins, FileCheck2, Layers3, TrendingDown, TrendingUp } from "lucide-react";
import { Badge, Card, CardContent, Skeleton } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { OutputEconomicsQuery, OutputEconomicsResponse } from "@/lib/api";
import { ErrorBanner } from "./Feedback";
import type { OrgError } from "./errors";
import { formatEur, formatEurDelta, formatInt, formatTokens } from "./format";
import { ECONOMICS_GROUP_OPTIONS, ECONOMICS_PERIOD_OPTIONS, type TFn } from "./shared";

export interface EconomicsKpiBarProps {
  t: TFn;
  lang: string;
  economics: OutputEconomicsResponse | null;
  loading: boolean;
  error?: OrgError;
  onReload: (query: OutputEconomicsQuery) => Promise<void>;
}

/** Gruppenzeile mit ihrem Schlüssel — je `group_by` steckt er in einem anderen Feld. */
function groupKeyLabel(row: { key?: string; project?: string; agent_profile?: string; period?: string; output_type?: string }, groupBy: string): string {
  if (row.key) return row.key;
  switch (groupBy) {
    case "agent_profile":
      return row.agent_profile ?? "—";
    case "period":
      return row.period ?? "—";
    case "output_type":
      return row.output_type ?? "—";
    default:
      return row.project ?? "—";
  }
}

export function EconomicsKpiBar({
  t,
  lang,
  economics,
  loading,
  error,
  onReload,
}: EconomicsKpiBarProps) {
  const [groupBy, setGroupBy] = useState<OutputEconomicsQuery["group_by"]>("project");
  const [period, setPeriod] = useState<OutputEconomicsQuery["period"]>("day");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const query = useMemo<OutputEconomicsQuery>(
    () => ({
      group_by: groupBy,
      period,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
    }),
    [groupBy, period, dateFrom, dateTo],
  );

  // Erster Abruf bewusst ohne Filter — der Hook hat die View-Daten schon geladen.
  useEffect(() => {
    if (!economics) return;
    const matches =
      economics.meta?.group_by === groupBy &&
      economics.meta?.period === period &&
      (economics.meta?.filters?.date_from ?? "") === (dateFrom || "") &&
      (economics.meta?.filters?.date_to ?? "") === (dateTo || "");
    if (matches) return;
    void onReload(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupBy, period, dateFrom, dateTo]);

  const applyFilters = useCallback(() => {
    void onReload(query);
  }, [onReload, query]);

  const summary = economics?.summary;
  const groups = economics?.groups ?? [];
  const warnings = economics?.meta?.warnings ?? [];

  const topGroups = useMemo(() => {
    const keyed = groupBy ?? "project";
    return [...groups]
      .sort((a, b) => Number(b.actual_cost_eur ?? 0) - Number(a.actual_cost_eur ?? 0))
      .slice(0, 5)
      .map((row) => ({ label: groupKeyLabel(row, keyed), row }));
  }, [groups, groupBy]);

  const delta = Number(summary?.cost_delta_eur ?? 0);
  const overBudget = delta > 0;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent" title={t("ui.org.economics_title", "Output-Economics")}>
          <Coins className="w-2.5 h-2.5" />
          {t("ui.org.economics_title", "Output-Economics")}
        </Badge>

        <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
          {t("ui.org.economics_group_by", "Gruppieren nach")}
          <select
            value={groupBy}
            onChange={(event) => setGroupBy(event.target.value as OutputEconomicsQuery["group_by"])}
            className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 text-[11px] text-[var(--text-primary)] cursor-pointer"
          >
            {ECONOMICS_GROUP_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
          {t("ui.org.economics_period", "Zeitraum")}
          <select
            value={period}
            onChange={(event) => setPeriod(event.target.value as OutputEconomicsQuery["period"])}
            className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 text-[11px] text-[var(--text-primary)] cursor-pointer"
          >
            {ECONOMICS_PERIOD_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
          {t("ui.org.economics_from", "von")}
          <input
            type="date"
            value={dateFrom}
            onChange={(event) => setDateFrom(event.target.value)}
            className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 text-[11px] text-[var(--text-primary)] cursor-pointer"
          />
        </label>

        <label className="inline-flex items-center gap-1 text-[10.5px] text-[var(--text-muted)]">
          {t("ui.org.economics_to", "bis")}
          <input
            type="date"
            value={dateTo}
            onChange={(event) => setDateTo(event.target.value)}
            className="h-7 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-canvas)] px-2 text-[11px] text-[var(--text-primary)] cursor-pointer"
          />
        </label>

        <button
          type="button"
          onClick={applyFilters}
          disabled={loading}
          className="h-7 px-2.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--surface-card)] text-[11px] text-[var(--text-primary)] hover:bg-[var(--surface-muted)] transition-colors cursor-pointer disabled:opacity-50"
        >
          {t("ui.org.economics_apply", "Anwenden")}
        </button>

        {economics?.meta && (
          <span className="text-[10px] font-mono text-[var(--text-muted)]">
            {t("ui.org.economics_scanned", "{count} Tasks gescannt", {
              count: economics.meta.task_count_scanned,
            })}
          </span>
        )}
      </div>

      <ErrorBanner error={error} t={t} />

      {economics && (
        <div className="flex flex-wrap items-center gap-2 text-[10px] text-[var(--text-muted)]">
          <Badge tone="success">
            {t("ui.org.kpi_deliverables", "{count} mit Deliverable", {
              count: summary?.deliverable_count ?? 0,
            })}
          </Badge>
          <Badge tone="neutral">
            {t("ui.org.kpi_general", "{count} ohne Deliverable", {
              count: summary?.general_count ?? 0,
            })}
          </Badge>
          {summary && summary.models.length > 0 && (
            <span className="font-mono truncate" title={summary.models.join(", ")}>
              {summary.models.slice(0, 4).join(" · ")}
              {summary.models.length > 4 ? ` +${summary.models.length - 4}` : ""}
            </span>
          )}
        </div>
      )}

      {loading && !economics ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          {Array.from({ length: 5 }).map((_, index) => (
            <Skeleton key={index} className="h-16 rounded-[var(--radius-lg)]" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-2">
          <KpiCell
            label={t("ui.org.kpi_tasks", "Abgeschlossene Tasks")}
            value={formatInt(summary?.task_count ?? 0, lang)}
            icon={<FileCheck2 className="w-3 h-3" />}
          />
          <KpiCell
            label={t("ui.org.kpi_tokens", "Tokens")}
            value={formatTokens(summary?.tokens ?? 0, lang)}
            icon={<Layers3 className="w-3 h-3" />}
          />
          <KpiCell
            label={t("ui.org.kpi_estimated", "Geschätzt")}
            value={formatEur(summary?.estimated_cost_eur ?? 0, lang)}
          />
          <KpiCell
            label={t("ui.org.kpi_actual", "Tatsächlich")}
            value={formatEur(summary?.actual_cost_eur ?? 0, lang)}
            tone={overBudget ? "danger" : "neutral"}
          />
          <KpiCell
            label={t("ui.org.kpi_delta", "Abweichung")}
            value={formatEurDelta(summary?.cost_delta_eur ?? 0, lang)}
            tone={overBudget ? "danger" : "success"}
            icon={
              overBudget ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )
            }
          />
        </div>
      )}

      {topGroups.length > 0 && (
        <Card>
          <CardContent className="p-2.5">
            <p className="mb-1.5 text-[10px] uppercase tracking-wide text-[var(--text-muted)]">
              {t("ui.org.kpi_top_groups", "Top-Gruppen nach Ist-Kosten")}
            </p>
            <div className="flex flex-col gap-1">
              {topGroups.map(({ label, row }) => {
                const total = Number(summary?.actual_cost_eur ?? 0);
                const value = Number(row.actual_cost_eur ?? 0);
                const share = total > 0 ? Math.min(100, (value / total) * 100) : 0;
                return (
                  <div key={`${label}`} className="flex items-center gap-2 min-w-0">
                    <span className="w-40 shrink-0 truncate text-[10.5px] text-[var(--text-secondary)]" title={label}>
                      {label}
                    </span>
                    <span className="flex-1 h-1.5 rounded-[var(--radius-full)] bg-[var(--surface-muted)] overflow-hidden">
                      <span
                        className="block h-full rounded-[var(--radius-full)] bg-[var(--accent-primary)]"
                        data-share={Math.round(share)}
                        ref={(node) => {
                          if (node) node.style.setProperty("width", `${share}%`);
                        }}
                      />
                    </span>
                    <span className="w-28 shrink-0 text-right text-[10px] font-mono text-[var(--text-muted)]">
                      {formatEur(value, lang)} · {formatInt(row.task_count, lang)}
                    </span>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      {warnings.length > 0 && (
        <div className="rounded-[var(--radius-md)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-2 text-[10.5px] text-[var(--status-warning)]">
          {warnings.join(" · ")}
        </div>
      )}
    </div>
  );
}

interface KpiCellProps {
  label: string;
  value: string;
  tone?: "neutral" | "danger" | "success";
  icon?: React.ReactNode;
}

function KpiCell({ label, value, tone = "neutral", icon }: KpiCellProps) {
  return (
    <Card>
      <CardContent className="p-2.5">
        <p className="text-[9.5px] uppercase tracking-wide text-[var(--text-muted)] truncate">
          {label}
        </p>
        <p
          className={cn(
            "mt-0.5 inline-flex items-center gap-1 text-sm font-bold font-mono",
            tone === "danger"
              ? "text-[var(--status-danger)]"
              : tone === "success"
                ? "text-[var(--status-success)]"
                : "text-[var(--text-primary)]",
          )}
        >
          {icon}
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
