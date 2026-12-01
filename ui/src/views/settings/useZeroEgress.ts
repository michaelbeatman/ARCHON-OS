/* State for tab 5 — Zero-Egress & Privacy.
 *
 * Endpoints and their RBAC:
 *   GET  /api/llm-providers/privacy-status           → no auth dep (public status)
 *   POST /api/llm-providers/privacy-routing          → require_admin_or_503
 *   POST /api/security/egress-check                  → no auth dep (router-level
 *                                                      forbid_viewer_writes only)
 *   GET  /api/security/egress-logs                   → require_admin_or_503
 *   GET  /api/operations/governance/zero-egress-audit → require_admin_or_503
 *
 * Two semantics that matter for the UI:
 *   1. The config merge is **strengthening-only**. Turning a switch *off* in the
 *      form may therefore have no effect — the hook re-reads the server config
 *      after every save instead of assuming the save stuck.
 *   2. `egress-check` is fail-closed: `allowed:false` is a policy decision, and
 *      `bypassed:true` (firewall disabled) is also `allowed:false`. Neither may
 *      be rendered as a pass.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  EGRESS_CHECK_API,
  EGRESS_LOGS_API,
  PRIVACY_ROUTING_API,
  PRIVACY_STATUS_API,
  ZERO_EGRESS_AUDIT_API,
  type EgressCheckResponse,
  type EgressLogEntry,
  type EgressLogsResponse,
  type PrivacyRoutingPayload,
  type PrivacyStatusResponse,
  type ZeroEgressAuditResponse,
} from "./s2-contracts";
import { toSettingsError, type SettingsError } from "./shared";

export interface RoutingDraft {
  zero_egress_strict: boolean;
  sensitive_local_routing: boolean;
  hard_block_on_local_offline: boolean;
  fallback_to_eu: boolean;
  local_llm_url: string;
}

const EMPTY_DRAFT: RoutingDraft = {
  zero_egress_strict: false,
  sensitive_local_routing: true,
  hard_block_on_local_offline: true,
  fallback_to_eu: false,
  local_llm_url: "http://127.0.0.1:11434/v1",
};

function toDraft(status: PrivacyStatusResponse | null): RoutingDraft {
  const cfg = status?.config ?? {};
  return {
    zero_egress_strict: cfg.zero_egress_strict === true,
    sensitive_local_routing: cfg.sensitive_local_routing !== false,
    hard_block_on_local_offline: cfg.hard_block_on_local_offline !== false,
    fallback_to_eu: cfg.fallback_to_eu === true,
    local_llm_url: cfg.local_llm_url || EMPTY_DRAFT.local_llm_url,
  };
}

export function useZeroEgress() {
  const { t } = useI18n();
  const [status, setStatus] = useState<PrivacyStatusResponse | null>(null);
  const [audit, setAudit] = useState<ZeroEgressAuditResponse["posture"] | null>(null);
  const [logs, setLogs] = useState<EgressLogEntry[]>([]);
  const [draft, setDraft] = useState<RoutingDraft>(EMPTY_DRAFT);
  const [isLoading, setLoading] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const [isChecking, setChecking] = useState(false);
  const [isAuditing, setAuditing] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [auditError, setAuditError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<EgressCheckResponse | null>(null);
  const ticket = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    try {
      const res = await apiFetch<PrivacyStatusResponse>(PRIVACY_STATUS_API);
      if (mine !== ticket.current) return;
      setStatus(res);
      setDraft(toDraft(res));
      setError(null);
      // Audit + logs are admin-only (503). Failures stay in their own slot so the
      // public status indicator keeps working for non-admins.
      const [auditRes, logsRes] = await Promise.all([
        apiFetch<ZeroEgressAuditResponse>(ZERO_EGRESS_AUDIT_API).catch((err) => {
          if (mine === ticket.current) {
            setAuditError(toSettingsError(err, t("view.settings.err_audit", "Zero-Egress-Audit nicht verfügbar.")));
          }
          return null;
        }),
        apiFetch<EgressLogsResponse>(`${EGRESS_LOGS_API}?limit=25`).catch(() => null),
      ]);
      if (mine !== ticket.current) return;
      if (auditRes) {
        setAudit(auditRes.posture ?? null);
        setAuditError(null);
      }
      setLogs(logsRes?.logs ?? []);
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toSettingsError(err, t("view.settings.err_privacy_load", "Datenschutz-Status konnte nicht geladen werden.")));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const patch = useCallback((next: Partial<RoutingDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setNotice(null);
  }, []);

  const isDirty =
    draft.zero_egress_strict !== toDraft(status).zero_egress_strict ||
    draft.sensitive_local_routing !== toDraft(status).sensitive_local_routing ||
    draft.hard_block_on_local_offline !== toDraft(status).hard_block_on_local_offline ||
    draft.fallback_to_eu !== toDraft(status).fallback_to_eu ||
    draft.local_llm_url !== toDraft(status).local_llm_url;

  const reset = useCallback(() => {
    setDraft(toDraft(status));
    setNotice(null);
  }, [status]);

  /** `POST /api/llm-providers/privacy-routing` — only explicit booleans go out. */
  const save = useCallback(async (): Promise<boolean> => {
    setSaving(true);
    setError(null);
    const payload: PrivacyRoutingPayload = {
      zero_egress_strict: draft.zero_egress_strict,
      sensitive_local_routing: draft.sensitive_local_routing,
      hard_block_on_local_offline: draft.hard_block_on_local_offline,
      fallback_to_eu: draft.fallback_to_eu,
      local_llm_url: draft.local_llm_url.trim(),
    };
    try {
      await apiFetch(PRIVACY_ROUTING_API, { method: "POST", body: payload });
      // Re-read instead of trusting the echo: the merge is strengthening-only, so
      // a switch turned *off* may legitimately stay on.
      await reload();
      setNotice(
        t(
          "view.settings.privacy_saved",
          "Routing-Richtlinie gespeichert. Die Zusammenführung ist rein verstärkend — ein Abschalten kann serverseitig abgelehnt werden.",
        ),
      );
      return true;
    } catch (err) {
      setError(toSettingsError(err, t("view.settings.err_privacy_save", "Routing-Richtlinie konnte nicht gespeichert werden.")));
      return false;
    } finally {
      setSaving(false);
    }
  }, [draft, reload, t]);

  /** `POST /api/security/egress-check` — an allowed:false is a verdict, not an error. */
  const checkUrl = useCallback(
    async (url: string) => {
      const target = url.trim();
      if (!target) return;
      setChecking(true);
      setError(null);
      try {
        const res = await apiFetch<EgressCheckResponse>(EGRESS_CHECK_API, {
          method: "POST",
          body: { url: target, agent_id: "agent-worker" },
        });
        setCheckResult(res);
        const logsRes = await apiFetch<EgressLogsResponse>(`${EGRESS_LOGS_API}?limit=25`).catch(() => null);
        if (logsRes?.logs) setLogs(logsRes.logs);
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.err_egress_check", "Egress-Prüfung fehlgeschlagen.")));
      } finally {
        setChecking(false);
      }
    },
    [t],
  );

  const runAudit = useCallback(async () => {
    setAuditing(true);
    setAuditError(null);
    try {
      const res = await apiFetch<ZeroEgressAuditResponse>(ZERO_EGRESS_AUDIT_API);
      setAudit(res.posture ?? null);
    } catch (err) {
      setAuditError(toSettingsError(err, t("view.settings.err_audit", "Zero-Egress-Audit nicht verfügbar.")));
    } finally {
      setAuditing(false);
    }
  }, [t]);

  /**
   * The headline mode. `fail_closed_verified` requires hard block on, no EU
   * fallback, a valid HMAC chain **and** a clean config — anything less is not
   * "Zero-Egress".
   */
  const mode = (() => {
    const cfg = draft;
    if (cfg.zero_egress_strict) {
      return { tone: "accent" as const, label: t("view.settings.mode_strict", "Zero-Egress strikt") };
    }
    if (audit?.fail_closed_verified) {
      return { tone: "success" as const, label: t("view.settings.mode_verified", "Zero-Egress verifiziert") };
    }
    if (cfg.sensitive_local_routing && cfg.hard_block_on_local_offline) {
      return { tone: "warning" as const, label: t("view.settings.mode_hybrid", "Hybrid — sensibel lokal") };
    }
    return { tone: "neutral" as const, label: t("view.settings.mode_off", "Kein Zero-Egress") };
  })();

  return {
    status,
    audit,
    logs,
    draft,
    patch,
    isDirty,
    reset,
    isLoading,
    isSaving,
    isChecking,
    isAuditing,
    error,
    dismissError: () => setError(null),
    auditError,
    notice,
    dismissNotice: () => setNotice(null),
    checkResult,
    checkUrl,
    runAudit,
    save,
    reload,
    mode,
  };
}

export type UseZeroEgress = ReturnType<typeof useZeroEgress>;
