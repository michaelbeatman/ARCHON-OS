import { useCallback, useEffect, useState } from "react";
import { Check, Hand, Users } from "lucide-react";
import { Button, ConfirmDialog, Hint, Pane, PillFilter, Skeleton, Switch } from "@/components/ui";
import { apiFetch, type ApprovalPoliciesResponse, type ApprovalPolicy, type ApprovalPolicyUpdateResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { DOMAIN_LABEL, amountExamples, euro, isSwitch, ruleCopy, type RuleDomain } from "./rules";
import { APPROVALS_API, classifyError, isCriticalPolicyChange } from "./shared";

type Filter = "all" | RuleDomain;

const DOMAINS: ReadonlyArray<RuleDomain> = ["finance", "email", "system"];
const EXAMPLE_ICON = { direct: Check, ask: Hand, two: Users } as const;

export function RulesTab({ onChanged }: { onChanged: () => void }) {
  const [policies, setPolicies] = useState<ApprovalPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedKey, setSelectedKey] = useState("finance_auto_approval_max");
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "bad" | "neutral"; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const data = await apiFetch<ApprovalPoliciesResponse>(`${APPROVALS_API}/policies`);
      setPolicies(data?.policies ?? []);
    } catch (err) {
      setMessage({ tone: "bad", text: classifyError(err).message });
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const keyOf = (p: ApprovalPolicy) => p.policy_key ?? "";
  const valueOf = (p: ApprovalPolicy) => drafts[keyOf(p)] ?? p.policy_value ?? "";
  const changed = policies.filter((p) => valueOf(p).trim() !== (p.policy_value ?? ""));
  const critical = changed.filter((p) => isCriticalPolicyChange(keyOf(p), valueOf(p)));
  const money = changed.some((p) => ["finance_auto_approval_max", "finance_four_eyes_min"].includes(keyOf(p)));
  const selected = policies.find((p) => keyOf(p) === selectedKey) ?? policies[0] ?? null;
  const numberOf = (key: string) => {
    const p = policies.find((x) => keyOf(x) === key);
    return p ? Number(valueOf(p).replace(",", ".")) || 0 : 0;
  };

  const save = async () => {
    setConfirming(false);
    setSaving(true);
    setMessage(null);
    let proposals = 0;
    try {
      for (const p of changed) {
        const res = await apiFetch<ApprovalPolicyUpdateResponse>(`${APPROVALS_API}/policies`, {
          method: "POST",
          body: { policy_key: keyOf(p), new_value: valueOf(p).trim() },
        });
        if (res?.result?.status === "pending_four_eyes") proposals += 1;
      }
      setDrafts({});
      setMessage(
        proposals
          ? { tone: "neutral", text: `${proposals === 1 ? "Ein Vorschlag wartet" : `${proposals} Vorschläge warten`} auf die zweite Zustimmung.` }
          : { tone: "ok", text: "Gespeichert." },
      );
      onChanged();
    } catch (err) {
      setMessage({ tone: "bad", text: classifyError(err).message });
    }
    await load();
    setSaving(false);
  };

  const count = (d: RuleDomain) => policies.filter((p) => p.domain === d).length;
  const example = selected && ["finance_auto_approval_max", "finance_four_eyes_min"].includes(keyOf(selected));

  return (
    <div className="grid h-full min-h-0 gap-4 overflow-y-auto lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
      <div className="min-h-0 space-y-2 lg:overflow-y-auto">
        <PillFilter<Filter>
          items={[{ id: "all", label: "Alle", count: policies.length }, ...DOMAINS.map((d) => ({ id: d, label: DOMAIN_LABEL[d], count: count(d) }))]}
          value={filter}
          onChange={setFilter}
          aria-label="Bereich"
        />
        {loading ? <Skeleton className="h-16 rounded-[12px]" /> : null}
        {DOMAINS.filter((d) => (filter === "all" || filter === d) && count(d)).map((domain) => (
          <div key={domain} className="space-y-2">
            <h2 className="pt-1 text-[13px] font-semibold text-[var(--ds-text-muted)]">{DOMAIN_LABEL[domain]}</h2>
            {policies
              .filter((p) => p.domain === domain)
              .map((p) => {
                const copy = ruleCopy(p);
                const key = keyOf(p);
                return (
                  <div
                    key={key}
                    onFocus={() => setSelectedKey(key)}
                    onClick={() => setSelectedKey(key)}
                    className={cn(
                      "flex items-center gap-4 rounded-[12px] border bg-[var(--ds-bg-surface)] px-4 py-2.5",
                      selected && keyOf(selected) === key ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                    )}
                  >
                    <button type="button" className="min-w-0 flex-1 cursor-pointer text-left">
                      <span className="block text-[13px] font-semibold">{copy.label}</span>
                      <span className="block text-xs text-[var(--ds-text-muted)]">{copy.hint}</span>
                    </button>
                    {isSwitch(p) ? (
                      <Switch
                        checked={valueOf(p) === "true"}
                        onCheckedChange={(on) => setDrafts((d) => ({ ...d, [key]: on ? "true" : "false" }))}
                        disabled={saving}
                        aria-label={copy.label}
                        className="shrink-0 [&_button[aria-checked=true]]:bg-[var(--ds-text-primary)]"
                      />
                    ) : (
                      <>
                        <input
                          value={valueOf(p)}
                          onChange={(e) => setDrafts((d) => ({ ...d, [key]: e.target.value }))}
                          disabled={saving}
                          inputMode={copy.unit ? "decimal" : "text"}
                          aria-label={copy.label}
                          placeholder="keine"
                          className={cn(
                            "rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-1.5 text-[13px] tabular-nums",
                            copy.unit ? "w-[120px] text-right" : "w-[240px]",
                          )}
                        />
                        <span className="w-7 text-[13px] text-[var(--ds-text-muted)]">{copy.unit}</span>
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        ))}
      </div>

      <Pane className="flex min-h-0 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 text-[13px]">
          {selected ? (
            <>
              <h2 className="text-[16px] font-semibold">{ruleCopy(selected).label}</h2>
              {example ? (
                <div className="space-y-2">
                  <h3 className="font-semibold">Was das bedeutet</h3>
                  {amountExamples(numberOf("finance_auto_approval_max"), numberOf("finance_four_eyes_min")).map((e) => {
                    const Icon = EXAMPLE_ICON[e.kind];
                    return (
                      <div key={e.kind} className="flex items-center gap-3 rounded-[10px] bg-[var(--ds-bg-subtle)] px-3 py-2">
                        <span className="w-24 shrink-0 font-semibold tabular-nums">{euro(e.amount)}</span>
                        <span className="flex-1">{e.text}</span>
                        <Icon className="h-4 w-4 shrink-0" />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p>{ruleCopy(selected).hint}</p>
              )}
              <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1">
                <dt className="text-[var(--ds-text-muted)]">Geändert</dt>
                <dd>{longWhen(toMillis(selected.updated_at)) || "—"}</dd>
                <dt className="text-[var(--ds-text-muted)]">Von</dt>
                <dd>{selected.updated_by || "—"}</dd>
              </dl>
              {selected.domain === "finance" ? <Hint icon={<Users className="h-4 w-4" />}>Geld-Grenzen ändern braucht zwei Zustimmungen.</Hint> : null}
            </>
          ) : null}
          {message ? <Hint tone={message.tone}>{message.text}</Hint> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 border-t border-[var(--ds-border)] px-4 py-3">
          <span className="text-xs text-[var(--ds-text-muted)]">{changed.length ? `${changed.length} ${changed.length === 1 ? "Änderung" : "Änderungen"}` : ""}</span>
          <span className="ml-auto flex gap-2">
            <Button variant="ghost" disabled={!changed.length || saving} onClick={() => setDrafts({})}>
              Zurücksetzen
            </Button>
            <Button variant="primary" disabled={!changed.length || saving} onClick={() => (critical.length ? setConfirming(true) : void save())}>
              <Check className="h-4 w-4" />
              {money ? "Änderung vorschlagen" : "Speichern"}
            </Button>
          </span>
        </div>
      </Pane>
      <ConfirmDialog
        open={confirming}
        onClose={() => setConfirming(false)}
        onConfirm={() => void save()}
        title="Freigabeschutz verringern?"
        description={`Damit fragt Archon seltener nach: ${critical.map((p) => ruleCopy(p).label).join(", ")}.`}
        confirmLabel="Ändern"
        tone="danger"
      />
    </div>
  );
}
