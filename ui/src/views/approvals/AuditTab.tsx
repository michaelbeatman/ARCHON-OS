import { useCallback, useEffect, useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { Button, Chip, EmptyState, Hint, Pane, Skeleton } from "@/components/ui";
import { apiFetch, type AuditChainEntry, type AuditChainResponse, type AuditIntegrity, type AuditVerifyResponse } from "@/lib/api";
import { cn } from "@/lib/cn";
import { longWhen, toMillis } from "@/lib/messageTime";
import { APPROVALS_API, classifyError, shortHash } from "./shared";

const CHAIN_LIMIT = 15;

export function AuditTab({ refreshToken }: { refreshToken: number }) {
  const [chain, setChain] = useState<AuditChainEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [integrity, setIntegrity] = useState<AuditIntegrity | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch<AuditChainResponse>(`${APPROVALS_API}/audit-chain?limit=${CHAIN_LIMIT}`);
      setChain(data?.chain ?? []);
      setError("");
    } catch (err) {
      setError(classifyError(err).message);
    }
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  const verify = async () => {
    setVerifying(true);
    try {
      const data = await apiFetch<AuditVerifyResponse>(`${APPROVALS_API}/audit-verify`);
      setIntegrity(data?.integrity ?? null);
    } catch (err) {
      setError(classifyError(err).message);
    }
    setVerifying(false);
  };

  const valid = integrity?.valid === true;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--ds-text-muted)]">Die letzten {CHAIN_LIMIT} Änderungen, jede mit der vorigen verkettet.</span>
        <span className="ml-auto flex gap-2">
          <Button variant="ghost" onClick={() => void load()} disabled={loading}>
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
            Neu laden
          </Button>
          <Button variant="primary" onClick={() => void verify()} disabled={verifying}>
            <ShieldCheck className="h-4 w-4" />
            {verifying ? "Prüft …" : "Kette prüfen"}
          </Button>
        </span>
      </div>
      {error ? <Hint tone="bad">{error}</Hint> : null}
      {integrity ? (
        <Hint tone={valid ? "ok" : "bad"}>
          {valid ? `Unversehrt. ${integrity.count ?? chain.length} Einträge geprüft` : integrity.message || "Die Prüfung ist fehlgeschlagen"}
          {valid ? (integrity.hmac_active ? `, ${integrity.hmac_blocks ?? 0} davon signiert.` : ", ohne Signatur.") : integrity.broken_at_id ? ` (Bruch bei Eintrag ${integrity.broken_at_id}).` : ""}
          {` Letzte Prüfsumme ${shortHash(integrity.latest_hash, 16)}`}
        </Hint>
      ) : null}
      <Pane className="min-h-0 overflow-y-auto">
        {loading && !chain.length ? <Skeleton className="m-4 h-9" /> : null}
        {!loading && !chain.length ? <EmptyState icon={<ShieldCheck className="h-4 w-4" />} title="Noch keine Einträge" /> : null}
        {chain.map((entry) => (
          <div key={entry.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-[var(--ds-border)] px-4 py-2.5 text-[13px] last:border-b-0 select-text">
            <span className="w-32 shrink-0 text-[var(--ds-text-muted)] tabular-nums">{longWhen(toMillis(entry.timestamp)) || "—"}</span>
            <span className="min-w-0 flex-1">
              <span className="font-semibold">{entry.action || "—"}</span>
              {entry.policy_key ? <span className="ml-2 text-xs text-[var(--ds-text-muted)]">{entry.policy_key}</span> : null}
            </span>
            {entry.domain ? <Chip>{entry.domain}</Chip> : null}
            {entry.signature_valid ? <Chip tone="ok">signiert</Chip> : null}
            <span className="text-xs text-[var(--ds-text-muted)]">{entry.user_id || "—"}</span>
            <span className="text-xs text-[var(--ds-text-muted)]" title={entry.current_hash ?? ""}>
              {shortHash(entry.current_hash)}
            </span>
          </div>
        ))}
      </Pane>
    </div>
  );
}
