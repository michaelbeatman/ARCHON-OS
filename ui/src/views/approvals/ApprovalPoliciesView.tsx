import { menuTitle } from "@/nav/navigation";
import { LineIcon } from "@/components/ui/LineIcon";
import { useCallback, useEffect, useMemo, useState } from "react";
import { BadgeCheck, RefreshCw, ShieldAlert } from "lucide-react";
import { Badge, PageHeader, PageShell, SyncHeaderButton, type TabItem, Tabs } from "@/components/ui";
import { apiFetch, ApiError, type AuditVerifyResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { useTabInUrl } from "@/lib/tabUrl";
import { AuditChainPanel } from "@/views/approvals/AuditChainPanel";
import { DelegationCard } from "@/views/approvals/DelegationCard";
import { PendingRequestsPanel } from "@/views/approvals/PendingRequestsPanel";
import { PoliciesEditorPanel } from "@/views/approvals/PoliciesEditorPanel";
import { AutonomyModulesPanel, MemoryConsolidationPanel } from "@/views/approvals/AutonomyModulesPanel";
import { CompliancePanel } from "@/views/approvals/CompliancePanel";
import { APPROVALS_API } from "@/views/approvals/shared";

type LayoutTab = "policies" | "autonomy" | "compliance" | "audit";

export function ApprovalPoliciesView() {
  const { t } = useI18n();
  // Initial-Tab aus ?tab= (z. B. Sprung aus dem Hermes-Kernel-Tab, Paket 6b).
  const [layout, setLayout] = useState<LayoutTab>(() => {
    try {
      const tab = new URLSearchParams(window.location.search).get("tab");
      return tab === "autonomy" || tab === "compliance" || tab === "audit" || tab === "policies" ? tab : "policies";
    } catch {
      return "policies";
    }
  });

  useEffect(() => {
    const onPop = () => {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "autonomy" || tab === "compliance" || tab === "audit" || tab === "policies") setLayout(tab);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  useTabInUrl(layout);
  const [refreshToken, setRefreshToken] = useState<number>(0);
  const [integrityOk, setIntegrityOk] = useState<boolean | null>(null);
  const [checking, setChecking] = useState<boolean>(false);

  /** Any mutation (approve, reject, policy write, delegation) bumps the token. */
  const bump = useCallback(() => setRefreshToken((value) => value + 1), []);

  const quickVerify = useCallback(async (signal?: AbortSignal) => {
    setChecking(true);
    try {
      const data = await apiFetch<AuditVerifyResponse>(`${APPROVALS_API}/audit-verify`, { signal });
      setIntegrityOk(data?.integrity?.valid === true);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      // A 503 means "no verified admin session" — the badge simply stays neutral.
      setIntegrityOk(err instanceof ApiError && err.status === 503 ? null : false);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void quickVerify(controller.signal);
    return () => controller.abort();
  }, [quickVerify, refreshToken]);

  const tabs = useMemo<ReadonlyArray<TabItem<LayoutTab>>>(
    () => [
      {
        id: "policies",
        label: t("view.approval_policies.tab_policies", "Richtlinien & Freigaben"),
        title: t("view.approval_policies.subtitle", "Schwellenwerte, 4-Augen-Prinzip, 24h-Eskalationsfristen"),
        icon: <LineIcon src="/static/img/cadre_icons/approvals.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "autonomy",
        label: t("view.approval_policies.tab_autonomy", "Autonomie & Module"),
        title: t("view.approval_policies.tab_autonomy_title", "36 Autonomie-Module & Gedächtnis-Konsolidierung"),
        icon: <LineIcon src="/static/img/cadre_icons/approval_autonomy.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "compliance",
        label: t("view.approval_policies.tab_compliance", "AI Act / GoBD"),
        title: t("ui.eu_ai_act_studio.tile_title", "EU AI Act & GoBD Verfahrensdokumentation (M49)"),
        icon: <LineIcon src="/static/img/cadre_icons/approval_system.png" alt="" className="h-10 w-10 object-contain" />,
      },
      {
        id: "audit",
        label: t("view.approval_policies.tab_audit", "Audit-Chain"),
        title: t("view.approval_policies.audit_title", "GoBD SHA-256 Hashverkettung"),
        icon: <LineIcon src="/static/img/cadre_icons/telemetry_audit.png" alt="" className="h-10 w-10 object-contain" />,
      },
    ],
    [t],
  );

  const integrityTone =
    integrityOk === true ? "success" : integrityOk === false ? "danger" : "neutral";

  return (
    <PageShell
      noScroll
      padded={false}
      header={
        <PageHeader
          title={menuTitle("/autonomie")}
          subtitle={t(
            "view.approval_policies.subtitle",
            "Schwellenwerte, 4-Augen-Prinzip, 24h-Eskalationsfristen & lückenlose SHA-256 Hashverkettung",
          )}
          badge={
            <span className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => void quickVerify()}
                disabled={checking}
                title={t("view.approval_policies.pending_hint_title", "Klicken zur Integritätsprüfung")}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-xs font-mono font-sans! font-bold transition-colors cursor-pointer disabled:opacity-50",
                  integrityOk === true &&
                    "bg-[var(--ds-success-soft)] text-[var(--ds-success)] border-[color-mix(in_srgb,var(--ds-success)_40%,transparent)]",
                  integrityOk === false &&
                    "bg-[var(--ds-danger-soft)] text-[var(--ds-danger)] border-[color-mix(in_srgb,var(--ds-danger)_40%,transparent)]",
                  integrityOk === null &&
                    "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] border-[var(--ds-border)]",
                )}
              >
                {checking ? (
                  <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                ) : integrityOk === false ? (
                  <ShieldAlert className="w-2.5 h-2.5" />
                ) : (
                  <BadgeCheck className="w-2.5 h-2.5" />
                )}
                {integrityOk === true
                  ? t("view.approval_policies.integrity_ok", "GoBD SHA-256 Valide")
                  : integrityOk === false
                    ? t("view.approval_policies.integrity_fail", "Integritätsprüfung fehlgeschlagen")
                    : t("view.approval_policies.integrity_unknown", "Integrität ungeprüft")}
              </button>
              <Badge tone={integrityTone} className="text-xs">
                {t("view.approval_policies.vier_augen", "Vier-Augen")}
              </Badge>
            </span>
          }
          actions={
            <SyncHeaderButton
              onClick={() => void quickVerify()}
              disabled={checking}
              spinning={checking}
              title={t("view.approval_policies.sync_title", "Integrität & Richtlinien aktualisieren (Sync)")}
            />
          }
          tabs={
            <Tabs
              variant="tiles"
              items={tabs}
              value={layout}
              onChange={setLayout}
              aria-label={t("view.approval_policies.title", "Autonomie & Freigaben")}
              className="pb-2.5"
            />
          }
        />
      }
    >
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto archon-scroll gap-2 p-2 light:bg-white">
        {layout === "policies" ? (
          <div className="grid grid-cols-1 xl:grid-cols-2 items-start">
            <div className="space-y-3 min-w-0">
              <PoliciesEditorPanel t={t} onChanged={bump} />
              <DelegationCard t={t} onChanged={bump} />
            </div>
            <div className="space-y-3 min-w-0">
              <PendingRequestsPanel t={t} onChanged={bump} />
            </div>
          </div>
        ) : layout === "autonomy" ? (
          <div className="space-y-3">
            <MemoryConsolidationPanel />
            <AutonomyModulesPanel />
          </div>
        ) : layout === "compliance" ? (
          <CompliancePanel />
        ) : (
          <div className="space-y-3">
            <AuditChainPanel t={t} refreshToken={refreshToken} />
          </div>
        )}
      </div>
    </PageShell>
  );
}
