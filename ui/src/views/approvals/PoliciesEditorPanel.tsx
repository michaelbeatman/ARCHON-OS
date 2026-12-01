import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Lock, Save, SlidersHorizontal } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Select,
  Skeleton,
  Tabs,
  type TabItem,
} from "@/components/ui";
import {
  apiFetch,
  type ApprovalPoliciesResponse,
  type ApprovalPolicy,
  type ApprovalPolicyUpdateResponse,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  APPROVALS_API,
  DOMAIN_TABS,
  booleanChoices,
  classifyError,
  formatPolicyValue,
  isCriticalPolicyChange,
  policyDescription,
  policyKind,
  policyLabel,
  type ApprovalDomainTab,
  type ApprovalError,
  type TFn,
} from "@/views/approvals/shared";
import { ErrorBanner, FeedbackBanner } from "@/views/approvals/Feedback";

export interface PoliciesEditorPanelProps {
  t: TFn;
  /** Called after a policy write so the audit chain can refresh. */
  onChanged: () => void;
}

export function PoliciesEditorPanel({ t, onChanged }: PoliciesEditorPanelProps) {
  const [policies, setPolicies] = useState<ApprovalPolicy[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApprovalError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ApprovalDomainTab>("finance");
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirmKey, setConfirmKey] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const data = await apiFetch<ApprovalPoliciesResponse>(`${APPROVALS_API}/policies`, { signal });
      setPolicies(data?.policies ?? []);
      setError(null);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      setError(classifyError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const tabs = useMemo<ReadonlyArray<TabItem<ApprovalDomainTab>>>(
    () =>
      DOMAIN_TABS.map((tab) => ({
        id: tab.id,
        label: t(tab.labelKey, tab.labelFallback),
        title: t(tab.titleKey, tab.titleFallback),
        badge: policies.filter((p) => (p.domain ?? "") === tab.domain).length || undefined,
      })),
    [policies, t],
  );

  const activeDef = DOMAIN_TABS.find((tab) => tab.id === activeTab) ?? DOMAIN_TABS[0];
  const rows = useMemo(
    () => policies.filter((p) => (p.domain ?? "") === (activeDef?.domain ?? "finance")),
    [policies, activeDef],
  );

  const currentValue = useCallback(
    (policy: ApprovalPolicy): string => policy.policy_value ?? "",
    [],
  );

  const stagedValue = useCallback(
    (policy: ApprovalPolicy): string => {
      const key = policy.policy_key ?? "";
      return drafts[key] ?? currentValue(policy);
    },
    [drafts, currentValue],
  );

  const writePolicy = useCallback(
    async (policy: ApprovalPolicy) => {
      const key = policy.policy_key ?? "";
      const value = stagedValue(policy).trim();
      if (!key) return;
      if (value === currentValue(policy)) return;
      if (isCriticalPolicyChange(key, value) && confirmKey !== key) {
        setConfirmKey(key);
        setNotice(null);
        setError(null);
        return;
      }
      setBusyKey(key);
      setError(null);
      setNotice(null);
      try {
        const res = await apiFetch<ApprovalPolicyUpdateResponse>(`${APPROVALS_API}/policies`, {
          method: "POST",
          body: { policy_key: key, new_value: value },
        });
        const result = res?.result;
        if (result?.status === "pending_four_eyes") {
          setNotice(
            t(
              "view.approval_policies.pending_four_eyes",
              "Änderung an „{key}“ wurde als Vorschlag {proposal} zur Vier-Augen-Freigabe eingereicht.",
              { key, proposal: result.proposal_id || "—" },
            ),
          );
        } else {
          setNotice(
            t("view.approval_policies.policy_saved", "Richtlinie „{key}“ gespeichert: {value}", {
              key,
              value: result?.new_value ?? value,
            }),
          );
        }
        setConfirmKey(null);
        setDrafts((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        await load();
        onChanged();
      } catch (err) {
        setError(classifyError(err));
      } finally {
        setBusyKey(null);
      }
    },
    [stagedValue, currentValue, confirmKey, load, onChanged, t],
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <SlidersHorizontal className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>{t("view.approval_policies.policies_title", "Richtlinien & Schwellenwerte")}</CardTitle>
        </div>
        {activeDef && (
          <Badge tone="accent" className="text-[9.5px] shrink-0">
            {t(activeDef.statusKey, activeDef.statusFallback)}
          </Badge>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        <Tabs items={tabs} value={activeTab} onChange={setActiveTab} />

        {error && <ErrorBanner error={error} t={t} />}
        {notice && (
          <FeedbackBanner
            tone="info"
            title={t("view.approval_policies.policy_notice_title", "Richtlinien-Status")}
            message={notice}
          />
        )}

        {activeDef && (
          <div className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-2">
            <p className="text-[11.5px] font-semibold text-[var(--text-primary)]">
              {t(activeDef.cardTitleKey, activeDef.cardTitleFallback)}
            </p>
            <p className="text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5">
              {t(activeDef.cardDescKey, activeDef.cardDescFallback)}
            </p>
          </div>
        )}

        {loading && rows.length === 0 && (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        )}

        {!loading && rows.length === 0 && (
          <EmptyState
            icon={<SlidersHorizontal className="w-5 h-5" />}
            title={t("view.approval_policies.policies_empty", "Keine Richtlinien in diesem Bereich")}
            description={t(
              "view.approval_policies.policies_empty_desc",
              "Für diesen Bereich sind noch keine Policies geseedet.",
            )}
          />
        )}

        <div className="space-y-2">
          {rows.map((policy) => {
            const key = policy.policy_key ?? "";
            const kind = policyKind(key, policy.policy_value);
            const staged = stagedValue(policy);
            const dirty = staged.trim() !== currentValue(policy);
            const busy = busyKey === key;
            const needsConfirm = confirmKey === key;
            const locked = key === "finance_auto_approval_max";
            const choices = booleanChoices(key);

            return (
              <div
                key={key || String(policy.id)}
                className={cn(
                  "rounded-[var(--radius-md)] border p-2.5 space-y-2 transition-colors",
                  needsConfirm
                    ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]"
                    : "border-[var(--border-subtle)]",
                  busy && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-[11.5px] font-semibold text-[var(--text-primary)]">
                        {policyLabel(key, policy.label, t)}
                      </span>
                      {locked && (
                        <Badge tone="warning" className="text-[9px]">
                          <Lock className="w-2.5 h-2.5" />
                          {t("view.approval_policies.fixed_hint", "fixiert")}
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10.5px] text-[var(--text-muted)] leading-snug mt-0.5">
                      {policyDescription(key, policy.description, t)}
                    </p>
                    <div className="text-[9.5px] font-mono text-[var(--text-muted)] mt-1 select-text">
                      {key}
                      {policy.updated_at ? ` · ${policy.updated_at}` : ""}
                      {policy.updated_by ? ` · ${policy.updated_by}` : ""}
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">
                      {t("view.approval_policies.current_value", "Aktuell")}
                    </div>
                    <div className="text-[11px] font-mono font-semibold text-[var(--text-primary)]">
                      {formatPolicyValue(key, policy.policy_value)}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {kind === "boolean" ? (
                    <Select
                      value={staged === "true" ? "true" : "false"}
                      disabled={busy}
                      onChange={(event) =>
                        setDrafts((prev) => ({ ...prev, [key]: event.target.value }))
                      }
                      className="flex-1 min-w-0"
                      aria-label={policyLabel(key, policy.label, t)}
                    >
                      <option value="true">{t(choices.trueKey, choices.trueFallback)}</option>
                      <option value="false">{t(choices.falseKey, choices.falseFallback)}</option>
                    </Select>
                  ) : (
                    <Input
                      value={staged}
                      disabled={busy}
                      inputMode={kind === "amount" || kind === "hours" ? "decimal" : "text"}
                      onChange={(event) =>
                        setDrafts((prev) => ({ ...prev, [key]: event.target.value }))
                      }
                      placeholder={currentValue(policy) || "—"}
                      aria-label={policyLabel(key, policy.label, t)}
                      className="flex-1 min-w-0"
                    />
                  )}
                  <Button
                    size="xs"
                    variant={dirty ? "primary" : "ghost"}
                    disabled={!dirty || busy}
                    onClick={() => void writePolicy(policy)}
                  >
                    <Save className="w-3 h-3" />
                    {busy
                      ? t("view.approval_policies.saving", "Speichere…")
                      : t("view.approval_policies.save", "Speichern")}
                  </Button>
                </div>

                {needsConfirm && (
                  <FeedbackBanner
                    tone="warning"
                    title={t(
                      "view.approval_policies.critical_confirm",
                      "Sicherheitsrelevante Änderung: Freigabeschutz wird reduziert.",
                    )}
                    message={`${currentValue(policy) || "—"} → ${staged.trim() || "—"}`}
                    hint={t(
                      "view.approval_policies.critical_confirm_hint",
                      "Erneut auf Speichern klicken, um die Änderung verbindlich zu schreiben.",
                    )}
                  />
                )}
              </div>
            );
          })}
        </div>

        <p className="text-[10px] text-[var(--text-muted)] leading-snug flex items-start gap-1.5">
          <AlertTriangle className="w-3 h-3 mt-0.5 shrink-0" />
          {t(
            "view.approval_policies.four_eyes_footnote",
            "Finanz-Schwellenwerte können nicht im Alleingang geändert werden — die API legt stattdessen einen Vorschlag zur Vier-Augen-Freigabe an.",
          )}
          <ArrowRight className="w-3 h-3 mt-0.5 shrink-0" />
        </p>
      </CardContent>
    </Card>
  );
}
