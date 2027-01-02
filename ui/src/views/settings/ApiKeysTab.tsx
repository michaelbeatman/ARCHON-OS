/* Tab — API-Keys & Zugriffs-Governance (P1, 12.12.2026).
 *
 * Native replacement for the generated SettingsKeysTab (classic
 * `system_settings.js` loadApiKeys/submitCreateApiKey/revoke/deleteApiKey).
 * Contracts from `archon/routers/operations_keys.py` (admin-only):
 * GET /api/operations/keys → {status, keys}
 * POST /api/operations/keys → {status, result:{raw_token,…}} (shown once)
 * GET /api/operations/keys/scopes → {status, scopes:[{scope,description}]}
 * POST /api/operations/keys/{id}/revoke
 * DELETE /api/operations/keys/{id}
 * The plaintext token exists only in this component's state after creation;
 * closing the alert clears it.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Copy, KeyRound, Plus, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui";
import { confirmAction } from "@/components/ui/confirm";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner, Field, LoadingBlock, Panel } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

interface ApiKeyEntry {
  key_id: string;
  name: string;
  key_prefix?: string;
  scopes?: string[];
  rate_limit_rpm?: number;
  rate_limit_rpd?: number;
  created_at?: string;
  last_used_at?: string | null;
  is_active?: boolean;
  expires_at?: string | null;
  expired?: boolean;
}

interface ScopeDef {
  scope: string;
  description: string;
}

const DEFAULT_SCOPES: ScopeDef[] = [
  { scope: "read_only", description: "Status & Logs lesen" },
  { scope: "kanban_rw", description: "Kanban lesen/schreiben" },
  { scope: "agent_execute", description: "Agenten starten" },
  { scope: "admin_full", description: "Voller Systemzugriff" },
];

const SCOPE_BADGE: Record<string, string> = {
  read_only: "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-secondary)] border-[var(--ds-border)]",
  kanban_rw: "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] border-[var(--ds-border)]",
  agent_execute: "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] border-[var(--ds-border)]",
  admin_full: "bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] border-[var(--ds-border)]",
};

function fmtDate(v?: string | null): string {
  if (!v) return "—";
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";

export function ApiKeysTab() {
  const { t } = useI18n();
  const [keys, setKeys] = useState<ApiKeyEntry[]>([]);
  const [scopes, setScopes] = useState<ScopeDef[]>(DEFAULT_SCOPES);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState("");
  const [selectedScopes, setSelectedScopes] = useState<string[]>(["read_only", "kanban_rw"]);
  const [rpm, setRpm] = useState("60");
  const [rpd, setRpd] = useState("5000");
  const [expiresDays, setExpiresDays] = useState("90");
  const [formError, setFormError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const tokenInputRef = useRef<HTMLInputElement | null>(null);
  const [mcp, setMcp] = useState<{ enabled: boolean; locked_by_env?: boolean } | null>(null);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [listData, scopeData] = await Promise.all([
        apiFetch<{ keys?: ApiKeyEntry[] }>("/api/operations/keys"),
        apiFetch<{ scopes?: ScopeDef[] }>("/api/operations/keys/scopes").catch(() => null),
      ]);
      setKeys(Array.isArray(listData?.keys) ? listData.keys : []);
      if (scopeData && Array.isArray(scopeData.scopes) && scopeData.scopes.length) {
        setScopes(scopeData.scopes);
      }
    } catch (err) {
      setError(toSettingsError(err, t("settings.keys.load_error", "API-Keys konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    apiFetch<{ enabled: boolean; locked_by_env?: boolean }>("/api/operations/mcp-access")
      .then(setMcp)
      .catch(() => setMcp(null));
  }, []);

  const toggleMcp = async () => {
    if (!mcp) return;
    setError(null);
    try {
      setMcp(await apiFetch("/api/operations/mcp-access", { method: "POST", body: { enabled: !mcp.enabled } }));
    } catch (err) {
      setError(toSettingsError(err, t("settings.keys.mcp_failed", "Schalter konnte nicht geändert werden.")));
    }
  };

  const toggleScope = (scope: string) =>
    setSelectedScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));

  const createKey = async () => {
    setFormError(null);
    setError(null);
    const trimmed = name.trim();
    if (!trimmed) {
      setFormError(t("settings.keys.name_required", "Bitte gib einen Namen oder Verwendungszweck an (z. B. 'n8n Automation')."));
      return;
    }
    if (selectedScopes.length === 0) {
      setFormError(t("settings.keys.scope_required", "Bitte wähle mindestens eine Berechtigung (Scope) aus."));
      return;
    }
    setIsCreating(true);
    try {
      const data = await apiFetch<{ status?: string; result?: { raw_token?: string } }>(
        "/api/operations/keys",
        {
          method: "POST",
          body: {
            name: trimmed,
            scopes: selectedScopes,
            rate_limit_rpm: parseInt(rpm, 10) || 0,
            rate_limit_rpd: parseInt(rpd, 10) || 0,
            expires_days: parseInt(expiresDays, 10) || 0,
          },
        },
      );
      const token = data?.result?.raw_token;
      if (data?.status !== "success" || !token) {
        setFormError(t("settings.keys.create_failed", "Key konnte nicht erzeugt werden."));
        return;
      }
      setNewToken(token);
      setCopied(false);
      setShowCreate(false);
      setName("");
      void reload();
    } catch (err) {
      setError(toSettingsError(err, t("settings.keys.create_failed", "Key konnte nicht erzeugt werden.")));
    } finally {
      setIsCreating(false);
    }
  };

  const copyToken = async () => {
    if (!newToken) return;
    try {
      await navigator.clipboard.writeText(newToken);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      tokenInputRef.current?.select();
      try {
        document.execCommand("copy");
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      } catch {
        /* Clipboard nicht verfügbar — Token bleibt sichtbar zum manuellen Kopieren. */
      }
    }
  };

  const revokeKey = async (key: ApiKeyEntry) => {
    const ok = await confirmAction({
      title: t("settings.keys.revoke_title", "API-Key sperren?"),
      description: t("settings.keys.revoke_confirm", `Möchtest du den API-Key „${key.name}“ wirklich unwiderruflich sperren? Bereits angebundene Dienste (n8n, Telegram) haben danach keinen Zugriff mehr.`),
      confirmLabel: t("settings.keys.revoke_action", "Sperren"),
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(key.key_id);
    setError(null);
    try {
      await apiFetch(`/api/operations/keys/${encodeURIComponent(key.key_id)}/revoke`, {
        method: "POST",
        body: { revoked_by: "admin" },
      });
      setNotice(t("settings.keys.revoked_notice", "Key widerrufen."));
      void reload();
    } catch (err) {
      setError(toSettingsError(err, t("settings.keys.revoke_failed", "Konnte Key nicht sperren.")));
    } finally {
      setBusyId(null);
    }
  };

  const deleteKey = async (key: ApiKeyEntry) => {
    const ok = await confirmAction({
      title: t("settings.keys.delete_title", "API-Key entfernen?"),
      description: t("settings.keys.delete_confirm", `Soll der inaktive Key „${key.name}“ endgültig aus der Übersicht entfernt werden? (Das SHA-256 Audit-Log bleibt rechtssicher erhalten)`),
      confirmLabel: t("common.delete", "Entfernen"),
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(key.key_id);
    setError(null);
    try {
      await apiFetch(`/api/operations/keys/${encodeURIComponent(key.key_id)}`, { method: "DELETE" });
      setNotice(t("settings.keys.deleted_notice", "Key entfernt."));
      void reload();
    } catch (err) {
      setError(toSettingsError(err, t("settings.keys.delete_failed", "Konnte Key nicht löschen.")));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}

      <Panel
        title={t("settings.keys.title", "API-Keys & Zugriffs-Governance")}
        description={t(
          "settings.keys.desc",
          "Verwalte kryptografische API-Tokens für n8n, Telegram und MCP-Clients mit Scopes, Rate-Limits und GoBD/ISO-Auditierung.",
        )}
        actions={
          <>
            <Button size="xs" variant="ghost" onClick={() => void reload()} disabled={isLoading}>
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t("common.refresh", "Aktualisieren")}</span>
            </Button>
            <Button size="sm" variant="primary" onClick={() => setShowCreate((v) => !v)}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t("settings.keys.new_key_btn", "+ Neuen API-Key generieren")}</span>
            </Button>
          </>
        }
      >
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
          {scopes.map((s) => (
            <div key={s.scope} className="space-y-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-3">
              <span className={`inline-block rounded border px-1.5 py-0.2 text-xs font-bold ${SCOPE_BADGE[s.scope] ?? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] border-[var(--ds-border)]"}`}>
                {s.scope}
              </span>
              <p className="text-xs text-[var(--ds-text-muted)]">{s.description}</p>
            </div>
          ))}
        </div>
      </Panel>

      {mcp && (
        <Panel
          title={t("settings.keys.mcp_title", "MCP-Schnittstelle")}
          description={
            mcp.enabled
              ? t("settings.keys.mcp_on", "Eingeschaltet: Agenten mit gültigem Schlüssel können Archon steuern.")
              : t("settings.keys.mcp_off", "Ausgeschaltet: Kein Agent kommt über MCP an Archon.")
          }
          actions={
            <Button size="sm" variant={mcp.enabled ? "secondary" : "primary"} disabled={mcp.locked_by_env} onClick={() => void toggleMcp()}>
              {mcp.enabled ? t("settings.keys.mcp_disable", "Abschalten") : t("settings.keys.mcp_enable", "Einschalten")}
            </Button>
          }
        >
          {mcp.locked_by_env && <Banner tone="warning" title={t("settings.keys.mcp_env", "Per ARCHON_MCP_DISABLED fest abgeschaltet.")} />}
        </Panel>
      )}

      {newToken && (
        <div className="space-y-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
              {t("settings.keys.token_alert_title", "API-Key erfolgreich generiert!")}
            </span>
            <button
              type="button"
              onClick={() => setNewToken(null)}
              className="cursor-pointer text-xs text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]"
              aria-label={t("common.close", "Schließen")}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <p className="text-xs text-[var(--ds-text-primary)]">
            {t("settings.keys.copy_prefix", "Kopiere diesen Key")} <strong>{t("settings.keys.copy_now", "jetzt")}</strong>
            {t("settings.keys.copy_mid", ". Gemäß ISO 27001 & GoBD-Rechtssicherheit wird der Klartext-Token")}
            <strong> {t("settings.keys.copy_once", "nur ein einziges Mal")}</strong>
            {t("settings.keys.copy_tail", " angezeigt und danach ausschließlich als SHA-256-Hash gespeichert:")}
          </p>
          <div className="flex items-center gap-2">
            <input ref={tokenInputRef} type="text" readOnly value={newToken} className={`${inputCls} flex-1 select-all font-bold`} />
            <Button size="sm" variant="primary" onClick={() => void copyToken()}>
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{copied ? t("settings.keys.copied", "Kopiert!") : t("settings.keys.copy_btn", "Kopieren")}</span>
            </Button>
          </div>
        </div>
      )}

      {showCreate && (
        <Panel title={t("settings.keys.create_title", "Neuen API-Key anlegen")}>
          <div className="space-y-3">
            <Field label={t("settings.keys.field_name", "Name / Zweck *")} htmlFor="new-key-name">
              <input
                id="new-key-name"
                type="text"
                value={name}
                placeholder={t("settings.keys.ph_key_name", "z. B. n8n Master Automation oder Telegram Bot")}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
                autoComplete="off"
              />
            </Field>
            <div>
              <span className="mb-1.5 block text-xs font-bold ">
                {t("settings.keys.field_scopes", "Berechtigungen (Scopes)")}
              </span>
              <div className="grid grid-cols-2 gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--surface-canvas)] p-2.5">
                {scopes.map((s) => (
                  <label key={s.scope} className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedScopes.includes(s.scope)}
                      onChange={() => toggleScope(s.scope)}
                      className="rounded border-[var(--ds-border)] accent-[var(--ds-accent)]"
                    />
                    <span>
                      <span className="block text-xs font-bold">{s.scope}</span>
                      <span className="block text-xs text-[var(--ds-text-muted)]">{s.description}</span>
                    </span>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label={t("settings.keys.expires", "Gültig (Tage)")} htmlFor="new-key-expiry">
                <input id="new-key-expiry" type="number" min={0} max={3650} value={expiresDays} onChange={(e) => setExpiresDays(e.target.value)} className={inputCls} />
                <span className="text-xs text-[var(--ds-text-muted)]">{t("settings.keys.expires_never", "0 = ohne Ablauf")}</span>
              </Field>
              <Field label={t("settings.keys.limit_rpm", "Limit / Minute (RPM)")} htmlFor="new-key-rpm">
                <input id="new-key-rpm" type="number" min={0} value={rpm} onChange={(e) => setRpm(e.target.value)} className={inputCls} />
                <span className="text-xs text-[var(--ds-text-muted)]">{t("settings.keys.limit_unlimited", "0 = unbegrenzt")}</span>
              </Field>
              <Field label={t("settings.keys.limit_rpd", "Limit / Tag (RPD)")} htmlFor="new-key-rpd">
                <input id="new-key-rpd" type="number" min={0} value={rpd} onChange={(e) => setRpd(e.target.value)} className={inputCls} />
                <span className="text-xs text-[var(--ds-text-muted)]">{t("settings.keys.limit_unlimited", "0 = unbegrenzt")}</span>
              </Field>
            </div>
            {formError && <Banner tone="danger" title={formError} />}
            <div className="flex items-center justify-end gap-2">
              <Button size="sm" variant="secondary" onClick={() => setShowCreate(false)}>
                {t("common.cancel", "Abbrechen")}
              </Button>
              <Button size="sm" variant="primary" onClick={() => void createKey()} disabled={isCreating}>
                <Busy pending={isCreating}>{t("settings.keys.create_btn", "Key erzeugen")}</Busy>
              </Button>
            </div>
          </div>
        </Panel>
      )}

      <Panel
        title={t("settings.keys.table_title", "Aktive & Widerrufene API-Keys")}
        actions={<span className="rounded-full border border-[var(--ds-border)] bg-[var(--surface-canvas)] px-2 py-0.5 text-xs font-bold">{keys.length} Keys</span>}
      >
        {isLoading ? (
          <LoadingBlock t={t} label={t("settings.keys.loading", "Lade API-Keys…")} />
        ) : keys.length === 0 ? (
          <div className="flex flex-col items-center gap-1.5 py-8 text-center">
            <KeyRound className="mb-1 h-6 w-6 text-[var(--ds-text-muted)]" />
            <span className="text-xs font-bold">{t("settings.keys.no_keys", "Noch keine API-Keys vorhanden")}</span>
            <span className="text-xs text-[var(--ds-text-muted)]">
              {t("settings.keys.api_keys_hint", "Klicke oben rechts auf \"+ Neuen API-Key generieren\", um n8n oder Clients anzubinden.")}
            </span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-[var(--border)] bg-[var(--surface-canvas)] text-xs uppercase text-[var(--ds-text-muted)]">
                  <th className="px-4 py-2.5 font-bold">{t("settings.keys.col_name", "Name / Verwendungszweck")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_prefix", "Key-Präfix")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_scopes", "Scopes")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_limits", "Rate-Limits")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_created", "Erstellt am")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_last_used", "Letzte Nutzung")}</th>
                  <th className="px-3 py-2.5 font-bold">{t("settings.keys.col_status", "Status")}</th>
                  <th className="px-4 py-2.5 text-right font-bold">{t("common.actions", "Aktionen")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)] text-xs">
                {keys.map((k) => {
                  const active = Boolean(k.is_active);
                  return (
                    <tr key={k.key_id} className="transition-colors hover:bg-[var(--surface-canvas)]">
                      <td className="px-4 py-2.5 font-sans font-bold text-[var(--ds-text-primary)]">{k.name}</td>
                      <td className="px-3 py-2.5 text-[var(--ds-text-muted)]">{k.key_prefix || "—"}</td>
                      <td className="px-3 py-2.5">
                        <div className="flex flex-wrap gap-1">
                          {(k.scopes ?? []).map((s) => (
                            <span key={s} className={`rounded border px-1.5 py-0.2 text-xs font-bold ${SCOPE_BADGE[s] ?? "bg-[var(--ds-bg-subtle)] text-[var(--ds-text-muted)] border-[var(--ds-border)]"}`}>
                              {s}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[var(--ds-text-muted)]">
                        {k.rate_limit_rpm ? `${k.rate_limit_rpm} / Min` : "∞"} | {k.rate_limit_rpd ? `${k.rate_limit_rpd} / Tag` : "∞"}
                      </td>
                      <td className="px-3 py-2.5 text-xs text-[var(--ds-text-muted)]">{fmtDate(k.created_at)}</td>
                      <td className="px-3 py-2.5 text-xs text-[var(--ds-text-muted)]">{k.last_used_at ? fmtDate(k.last_used_at) : t("settings.keys.never", "Nie")}</td>
                      <td className="px-3 py-2.5">
                        {active && k.expired ? (
                          <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-warning)]">ABGELAUFEN</span>
                        ) : active ? (
                          <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">AKTIV</span>
                        ) : (
                          <span className="rounded-full bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-xs font-bold text-[var(--ds-text-muted)]">WIDERRUFEN</span>
                        )}
                        {active && k.expires_at && <div className="text-xs text-[var(--ds-text-muted)]">{t("settings.keys.until", "bis")} {fmtDate(k.expires_at)}</div>}
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        {active ? (
                          <Button size="xs" variant="ghost" disabled={busyId === k.key_id} onClick={() => void revokeKey(k)} className="border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] font-bold text-[var(--ds-warning)] hover:bg-[var(--ds-bg-subtle)]">
                            {t("settings.keys.revoke_btn", "Widerrufen")}
                          </Button>
                        ) : (
                          <Button size="xs" variant="ghost" disabled={busyId === k.key_id} onClick={() => void deleteKey(k)} className="border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] font-bold text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]">
                            {t("settings.keys.delete_btn", "Löschen")}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </div>
  );
}

export default ApiKeysTab;
