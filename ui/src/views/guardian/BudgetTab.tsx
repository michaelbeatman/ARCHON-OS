import { useEffect, useState } from "react";
import { Check, ListChecks, Network, PauseCircle, Play, Search, Wallet } from "lucide-react";
import { Avatar, Button, Chip, EmptyState, Hint, Input, Meter, Pane, PillFilter, Select, Skeleton } from "@/components/ui";
import { apiFetch, type RoleBudgetEntry, type RoleBudgetPolicyPayload } from "@/lib/api";
import { cn } from "@/lib/cn";
import { goTo } from "@/lib/navigate";
import { FIELD_CLASS, TaskField } from "@/views/operations/NewTaskParts";
import { BudgetLimitModal } from "@/views/org/BudgetLimitModal";
import { isPaused, pauseReason, sortRoles, type BudgetSort } from "@/views/org/budgetReason";
import { buildBudgetPayload, draftFromEntry } from "@/views/org/budgetPayloads";
import { formatEur, formatTokens } from "@/views/org/format";
import { money, personOf } from "./people";

type Filter = "all" | "paused" | "warning";

const nameOf = (r: RoleBudgetEntry) => personOf(r.agent_id, [r]).name;
const categoryOf = (r: RoleBudgetEntry) => (r.category || r.role_name || "").replace(/^\d+\.\s*/, "");
const usageOf = (r: RoleBudgetEntry) => Math.max(r.cost_utilization_pct, r.token_utilization_pct, 0);

export function BudgetTab({
  roles,
  totals,
  loading,
  error,
  onSave,
  onReload,
}: {
  roles: ReadonlyArray<RoleBudgetEntry>;
  totals: { tokens: number; cost: number } | null;
  loading: boolean;
  error: string | null;
  onSave: (payload: RoleBudgetPolicyPayload) => Promise<boolean>;
  onReload: () => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<BudgetSort>("usage");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string> | null>(null);
  const [editing, setEditing] = useState<RoleBudgetEntry[]>([]);

  const needle = query.trim().toLowerCase();
  const paused = roles.filter(isPaused);
  const warning = roles.filter((r) => r.budget_status === "warning");
  const pool = filter === "paused" ? paused : filter === "warning" ? warning : roles;
  const visible = sortRoles(
    pool.filter((r) => `${nameOf(r)} ${r.agent_id} ${r.role_name ?? ""} ${r.category ?? ""}`.toLowerCase().includes(needle)),
    sort,
  );
  const selected = roles.find((r) => r.agent_id === selectedId) ?? visible[0] ?? null;
  const toggle = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const pills: ReadonlyArray<{ id: Filter; label: string; count: number }> = [
    { id: "all", label: "Alle", count: roles.length },
    { id: "paused", label: "Pausiert", count: paused.length },
    { id: "warning", label: "Fast voll", count: warning.length },
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="w-[240px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Agent suchen" aria-label="Agent suchen" leadingIcon={<Search className="h-3.5 w-3.5" />} />
        </span>
        <PillFilter<Filter> items={pills} value={filter} onChange={setFilter} aria-label="Filter" />
        <Select aria-label="Sortierung" value={sort} onChange={(e) => setSort(e.target.value as BudgetSort)}>
          <option value="usage">Nach Verbrauch</option>
          <option value="name">Nach Name</option>
          <option value="limit">Nach Limit</option>
        </Select>
        {picked ? (
          <>
            <Button variant="ghost" onClick={() => setPicked(new Set(visible.map((r) => r.agent_id)))}>
              Alle sichtbaren
            </Button>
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
            Limit für mehrere
          </Button>
        )}
        {totals ? (
          <span className="ml-auto text-xs text-[var(--ds-text-muted)]">
            Heute: {formatTokens(totals.tokens, "de")} Tokens, {money(totals.cost, "€")}
          </span>
        ) : null}
      </div>

      {error ? <Hint tone="bad">{error}</Hint> : null}

      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <div className="min-h-0 space-y-2 lg:overflow-y-auto">
          {loading && !roles.length ? Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-16 rounded-[12px]" />) : null}
          {!loading && !visible.length ? (
            <EmptyState icon={<Wallet className="h-4 w-4" />} title="Niemand gefunden" description={needle || filter !== "all" ? "Ändere Suche oder Filter." : "Es sind noch keine Budgets geladen."} />
          ) : null}
          {visible.map((role) => {
            const stopped = isPaused(role);
            const active = selected?.agent_id === role.agent_id;
            return (
              <div
                key={role.agent_id}
                className={cn(
                  "flex items-center gap-3 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5",
                  active ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                )}
              >
                {picked ? (
                  <input type="checkbox" aria-label={`${nameOf(role)} auswählen`} checked={picked.has(role.agent_id)} onChange={() => toggle(role.agent_id)} className="h-4 w-4 shrink-0 cursor-pointer accent-[var(--ds-text-primary)]" />
                ) : null}
                <button type="button" onClick={() => setSelectedId(role.agent_id)} aria-pressed={active} className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left">
                  <Avatar src={personOf(role.agent_id, [role]).src} name={nameOf(role)} size={36} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{nameOf(role)}</span>
                    <span className="block truncate text-[11.5px] text-[var(--ds-text-muted)]">{categoryOf(role)}</span>
                  </span>
                  {role.ephemeral ? <Chip title="Von einem Agenten für eine Aufgabe eingestellt">auf Zeit</Chip> : null}
                  {stopped ? <Chip tone="bad">pausiert</Chip> : role.budget_status === "warning" ? <Chip tone="warn">fast voll</Chip> : null}
                  <span className="w-[38%] max-w-[260px] shrink-0 text-right">
                    <span className="block text-xs text-[var(--ds-text-muted)] tabular-nums">
                      {formatTokens(role.tokens_used_today, "de")} von {formatTokens(role.daily_token_budget, "de")}
                    </span>
                    <Meter percent={usageOf(role)} tone={stopped ? "bad" : usageOf(role) >= 80 ? "warn" : undefined} className="mt-1.5" />
                  </span>
                </button>
              </div>
            );
          })}
        </div>
        {selected ? <Detail key={selected.agent_id} role={selected} onSave={onSave} onReload={onReload} /> : null}
      </div>
      {editing.length ? (
        <BudgetLimitModal
          roles={editing}
          nameOf={nameOf}
          onClose={() => {
            setEditing([]);
            setPicked(null);
          }}
          onSave={onSave}
        />
      ) : null}
    </div>
  );
}

function Detail({ role, onSave, onReload }: { role: RoleBudgetEntry; onSave: (p: RoleBudgetPolicyPayload) => Promise<boolean>; onReload: () => void }) {
  const [draft, setDraft] = useState(() => draftFromEntry(role));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  useEffect(() => setDraft(draftFromEntry(role)), [role]);
  const stopped = isPaused(role);
  const person = personOf(role.agent_id, [role]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(draftFromEntry(role));
  const valid = [draft.daily_cost_limit_eur, draft.monthly_cost_limit_eur, draft.daily_token_budget].every((v) => /^\d*([.,]\d+)?$/.test(v.trim()));

  const save = async () => {
    setBusy(true);
    setMessage(null);
    const ok = await onSave(buildBudgetPayload(draft));
    setMessage(ok ? { tone: "ok", text: "Gespeichert." } : { tone: "bad", text: "Nicht gespeichert." });
    setBusy(false);
  };

  const resume = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch(`/api/views/budgets/${encodeURIComponent(role.agent_id)}/resume`, { method: "POST", body: {} });
      setMessage({ tone: "ok", text: "Fortgesetzt." });
      onReload();
    } catch (err) {
      setMessage({ tone: "bad", text: err instanceof Error ? err.message : "Fortsetzen ist fehlgeschlagen." });
    }
    setBusy(false);
  };

  const field = (key: "daily_token_budget" | "daily_cost_limit_eur" | "monthly_cost_limit_eur", label: string, hint: string) => (
    <TaskField label={label} htmlFor={`budget-${key}`}>
      <input id={`budget-${key}`} inputMode="decimal" value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.target.value })} className={FIELD_CLASS} />
      <p className="mt-1 text-xs text-[var(--ds-text-muted)]">{hint}</p>
    </TaskField>
  );

  return (
    <Pane className="flex min-h-0 flex-col overflow-hidden">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        <div className="flex items-center gap-3">
          <Avatar src={person.src} name={person.name} size={48} />
          <div className="min-w-0">
            <h2 className="truncate text-[16px] font-semibold">{person.name}</h2>
            <p className="truncate text-xs text-[var(--ds-text-muted)]" title={role.agent_id}>
              {categoryOf(role)}
            </p>
          </div>
        </div>
        {stopped ? (
          <Hint tone="bad" icon={<PauseCircle className="h-4 w-4" />}>
            Pausiert. {pauseReason(role, "de")}
          </Hint>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          {field("daily_token_budget", "Tokens am Tag", "Mindestens 1.000")}
          {field("daily_cost_limit_eur", "Kosten am Tag in €", `Heute ${formatEur(role.cost_eur_today, "de")}`)}
          {field("monthly_cost_limit_eur", "Kosten im Monat in €", `Bisher ${formatEur(role.cost_eur_month, "de")}`)}
        </div>
        <p className="text-xs text-[var(--ds-text-muted)]">Ab 80 % wird gewarnt. Ist ein Limit erreicht, ruht die Arbeit.</p>
        <button type="button" onClick={() => goTo("/app/operations?tab=org")} className="w-full cursor-pointer text-left">
          <Hint icon={<Network className="h-4 w-4" />}>Dieselben Budgets findest du in der Organisation.</Hint>
        </button>
        {message ? <Hint tone={message.tone}>{message.text}</Hint> : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
        {stopped ? (
          <Button variant="secondary" disabled={busy || role.is_exceeded} title={role.is_exceeded ? "Erhöhe zuerst das erreichte Limit" : undefined} onClick={() => void resume()}>
            <Play className="h-4 w-4" />
            Fortsetzen
          </Button>
        ) : null}
        {stopped && role.is_exceeded ? <span className="text-xs text-[var(--ds-text-muted)]">Erst Limit erhöhen</span> : null}
        <span className="ml-auto">
          <Button variant="primary" disabled={busy || !dirty || !valid} onClick={() => void save()}>
            <Check className="h-4 w-4" />
            Speichern
          </Button>
        </span>
      </div>
    </Pane>
  );
}
