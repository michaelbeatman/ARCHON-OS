/* Big visual indicator for the active egress mode (tab 5).
 *
 * Deliberately loud: whether data may leave the machine is the single most
 * important fact in this tab, so it gets a full-width strip with its own tone,
 * not a quiet badge.
 *
 * Tone mapping is derived from the server, never assumed:
 *   - `zero_egress_strict`            → accent strip, "strikt"
 *   - `fail_closed_verified`          → success strip, "verifiziert"
 *   - hybrid (local routing+hard block) → warning strip
 *   - otherwise                       → neutral strip, explicit "kein Zero-Egress"
 */

import { Globe2, Lock, ShieldAlert, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui";
import { cn } from "@/lib/cn";
import type { TFn } from "./shared";
import type { PrivacyStatusResponse, ZeroEgressAuditResponse } from "./s2-contracts";

const STRIP: Record<string, string> = {
  accent: "border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-primary)]",
  success:
    "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success)]",
  warning:
    "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning)]",
  neutral:
    "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger)]",
};

function Icon({ tone }: { tone: string }) {
  if (tone === "success" || tone === "accent") return <ShieldCheck className="h-5 w-5 shrink-0" />;
  if (tone === "warning") return <ShieldAlert className="h-5 w-5 shrink-0" />;
  return <Globe2 className="h-5 w-5 shrink-0" />;
}

export function EgressModeBanner({
  tone,
  label,
  status,
  audit,
  t,
}: {
  tone: string;
  label: string;
  status: PrivacyStatusResponse | null;
  audit: ZeroEgressAuditResponse["posture"] | null;
  t: TFn;
}) {
  const local = status?.local_llm;
  const dsgvo = status?.dsgvo;
  const verification = status?.zero_egress_verification;
  const issues = verification?.issues ?? [];

  return (
    <div className={cn("flex flex-wrap items-start gap-3 rounded-[var(--radius-md)] border px-3 py-2.5", STRIP[tone] ?? STRIP.neutral)}>
      <Icon tone={tone} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px] font-bold leading-tight">
          {label}
          <Badge tone={tone === "neutral" ? "danger" : tone === "warning" ? "warning" : "success"}>
            {verification?.local_egress_zone ??
              t("view.settings.zone_unknown", "Zone unbekannt")}
          </Badge>
        </p>
        <p className="text-[10.5px] leading-snug opacity-90">
          {dsgvo?.label ?? t("view.settings.dsgvo_unknown", "DSGVO-Status unbekannt")}
          {local
            ? ` · ${local.available
                ? t("view.settings.local_online", "Lokal-LLM online ({ms} ms)", { ms: local.latency_ms ?? 0 })
                : t("view.settings.local_offline", "Lokal-LLM offline")}`
            : ""}
        </p>
        {audit && (
          <p className="text-[10px] leading-snug opacity-80">
            {audit.fail_closed_verified
              ? t("view.settings.fail_closed_ok", "Fail-closed-Kette verifiziert (HMAC aktiv, keine EU-Fallbacks).")
              : t("view.settings.fail_closed_bad", "Fail-closed NICHT verifiziert — Audit-Kette oder Hard-Block unvollständig.")}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-wrap items-center gap-1">
        {issues.length === 0 ? (
          <Badge tone="success">
            <Lock className="mr-1 inline h-2.5 w-2.5" />
            {t("view.settings.issues_none", "Keine Befunde")}
          </Badge>
        ) : (
          <Badge tone="danger">
            {t("view.settings.issues_count", "{count} Befund(e)", { count: issues.length })}
          </Badge>
        )}
        {audit?.audit_chain && (
          <Badge tone={audit.audit_chain.valid && audit.audit_chain.hmac_active ? "success" : "warning"}>
            {t("view.settings.chain_label", "Kette")} {audit.audit_chain.total_records}
          </Badge>
        )}
      </div>
    </div>
  );
}
