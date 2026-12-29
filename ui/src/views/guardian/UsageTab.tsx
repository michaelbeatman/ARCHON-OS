import { useMemo, useState } from "react";
import { Activity, Search } from "lucide-react";
import { Avatar, EmptyState, Input, Meter, Pane, Skeleton, Tabs, type TabItem } from "@/components/ui";
import type { GuardianConfig, GuardianSessionUsage, GuardianStats, GuardianTimeframe, RoleBudgetEntry } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen } from "@/lib/messageTime";
import { buildTokenBuckets, formatDataSince, type TokenResolution } from "@/lib/tokenBuckets";
import { FIELD_CLASS } from "@/views/operations/NewTaskParts";
import { count, money, personOf } from "./people";
import { TIMEFRAMES } from "./shared";

type ListTab = "profiles" | "models" | "sessions";
type Unit = "tokens" | "cost";

const TIMEFRAME_LABELS: Record<GuardianTimeframe, [string, string]> = {
  "24h": ["Heute", "Die letzten 24 Stunden"],
  "7d": ["7 Tage", "Die letzten 7 Tage"],
  "30d": ["30 Tage", "Die letzten 30 Tage"],
  all: ["Gesamt", "Die ganze Aufzeichnung"],
};

const RESOLUTIONS: ReadonlyArray<[TokenResolution, string, string]> = [
  [0, "Je 10 Minuten", "letzte 2 Stunden"],
  [1, "Je Stunde", "letzte 24 Stunden"],
  [2, "Je Tag", "letzte 30 Tage"],
  [3, "Je Woche", "letzte 12 Wochen"],
  [4, "Je Monat", "letzte 12 Monate"],
  [5, "Je Jahr", "letzte 5 Jahre"],
];

export function UsageTab({
  stats,
  config,
  loading,
  roles,
  timeframe,
  onTimeframe,
}: {
  stats: GuardianStats | null;
  config: GuardianConfig | null;
  loading: boolean;
  roles: ReadonlyArray<RoleBudgetEntry>;
  timeframe: GuardianTimeframe;
  onTimeframe: (value: GuardianTimeframe) => void;
}) {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const spentToday = (stats?.history ?? stats?.trend ?? []).find((p) => p.date === today)?.cost ?? 0;
  const dailyBudget = config?.budget?.daily_budget ?? 0;
  const top = stats?.profiles?.[0];
  const cached = stats?.grand_cache_read_tokens ?? 0;
  const lastSeen = (stats?.max_last_seen ?? 0) * 1000;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto lg:overflow-hidden">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex gap-1 rounded-[10px] bg-[var(--ds-bg-subtle)] p-1" role="group" aria-label="Zeitraum">
          {TIMEFRAMES.map((frame) => (
            <button
              key={frame.id}
              type="button"
              onClick={() => onTimeframe(frame.id)}
              aria-pressed={timeframe === frame.id}
              title={`${TIMEFRAME_LABELS[frame.id][1]}. ${stats?.window_note ?? ""}`}
              className={cn(
                "cursor-pointer rounded-[8px] px-3 py-1.5 text-[13px] font-medium",
                timeframe === frame.id
                  ? "bg-[var(--ds-bg-surface)] font-semibold text-[var(--ds-text-primary)] shadow-sm"
                  : "text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]",
              )}
            >
              {TIMEFRAME_LABELS[frame.id][0]}
            </button>
          ))}
        </div>
        <span className="ml-auto text-xs text-[var(--ds-text-muted)]" title={stats ? `Stand ${stats.checked_at ?? ""}, seit ${stats.idle_str ?? "—"} kein Verbrauch` : undefined}>
          {lastSeen ? `Letzte Aktivität ${longWhen(lastSeen)}` : "Noch keine Aktivität"}
        </span>
      </div>

      {loading && !stats ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-[12px]" />
          ))}
        </div>
      ) : (
        <div className="grid shrink-0 grid-cols-2 gap-4 lg:grid-cols-4">
          <Tile label="Kosten" value={money(stats?.grand_total_cost)} sub={`${count(stats?.grand_total_calls)} Anfragen`} />
          <Tile
            label="Tokens"
            value={count(stats?.grand_total_tokens)}
            sub={cached > 0 ? `dazu ${count(cached)} aus dem Zwischenspeicher` : TIMEFRAME_LABELS[timeframe][1]}
          />
          <Tile
            label="Heute vom Tagesbudget"
            value={dailyBudget > 0 ? `${Math.round((spentToday / dailyBudget) * 100)} %` : "—"}
            sub={dailyBudget > 0 ? `${money(spentToday)} von ${money(dailyBudget)}` : "Kein Tagesbudget gesetzt"}
          />
          <Tile
            label="Größter Verbraucher"
            value={top ? personOf(top.profile, roles).name : "—"}
            sub={top ? `${count(top.total_tokens)} Tokens` : "Keine Daten"}
          />
        </div>
      )}

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <Chart stats={stats} loading={loading} />
        <Lists stats={stats} roles={roles} />
      </div>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <Pane className="px-4 py-3">
      <p className="text-xs text-[var(--ds-text-muted)]">{label}</p>
      <p className="mt-1 truncate text-[22px] font-semibold tabular-nums" title={value}>
        {value}
      </p>
      <p className="truncate text-xs text-[var(--ds-text-muted)]" title={sub}>
        {sub}
      </p>
    </Pane>
  );
}

function Chart({ stats, loading }: { stats: GuardianStats | null; loading: boolean }) {
  const [resolution, setResolution] = useState<TokenResolution>(1);
  const [unit, setUnit] = useState<Unit>("tokens");
  const dataSince = stats?.data_since ?? stats?.trend?.[0]?.date;
  // Unabhängig vom Zeitraumfilter: `history` reicht bis zum Beginn der Aufzeichnung.
  const bars = useMemo(
    () =>
      stats
        ? buildTokenBuckets({
            resolution,
            sessions: (stats.sessions ?? []).map((s) => ({ ts: s.last_seen_ts || 0, tokens: s.total_tokens, cost: s.cost, calls: s.calls })),
            history: stats.history ?? stats.trend ?? [],
            dataSince,
          })
        : [],
    [stats, resolution, dataSince],
  );
  const valueOf = (b: (typeof bars)[number]) => (unit === "tokens" ? b.tokens : b.cost);
  const max = bars.reduce((m, b) => Math.max(m, valueOf(b)), 0);
  const step = Math.max(1, Math.ceil(bars.length / 5));
  const hasMissing = bars.some((b) => b.missing);

  return (
    <Pane className="flex min-h-[260px] flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[14px] font-semibold">Verlauf</h2>
        <span className="text-xs text-[var(--ds-text-muted)]">{RESOLUTIONS[resolution]?.[2]}</span>
        <span className="ml-auto flex items-center gap-2">
          <Tabs<Unit>
            items={[
              { id: "tokens", label: "Tokens" },
              { id: "cost", label: "Kosten" },
            ]}
            value={unit}
            onChange={setUnit}
            aria-label="Einheit"
          />
          <select
            aria-label="Auflösung"
            value={resolution}
            onChange={(e) => setResolution(Number(e.target.value) as TokenResolution)}
            className={cn(FIELD_CLASS, "w-auto!")}
          >
            {RESOLUTIONS.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </span>
      </div>
      {loading && !bars.length ? <Skeleton className="flex-1" /> : null}
      {!loading && !bars.length ? <EmptyState icon={<Activity className="h-4 w-4" />} title="Keine Daten" /> : null}
      {bars.length ? (
        <>
          <div className="flex min-h-[150px] flex-1 items-stretch gap-1">
            {bars.map((b) => (
              <div
                key={b.key}
                className="flex min-w-0 flex-1 flex-col justify-end"
                title={b.missing ? `${b.full}: keine Daten aufgezeichnet` : `${b.full}: ${count(b.tokens)} Tokens, ${money(b.cost)}, ${count(b.calls)} Anfragen`}
              >
                {b.missing ? (
                  <div className="h-full opacity-30" style={{ backgroundImage: "repeating-linear-gradient(45deg, var(--ds-text-muted) 0 1px, transparent 1px 6px)" }} />
                ) : (
                  <div
                    className={cn("rounded-t-[3px]", valueOf(b) > 0 ? "bg-[var(--ds-text-primary)]" : "bg-[var(--ds-border)]")}
                    style={{ height: valueOf(b) > 0 && max > 0 ? `${Math.max(3, (valueOf(b) / max) * 100)}%` : "6px" }}
                  />
                )}
              </div>
            ))}
          </div>
          <div className="flex gap-1 text-[11px] text-[var(--ds-text-muted)]">
            {bars.map((b, i) => (
              <span key={b.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap">
                {(bars.length - 1 - i) % step === 0 && i < bars.length - 1 ? b.label : i === bars.length - 1 && step === 1 ? b.label : ""}
              </span>
            ))}
          </div>
          <p className="text-xs text-[var(--ds-text-muted)]">
            Höchstwert {unit === "tokens" ? `${count(max)} Tokens` : money(max)}
            {hasMissing ? `. Schraffiert: keine Daten${dataSince ? `, Aufzeichnung ab ${formatDataSince(dataSince)}` : ""}.` : ""}
          </p>
        </>
      ) : null}
    </Pane>
  );
}

function Lists({ stats, roles }: { stats: GuardianStats | null; roles: ReadonlyArray<RoleBudgetEntry> }) {
  const [tab, setTab] = useState<ListTab>("profiles");
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const has = (...parts: string[]) => !needle || parts.join(" ").toLowerCase().includes(needle);

  const profiles = (stats?.profiles ?? []).filter((p) => has(p.profile, personOf(p.profile, roles).name));
  const models = (stats?.models ?? []).filter((m) => has(m.model));
  const sessions = (stats?.sessions ?? []).filter((s) => has(s.session_id, s.profile, s.model ?? "", personOf(s.profile, roles).name));
  const max = Math.max(1, ...(tab === "profiles" ? profiles.map((p) => p.total_tokens) : models.map((m) => m.total_tokens)));

  const items: ReadonlyArray<TabItem<ListTab>> = [
    { id: "profiles", label: "Agenten", badge: stats?.profiles?.length || undefined },
    { id: "models", label: "Modelle", badge: stats?.models?.length || undefined },
    { id: "sessions", label: "Sitzungen", badge: stats?.sessions?.length || undefined },
  ];
  const empty = <EmptyState icon={<Activity className="h-4 w-4" />} title="Nichts in diesem Zeitraum" />;

  return (
    <Pane className="flex min-h-[260px] flex-col gap-3 p-4 lg:min-h-0">
      <Tabs items={items} value={tab} onChange={setTab} aria-label="Aufschlüsselung" />
      <Input
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Suchen"
        aria-label="Liste durchsuchen"
        leadingIcon={<Search className="h-3.5 w-3.5" />}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "profiles" &&
          (profiles.length
            ? profiles.map((p) => {
                const person = personOf(p.profile, roles);
                return (
                  <UsageRow
                    key={p.profile}
                    lead={<Avatar src={person.src} name={person.name} size={30} />}
                    name={person.name}
                    value={`${count(p.total_tokens)} · ${money(p.total_cost)}`}
                    hint={`${count(p.total_calls)} Anfragen`}
                    percent={(p.total_tokens / max) * 100}
                  />
                );
              })
            : empty)}
        {tab === "models" &&
          (models.length
            ? models.map((m) => (
                <UsageRow
                  key={m.model}
                  name={m.model}
                  value={`${count(m.total_tokens)} · ${money(m.cost)}`}
                  hint={`${count(m.calls)} Anfragen`}
                  percent={(m.total_tokens / max) * 100}
                />
              ))
            : empty)}
        {tab === "sessions" &&
          (sessions.length
            ? sessions.slice(0, 200).map((s, i) => {
                const key = `${s.session_id}-${s.model}-${i}`;
                return <SessionRow key={key} session={s} name={personOf(s.profile, roles).name} open={open === key} onToggle={() => setOpen(open === key ? null : key)} />;
              })
            : empty)}
        {tab === "sessions" && sessions.length > 200 ? (
          <p className="pt-2 text-xs text-[var(--ds-text-muted)]">Gezeigt werden die 200 größten von {count(sessions.length)}. Die Suche findet auch die anderen.</p>
        ) : null}
      </div>
    </Pane>
  );
}

function UsageRow({ lead, name, value, hint, percent }: { lead?: React.ReactNode; name: string; value: string; hint: string; percent: number }) {
  return (
    <div className="flex items-center gap-3 py-2" title={hint}>
      {lead}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[13px] font-semibold" title={name}>
            {name}
          </span>
          <span className="shrink-0 text-xs text-[var(--ds-text-muted)] tabular-nums">{value}</span>
        </div>
        <Meter percent={percent} className="mt-1.5" />
      </div>
    </div>
  );
}

function SessionRow({ session: s, name, open, onToggle }: { session: GuardianSessionUsage; name: string; open: boolean; onToggle: () => void }) {
  const details: ReadonlyArray<[string, string]> = [
    ["Sitzung", s.session_id],
    ["Modell", s.model || "—"],
    ["Anfragen", count(s.calls)],
    ["Eingabe", count(s.input_tokens)],
    ["Ausgabe", count(s.output_tokens)],
    ["Aus Zwischenspeicher", count(s.cache_tokens)],
    ["Kosten", money(s.cost)],
    ["Begonnen", s.first_seen],
    ["Zuletzt aktiv", s.last_seen],
  ];
  return (
    <div className="border-b border-[var(--ds-border)] last:border-b-0">
      <button type="button" onClick={onToggle} aria-expanded={open} className="flex w-full cursor-pointer items-center gap-3 py-2 text-left">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-semibold">{name}</span>
          <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">
            {s.last_seen} · {s.model}
          </span>
        </span>
        <span className="shrink-0 text-xs text-[var(--ds-text-muted)] tabular-nums">
          {count(s.total_tokens)} · {money(s.cost)}
        </span>
      </button>
      {open ? (
        <dl className="mb-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-xs select-text">
          {details.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--ds-text-muted)]">{label}</dt>
              <dd className="break-all tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
