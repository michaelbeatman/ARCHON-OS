import { useCallback, useEffect, useState } from "react";
import { Fingerprint, Link2, RefreshCw, ShieldCheck, ShieldX } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, EmptyState, Skeleton } from "@/components/ui";
import {
  apiFetch,
  type AuditChainEntry,
  type AuditChainResponse,
  type AuditIntegrity,
  type AuditVerifyResponse,
} from "@/lib/api";
import { cn } from "@/lib/cn";
import {
  APPROVALS_API,
  classifyError,
  formatClock,
  shortHash,
  type ApprovalError,
  type TFn,
} from "@/views/approvals/shared";
import { ErrorBanner, FeedbackBanner } from "@/views/approvals/Feedback";

const CHAIN_LIMIT = 15;

export interface AuditChainPanelProps {
  t: TFn;
  /** Bumped by the parent whenever a mutation happens (policy/approve/delegation). */
  refreshToken: number;
}

export function AuditChainPanel({ t, refreshToken }: AuditChainPanelProps) {
  const [chain, setChain] = useState<AuditChainEntry[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<ApprovalError | null>(null);
  const [verifying, setVerifying] = useState<boolean>(false);
  const [integrity, setIntegrity] = useState<AuditIntegrity | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    try {
      const data = await apiFetch<AuditChainResponse>(
        `${APPROVALS_API}/audit-chain?limit=${CHAIN_LIMIT}`,
        { signal },
      );
      setChain(data?.chain ?? []);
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
  }, [load, refreshToken]);

  const verify = useCallback(async () => {
    setVerifying(true);
    setError(null);
    try {
      const data = await apiFetch<AuditVerifyResponse>(`${APPROVALS_API}/audit-verify`);
      setIntegrity(data?.integrity ?? null);
    } catch (err) {
      setError(classifyError(err));
    } finally {
      setVerifying(false);
    }
  }, []);

  const valid = integrity?.valid === true;

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center gap-2 min-w-0">
          <Link2 className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
          <CardTitle>
            {t("view.approval_policies.audit_title", "GoBD SHA-256 Hashverkettung (Letzte Revisionsänderungen)")}
          </CardTitle>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button size="icon" variant="ghost" title={t("view.approval_policies.refresh_title", "Aktualisieren")} onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("w-3.5 h-3.5", loading && "animate-spin")} />
          </Button>
          <Button size="xs" variant="primary" onClick={() => void verify()} disabled={verifying}>
            <ShieldCheck className="w-3 h-3" />
            {verifying
              ? t("view.approval_policies.verifying", "Prüfe…")
              : t("view.approval_policies.verify_chain", "Kette prüfen")}
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5">
        {error && <ErrorBanner error={error} t={t} />}

        {integrity && (
          <FeedbackBanner
            tone={valid ? "success" : "danger"}
            title={
              valid
                ? t("view.approval_policies.integrity_ok", "GoBD SHA-256 Valide")
                : t("view.approval_policies.integrity_fail", "Integritätsprüfung fehlgeschlagen")
            }
            message={
              valid
                ? t("view.approval_policies.integrity_blocks", "Blöcke: {count}", {
                    count: integrity.count ?? chain.length,
                  }) +
                  ` · ${shortHash(integrity.latest_hash, 16)}`
                : integrity.message || `— · ${shortHash(integrity.latest_hash, 16)}`
            }
            hint={
              valid
                ? integrity.hmac_active
                  ? t("view.approval_policies.integrity_hmac", "HMAC-Signatur aktiv ({count} signierte Blöcke)", {
                      count: integrity.hmac_blocks ?? 0,
                    })
                  : t("view.approval_policies.integrity_no_hmac", "Ohne HMAC — reine SHA-256-Kette")
                : integrity.broken_at_id
                  ? t("view.approval_policies.integrity_broken", "Bruch erkannt bei Block #{id}", {
                      id: integrity.broken_at_id,
                    })
                  : null
            }
          />
        )}

        {valid ? (
          <p className="text-xs text-[var(--text-muted)] font-mono font-sans! flex items-center gap-1 select-text">
            <ShieldCheck className="w-3 h-3 text-[var(--status-success)]" />
            {integrity?.message}
          </p>
        ) : integrity && !valid ? (
          <p className="text-xs text-[var(--status-danger)] font-mono font-sans! flex items-center gap-1 select-text">
            <ShieldX className="w-3 h-3" />
            {integrity.message || t("view.approval_policies.integrity_fail", "Integritätsprüfung fehlgeschlagen")}
          </p>
        ) : null}

        {loading && chain.length === 0 && (
          <div className="space-y-1.5">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-full" />
          </div>
        )}

        {!loading && chain.length === 0 && (
          <EmptyState
            icon={<Fingerprint className="w-5 h-5" />}
            title={t("view.approval_policies.audit_empty", "Noch keine Audit-Einträge")}
            description={t(
              "view.approval_policies.audit_empty_desc",
              "Sobald eine Richtlinie oder Freigabe geändert wird, erscheint hier der Hash-Block.",
            )}
          />
        )}

        {chain.length > 0 && (
          <div className="overflow-x-auto archon-scroll">
            <table className="w-full border-collapse text-left select-text">
              <thead>
                <tr className="text-xs uppercase tracking-wide text-[var(--text-muted)] border-b border-[var(--border-subtle)]">
                  <th className="py-1.5 pr-2 font-semibold">{t("view.approval_policies.th_time", "Zeit")}</th>
                  <th className="py-1.5 px-2 font-semibold">{t("view.approval_policies.th_action", "Aktion")}</th>
                  <th className="py-1.5 px-2 font-semibold">{t("view.approval_policies.th_user", "User")}</th>
                  <th className="py-1.5 pl-2 font-semibold">{t("view.approval_policies.th_hash", "Hash")}</th>
                </tr>
              </thead>
              <tbody>
                {chain.map((entry) => (
                  <tr key={entry.id} className="border-b border-[var(--border-subtle)] last:border-0">
                    <td className="py-1.5 pr-2 font-mono font-sans! text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {formatClock(entry.timestamp)}
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs text-[var(--text-primary)]">{entry.action || "—"}</span>
                        {entry.domain && (
                          <Badge tone="neutral" className="text-xs">
                            {entry.domain}
                          </Badge>
                        )}
                        {entry.signature_valid ? (
                          <Badge tone="success" className="text-xs">
                            HMAC
                          </Badge>
                        ) : null}
                      </div>
                      {entry.policy_key && (
                        <div className="text-xs font-mono font-sans! text-[var(--text-muted)] mt-0.5">{entry.policy_key}</div>
                      )}
                    </td>
                    <td className="py-1.5 px-2 font-mono font-sans! text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      {entry.user_id || "—"}
                    </td>
                    <td className="py-1.5 pl-2 font-mono font-sans! text-xs text-[var(--text-muted)]" title={entry.current_hash ?? ""}>
                      {shortHash(entry.current_hash)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
