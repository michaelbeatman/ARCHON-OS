import { useMemo, useState } from "react";
import { Activity, BarChart3, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, EmptyState, Input, Skeleton, Tabs, type TabItem } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { GuardianSessionUsage, GuardianStats } from "@/lib/api";
import {
  barHeightClass,
  compactNumber,
  formatCost,
  formatInt,
  shortDate,
  shortSessionId,
  type TFn,
} from "@/views/guardian/shared";

type TableTab = "profiles" | "models" | "sessions";

export interface GuardianOverviewPanelProps {
  t: TFn;
  stats: GuardianStats | null;
  loading: boolean;
}

export function GuardianOverviewPanel({ t, stats, loading }: GuardianOverviewPanelProps) {
  const [tab, setTab] = useState<TableTab>("profiles");
  const [query, setQuery] = useState<string>("");

  const tabs = useMemo<ReadonlyArray<TabItem<TableTab>>>(
    () => [
      {
        id: "profiles",
        label: t("view.guardian.th_profile", "Profil"),
        title: t("view.guardian.profiles_title", "Verbrauch pro Agenten-Profil"),
        badge: stats?.profiles?.length || undefined,
      },
      {
        id: "models",
        label: t("view.guardian.th_model", "Modell"),
        title: t("view.guardian.models_title", "Verbrauch nach LLM-Modell"),
        badge: stats?.models?.length || undefined,
      },
      {
        id: "sessions",
        label: t("view.guardian.tab_sessions", "Sessions"),
        title: t("view.guardian.tab_sessions_title", "Session-Detail-Verbrauch"),
        badge: stats?.sessions?.length || undefined,
      },
    ],
    [stats, t],
  );

  const needle = query.trim().toLowerCase();
  const profiles = (stats?.profiles ?? []).filter((p) => !needle || p.profile.toLowerCase().includes(needle));
  const models = (stats?.models ?? []).filter((m) => !needle || m.model.toLowerCase().includes(needle));
  const sessions = (stats?.sessions ?? []).filter(
    (s) =>
      !needle ||
      s.session_id.toLowerCase().includes(needle) ||
      s.profile.toLowerCase().includes(needle) ||
      (s.model ?? "").toLowerCase().includes(needle),
  );

  return (
    <div className="space-y-3">
      <TrendCard t={t} stats={stats} loading={loading} />

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            <CardTitle>{t("view.guardian.profiles_title", "Verbrauch pro Agenten-Profil")}</CardTitle>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("view.guardian.ph_filter_profiles", "Profil filtern...")}
              leadingIcon={<Search className="w-3.5 h-3.5" />}
              className="w-40 sm:w-56"
            />
          </div>
        </CardHeader>

        <CardContent className="space-y-2.5">
          <Tabs items={tabs} value={tab} onChange={setTab} />

          {loading && !stats && (
            <div className="space-y-1.5">
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </div>
          )}

          {tab === "profiles" && (
            <DataTable
              t={t}
              columns={[
                t("view.guardian.th_profile", "Profil"),
                t("view.guardian.th_calls", "Calls"),
                t("view.guardian.th_tokens", "Tokens"),
                t("view.guardian.th_cost", "Kosten ($)"),
              ]}
              align={["left", "right", "right", "right"]}
              empty={t("ui.guardian.profiles_empty", "Keine Profile im gewählten Zeitraum")}
              rows={profiles.map((profile) => ({
                key: profile.profile,
                cells: [
                  <span key="p" className="font-semibold truncate block max-w-[220px]" title={profile.profile}>
                    {profile.profile}
                  </span>,
                  formatInt(profile.total_calls),
                  <span key="tk" className="font-semibold">
                    {formatInt(profile.total_tokens)}
                  </span>,
                  <span key="c" className="text-[var(--status-success)] font-semibold">
                    {formatCost(profile.total_cost, 4)}
                  </span>,
                ],
              }))}
            />
          )}

          {tab === "models" && (
            <DataTable
              t={t}
              columns={[
                t("view.guardian.th_model", "Modell"),
                t("view.guardian.th_calls", "Calls"),
                t("view.guardian.th_tokens", "Tokens"),
                t("view.guardian.th_cost", "Kosten ($)"),
              ]}
              align={["left", "right", "right", "right"]}
              empty={t("ui.guardian.models_empty", "Keine Modelldaten im gewählten Zeitraum")}
              rows={models.map((model) => ({
                key: model.model,
                cells: [
                  <span key="m" className="font-mono font-sans! text-xs truncate block max-w-[240px]" title={model.model}>
                    {model.model}
                  </span>,
                  formatInt(model.calls),
                  <span key="tk" className="font-semibold">
                    {formatInt(model.total_tokens)}
                  </span>,
                  <span key="c" className="text-[var(--status-success)] font-semibold">
                    {formatCost(model.cost, 4)}
                  </span>,
                ],
              }))}
            />
          )}

          {tab === "sessions" && (
            <SessionTable
              t={t}
              sessions={sessions}
              empty={t("ui.guardian.sessions_empty", "Keine Sitzungen im gewählten Zeitraum gefunden")}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Generic table                                                              */
/* -------------------------------------------------------------------------- */

interface DataTableProps {
  t: TFn;
  columns: string[];
  align: Array<"left" | "right">;
  rows: Array<{ key: string; cells: React.ReactNode[] }>;
  empty: string;
}

function DataTable({ columns, align, rows, empty }: DataTableProps) {
  if (rows.length === 0) {
    return <EmptyState icon={<Activity className="w-5 h-5" />} title={empty} />;
  }
  return (
    <div className="overflow-x-auto archon-scroll">
      <table className="w-full border-collapse text-left select-text">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            {columns.map((column, index) => (
              <th
                key={column}
                className={cn("py-1.5 font-semibold whitespace-nowrap", align[index] === "right" ? "text-right pl-2" : "text-left pr-2")}
              >
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key} className="border-b border-[var(--border-subtle)] last:border-0">
              {row.cells.map((cell, index) => (
                <td
                  key={index}
                  className={cn(
                    "py-1.5 text-xs text-[var(--text-secondary)]",
                    align[index] === "right" ? "text-right pl-2 font-mono font-sans! tabular-nums" : "text-left pr-2",
                  )}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Sessions                                                                   */
/* -------------------------------------------------------------------------- */

function SessionTable({ t, sessions, empty }: { t: TFn; sessions: GuardianSessionUsage[]; empty: string }) {
  if (sessions.length === 0) {
    return <EmptyState icon={<Activity className="w-5 h-5" />} title={empty} />;
  }
  return (
    <div className="overflow-x-auto archon-scroll">
      <table className="w-full border-collapse text-left select-text">
        <thead>
          <tr className="text-xs uppercase tracking-wide text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
            <th className="py-1.5 pr-2 font-semibold">{t("view.guardian.th_session_id", "Session ID")}</th>
            <th className="py-1.5 px-2 font-semibold">{t("view.guardian.th_profile", "Profil")}</th>
            <th className="py-1.5 px-2 font-semibold">{t("view.guardian.th_model", "Modell")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_calls", "Calls")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_input", "Input")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_output", "Output")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_cache_read", "Cache-Read")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_total", "Gesamt")}</th>
            <th className="py-1.5 px-2 font-semibold text-right">{t("view.guardian.th_cost", "Kosten ($)")}</th>
            <th className="py-1.5 pl-2 font-semibold text-right">{t("view.guardian.th_last_active", "Zuletzt aktiv")}</th>
          </tr>
        </thead>
        <tbody>
          {sessions.map((session, index) => (
            <tr
              key={`${session.session_id}-${session.model}-${index}`}
              className="border-b border-[var(--border-subtle)] last:border-0"
            >
              <td className="py-1.5 pr-2 font-mono font-sans! text-xs text-[var(--text-primary)]" title={session.session_id}>
                {shortSessionId(session.session_id)}
              </td>
              <td className="py-1.5 px-2 text-xs truncate max-w-[120px]" title={session.profile}>
                {session.profile}
              </td>
              <td className="py-1.5 px-2 font-mono font-sans! text-xs text-[var(--text-muted)] truncate max-w-[140px]" title={session.model}>
                {session.model}
              </td>
              <td className="py-1.5 px-2 text-right font-mono font-sans! tabular-nums text-xs">{formatInt(session.calls)}</td>
              <td className="py-1.5 px-2 text-right font-mono font-sans! tabular-nums text-xs">{formatInt(session.input_tokens)}</td>
              <td className="py-1.5 px-2 text-right font-mono font-sans! tabular-nums text-xs">{formatInt(session.output_tokens)}</td>
              <td className="py-1.5 px-2 text-right font-mono font-sans! tabular-nums text-xs text-[var(--status-info)]">
                {formatInt(session.cache_tokens)}
              </td>
              <td
                className={cn(
                  "py-1.5 px-2 text-right font-mono font-sans! tabular-nums font-bold text-xs",
                  session.total_tokens > 5_000_000 ? "text-[var(--status-danger)]" : "text-[var(--text-primary)]",
                )}
              >
                {formatInt(session.total_tokens)}
              </td>
              <td className="py-1.5 px-2 text-right font-mono font-sans! tabular-nums text-xs text-[var(--status-success)]">
                {formatCost(session.cost, 4)}
              </td>
              <td className="py-1.5 pl-2 text-right font-mono font-sans! text-xs text-[var(--text-muted)] whitespace-nowrap">
                {session.last_seen || "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Trend (CSS bars — no chart library is a dependency of ui/)                  */
/* -------------------------------------------------------------------------- */

type TrendResolution = 0 | 1 | 2; // 0 = 10 Min, 1 = Stündlich, 2 = Täglich

function TrendCard({ t, stats, loading }: { t: TFn; stats: GuardianStats | null; loading: boolean }) {
  const [resolution, setResolution] = useState<TrendResolution>(1);

  const bars = useMemo(() => {
    const sessions = stats?.sessions ?? [];
    const nowSec = Math.floor(Date.now() / 1000);
    if (resolution === 0) {
      // 12 x 10-Minuten-Buckets (letzte 2 Stunden)
      const list = Array.from({ length: 12 }, (_, i) => {
        const slotTs = (Math.floor(nowSec / 600) - (11 - i)) * 600;
        const d = new Date(slotTs * 1000);
        const label = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
        return { key: `m10-${i}`, label, full: label, tokens: 0, cost: 0, calls: 0 };
      });
      for (const s of sessions) {
        const age = nowSec - (s.last_seen_ts || 0);
        if (age >= 0 && age < 7200) {
          const slot = list[11 - Math.min(11, Math.floor(age / 600))];
          if (slot) {
            slot.tokens += s.total_tokens || 0;
            slot.cost += s.cost || 0;
            slot.calls += s.calls || 0;
          }
        }
      }
      return list;
    }
    if (resolution === 1) {
      // 24 x 1-Stunden-Buckets (letzte 24 Stunden)
      const list = Array.from({ length: 24 }, (_, i) => {
        const slotTs = (Math.floor(nowSec / 3600) - (23 - i)) * 3600;
        const d = new Date(slotTs * 1000);
        const label = `${String(d.getHours()).padStart(2, "0")}h`;
        const full = `${String(d.getDate()).padStart(2, "0")}.${String(d.getMonth() + 1).padStart(2, "0")} ${String(d.getHours()).padStart(2, "0")}:00`;
        return { key: `h1-${i}`, label, full, tokens: 0, cost: 0, calls: 0 };
      });
      for (const s of sessions) {
        const age = nowSec - (s.last_seen_ts || 0);
        if (age >= 0 && age < 86400) {
          const slot = list[23 - Math.min(23, Math.floor(age / 3600))];
          if (slot) {
            slot.tokens += s.total_tokens || 0;
            slot.cost += s.cost || 0;
            slot.calls += s.calls || 0;
          }
        }
      }
      return list;
    }
    return (stats?.trend ?? []).slice(-30).map((point) => ({
      key: point.date,
      label: shortDate(point.date),
      full: point.date,
      tokens: point.tokens,
      cost: point.cost,
      calls: point.calls,
    }));
  }, [stats, resolution]);

  const maxTokens = bars.reduce((max, point) => Math.max(max, point.tokens), 0);
  const resLabel = resolution === 0 ? "10 Min (2h)" : resolution === 1 ? "Stündlich (24h)" : "Täglich";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <BarChart3 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.guardian.chart_title", "Token- & Kostenverlauf")}</CardTitle>
        </div>
        <label className="flex items-center gap-2 text-xs font-mono font-sans! text-[var(--text-muted)] shrink-0">
          <span>Auflösung:</span>
          <input
            type="range"
            min={0}
            max={2}
            step={1}
            value={resolution}
            onChange={(e) => setResolution(Number(e.target.value) as TrendResolution)}
            className="w-20 accent-[var(--accent-primary)] cursor-pointer"
            aria-label="Zeitreihen-Auflösung"
          />
          <span className="font-semibold text-[var(--text-primary)] min-w-[78px]">{resLabel}</span>
        </label>
      </CardHeader>
      <CardContent>
        {loading && bars.length === 0 && <Skeleton className="h-24 w-full" />}

        {!loading && bars.length === 0 && (
          <EmptyState
            icon={<BarChart3 className="w-5 h-5" />}
            title={t("ui.guardian.chart_no_data", "Keine Daten")}
          />
        )}

        {bars.length > 0 && (
          <>
            <div className="flex items-end gap-1 h-28 select-text">
              {bars.map((point) => (
                <div
                  key={point.key}
                  className="flex-1 min-w-0 h-full flex flex-col justify-end items-center gap-1"
                  title={`${point.full} · ${formatInt(point.tokens)} Tokens · ${formatCost(point.cost, 4)} · ${formatInt(point.calls)} Calls`}
                >
                  <div
                    className={cn(
                      "w-full rounded-t-[var(--radius-xs)] bg-[var(--accent-primary)] opacity-80",
                      barHeightClass(point.tokens, maxTokens),
                    )}
                  />
                  <span className="text-xs font-mono font-sans! text-[var(--text-muted)] whitespace-nowrap">
                    {point.label}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-3 mt-2 text-xs font-mono font-sans! text-[var(--text-muted)] flex-wrap">
              <span>
                Peak ({resLabel}): {compactNumber(maxTokens)} Tokens
              </span>
              <span>
                {t("ui.guardian.chart_cost_label", "Kosten ($ USD)")}: {formatCost(stats?.grand_total_cost, 4)}
              </span>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
