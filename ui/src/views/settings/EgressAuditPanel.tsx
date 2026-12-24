/* Zero-Egress audit report, egress probe and firewall log (tab 5).
 *
 * All three blocks read the *same* posture object, so they share one file to
 * keep the tab component thin.
 *
 * Two fail-closed rules are rendered explicitly:
 *   - `POST /api/security/egress-check` answers `allowed:false` for a policy
 *     block **and** for `bypassed:true`. A bypass is never a pass.
 *   - `GET .../zero-egress-audit` needs an admin session (503). A missing report
 *     is shown as a gap, never silently as "all good".
 */

import { useState } from "react";
import { AlertTriangle, RefreshCw, Search } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { Busy, ErrorBanner, Field, InfoRow, Panel, ResultBanner } from "./SettingsKit";
import type { UseZeroEgress } from "./useZeroEgress";
import type { TFn } from "./shared";
import type { EgressCheckResponse, EgressLogEntry } from "./s2-contracts";

function verdictTone(entry: EgressCheckResponse): "success" | "warning" | "danger" {
  if (entry.bypassed) return "danger";
  if (entry.allowed) return "success";
  return "warning";
}

function verdictText(entry: EgressCheckResponse, t: TFn): string {
  if (entry.bypassed) {
    return t(
      "view.settings.egress_bypassed",
      "Firewall deaktiviert (bypassed) — der Zugriff wird fail-closed blockiert. Ein Bypass ist kein Freigabe-Nachweis.",
    );
  }
  if (entry.allowed) {
    return t("view.settings.egress_allowed", "Ziel erlaubt: {reason}", { reason: entry.reason ?? "" });
  }
  return t("view.settings.egress_blocked", "Ziel blockiert: {reason}", { reason: entry.reason ?? "" });
}

export function EgressAuditPanel({ state, t }: { state: UseZeroEgress; t: TFn }) {
  const [probeUrl, setProbeUrl] = useState("");
  const audit = state.audit;
  const posture = audit;

  return (
    <>
      <Panel
        title={t("view.settings.audit_title", "Zero-Egress-Audit")}
        description={t(
          "view.settings.audit_desc",
          "Prüfbericht über Konfiguration, Docker-Worker-Netzwerkisolation (Internal=true) und die HMAC-verkettete Dispatch-Historie.",
        )}
        actions={
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void state.runAudit()}
            disabled={state.isAuditing || state.isLoading}
          >
            <Busy pending={state.isAuditing}>
              <RefreshCw className="w-3 h-3" />
              <span>{t("view.settings.audit_run", "Audit ausführen")}</span>
            </Busy>
          </Button>
        }
      >
        {state.auditError && <ErrorBanner error={state.auditError} t={t} />}

        {posture ? (
          <div className="space-y-2">
            <div className="grid gap-1.5 sm:grid-cols-2">
              <InfoRow
                label={t("view.settings.audit_worker_net", "Worker-Netzwerk")}
                value={`${posture.docker_worker_network.network_name} · ${
                  posture.docker_worker_network.internal_no_internet_route
                    ? t("view.settings.audit_internal", "internal (keine Route)")
                    : t("view.settings.audit_not_internal", "NICHT internal")
                }`}
              />
              <InfoRow
                label={t("view.settings.audit_sandbox_net", "Sandbox-Netzwerk")}
                value={`${posture.docker_sandbox_network.network_name} · ${
                  posture.docker_sandbox_network.internal_no_internet_route
                    ? t("view.settings.audit_internal", "internal (keine Route)")
                    : t("view.settings.audit_not_internal", "NICHT internal")
                }`}
              />
              <InfoRow
                label={t("view.settings.audit_hash", "Letzter Ketten-Hash")}
                value={posture.audit_chain.latest_hash || "—"}
                mono
              />
              <InfoRow
                label={t("view.settings.audit_scope", "Mandant")}
                value={
                  posture.scope.filtered
                    ? posture.scope.company_id
                    : t("view.settings.audit_scope_all", "ungefiltert")
                }
                mono
              />
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {t("view.settings.audit_zones", "Dispatches je Zone")}
              </span>
              {Object.entries(posture.recent_dispatch_zone_summary).map(([zone, count]) => (
                <Badge key={zone} tone={zone === "EXTERNAL_CLOUD" && count > 0 ? "danger" : "neutral"}>
                  {zone}: {count}
                </Badge>
              ))}
            </div>

            {posture.config_verification.issues.length > 0 && (
              <ul className="space-y-1">
                {posture.config_verification.issues.map((issue) => (
                  <li
                    key={issue}
                    className="flex items-start gap-1.5 rounded-[var(--radius-sm)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2 py-1 text-xs leading-snug text-[var(--status-danger)]"
                  >
                    <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                    <span className="select-text break-words">{issue}</span>
                  </li>
                ))}
              </ul>
            )}

            {posture.recent_dispatches.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[30rem] border-collapse text-xs">
                  <thead>
                    <tr className="text-left font-mono font-sans! uppercase tracking-wider text-[var(--text-muted)]">
                      <th className="border-b border-[var(--border-subtle)] px-1.5 py-1 font-bold">
                        {t("view.settings.audit_col_action", "Aktion")}
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-1.5 py-1 font-bold">
                        {t("view.settings.audit_col_zone", "Zone")}
                      </th>
                      <th className="border-b border-[var(--border-subtle)] px-1.5 py-1 font-bold">
                        {t("view.settings.audit_col_endpoint", "Endpunkt")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {posture.recent_dispatches.slice(0, 8).map((dispatch, index) => (
                      <tr key={`${dispatch.action ?? "d"}-${index}`}>
                        <td className="border-b border-[var(--border-subtle)] px-1.5 py-1 font-mono font-sans! text-[var(--text-secondary)]">
                          {dispatch.action ?? "—"}
                        </td>
                        <td className="border-b border-[var(--border-subtle)] px-1.5 py-1">
                          <Badge tone={dispatch.egress_zone === "EXTERNAL_CLOUD" ? "danger" : "neutral"}>
                            {dispatch.egress_zone ?? "—"}
                          </Badge>
                        </td>
                        <td className="max-w-[18rem] truncate border-b border-[var(--border-subtle)] px-1.5 py-1 font-mono font-sans! text-[var(--text-muted)]">
                          {dispatch.target_endpoint ?? "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <p className="text-xs leading-snug text-[var(--text-muted)]">
            {t(
              "view.settings.audit_empty",
              "Noch kein Prüfbericht geladen. Der Audit ist Administratoren vorbehalten (503 ohne Admin-Session).",
            )}
          </p>
        )}
      </Panel>

      <Panel
        title={t("view.settings.egress_title", "Egress-Prüfung")}
        description={t(
          "view.settings.egress_desc",
          "Testet ein Ziel gegen die Egress-Firewall. Das Ergebnis wird protokolliert und erscheint unten im Log.",
        )}
        actions={
          <Button
            size="xs"
            variant="secondary"
            onClick={() => void state.checkUrl(probeUrl)}
            disabled={state.isChecking || probeUrl.trim().length === 0}
          >
            <Busy pending={state.isChecking}>
              <Search className="w-3 h-3" />
              <span>{t("view.settings.egress_btn", "Prüfen")}</span>
            </Busy>
          </Button>
        }
      >
        <Field label={t("view.settings.egress_url", "Ziel-URL")} htmlFor="egress-url">
          <Input
            id="egress-url"
            value={probeUrl}
            placeholder="https://api.openai.com/v1/chat/completions"
            autoComplete="off"
            spellCheck={false}
            className="font-mono font-sans!"
            onChange={(e) => setProbeUrl(e.target.value)}
          />
        </Field>
        {state.checkResult && (
          <ResultBanner tone={verdictTone(state.checkResult)} message={verdictText(state.checkResult, t)} />
        )}
      </Panel>

      <EgressLogPanel logs={state.logs} t={t} />
    </>
  );
}

function EgressLogPanel({ logs, t }: { logs: EgressLogEntry[]; t: TFn }) {
  return (
    <Panel
      title={t("view.settings.egress_log_title", "Egress-Log")}
      description={t(
        "view.settings.egress_log_desc",
        "Die letzten 25 Firewall-Entscheidungen des aktiven Mandanten (neueste zuerst).",
      )}
    >
      {logs.length === 0 ? (
        <p className="text-xs text-[var(--text-muted)]">
          {t("view.settings.egress_log_empty", "Keine Einträge (oder Log nicht lesbar — Admin-Rechte nötig).")}
        </p>
      ) : (
        <ul className="space-y-0.5">
          {logs.map((entry) => {
            const allowed = entry.allowed === true || entry.allowed === 1;
            return (
              <li
                key={entry.id ?? `${entry.created_at}-${entry.hostname}`}
                className="flex items-start gap-1.5 border-b border-[var(--border-subtle)] py-1 last:border-0"
              >
                <Badge tone={allowed ? "success" : "danger"}>
                  {allowed
                    ? t("view.settings.egress_allow", "erlaubt")
                    : t("view.settings.egress_deny", "blockiert")}
                </Badge>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono font-sans! text-xs text-[var(--text-secondary)]">
                    {entry.hostname || entry.target_url || "—"}
                  </span>
                  <span className="block truncate text-xs text-[var(--text-muted)]">
                    {entry.reason ?? ""}
                  </span>
                </span>
                <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">
                  {entry.created_at ?? ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
