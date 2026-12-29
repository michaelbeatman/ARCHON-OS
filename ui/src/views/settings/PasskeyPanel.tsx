/* Passkey / WebAuthn panel.
 *
 * Per-user HITL configuration plus the credential list. The browser ceremony
 * lives in `webauthn.ts`; this component only collects intent and shows state.
 *
 * `WebAuthn` needs a secure context (localhost or HTTPS) — an insecure origin
 * gets an explicit, non-alarming message instead of a failing promise.
 */

import { useEffect, useState } from "react";
import { Fingerprint, KeyRound, Plus, ShieldAlert, Trash2 } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { ConfirmDialog } from "@/components/ui";
import { Banner, Busy, CheckRow, ErrorBanner, Field, LoadingBlock, Panel } from "./SettingsKit";
import { AgentAuthenticatorPanel } from "./AgentAuthenticatorPanel";
import { isWebAuthnSupported } from "./webauthn";
import type { UsePasskeyConfig } from "./usePasskeyConfig";
import { PASSKEY_CATEGORIES, type AuthUser, type PasskeyCredential, type TFn } from "./shared";

export function PasskeyPanel({
  state,
  users,
  t,
}: {
  state: UsePasskeyConfig;
  users: AuthUser[];
  t: TFn;
}) {
  const config = state.config;
  const [enabled, setEnabled] = useState(Boolean(config.enabled));
  const [scope, setScope] = useState<string>(config.scope ?? "all");
  const [categories, setCategories] = useState<Record<string, boolean>>({});
  const [label, setLabel] = useState("");
  const [pendingRemoval, setPendingRemoval] = useState<PasskeyCredential | null>(null);

  // Re-seed the draft whenever the server state changes (load, save, remove).
  useEffect(() => {
    setEnabled(Boolean(config.enabled));
    setScope(config.scope ?? "all");
    const next: Record<string, boolean> = {};
    for (const category of PASSKEY_CATEGORIES) {
      // Legacy default: a missing key counts as enabled (`cats[k] !== false`).
      next[category.id] = config.categories?.[category.id] !== false;
    }
    setCategories(next);
  }, [config.enabled, config.scope, config.categories, config.credentials]);

  const supported = isWebAuthnSupported();
  const isIpHost = typeof window !== "undefined" && /^\d{1,3}(?:\.\d{1,3}){3}$/.test(window.location.hostname);
  const selectedScope = scope === "selected";
  const credentials = config.credentials ?? [];
  const noPasskey = credentials.length === 0;

  const dirty =
    enabled !== Boolean(config.enabled) ||
    scope !== (config.scope ?? "all") ||
    PASSKEY_CATEGORIES.some(
      (category) => categories[category.id] !== (config.categories?.[category.id] !== false),
    );

  return (
    <div id="settings-passkey-panel" className="[&_.os-banner_p:first-child]:text-base!">
    <Panel
      title={t("settings.users.passkey_title", "Passkey / WebAuthn HITL-Verifizierung (M101)")}
      description={t(
        "settings.users.passkey_desc",
        "Kryptographische Freigabe-Prüfung pro Benutzer (Google Passkey, Windows Hello, Touch ID, Hardware-Key) – optional & selektiv.",
      )}
      actions={
        <>
          <Badge tone={config.has_credentials ? "success" : "neutral"}>
            {state.isLoaded ? credentials.length : "?"} {t("view.settings.passkey_count", "Passkeys")}
          </Badge>
          <Button size="xs" variant="ghost" onClick={() => void state.reload()} disabled={state.isLoading}>
            {t("view.settings.reload", "Neu laden")}
          </Button>
        </>
      }
    >
      {state.error && <ErrorBanner error={state.error} t={t} />}
      {state.message && <Banner tone="success" title={state.message} onDismiss={state.dismissMessage} />}
      {!supported && (
        <Banner
          tone="warning"
          title={t("view.settings.webauthn_unavailable", "WebAuthn in diesem Kontext nicht verfügbar")}
          message={t(
            "view.settings.webauthn_unavailable_hint",
            "Passkeys benötigen einen sicheren Kontext (localhost oder HTTPS). Über eine LAN-IP per HTTP kann der Browser keine Credentials erzeugen.",
          )}
        />
      )}

      {supported && isIpHost && (
        <Banner
          tone="warning"
          title={t("view.settings.webauthn_ip_hint_title", "Über IP-Adresse geöffnet")}
          message={t(
            "view.settings.webauthn_ip_hint",
            "Passkeys funktionieren über IP-Adressen (z. B. 127.0.0.1) nicht — bitte die UI über http://localhost:8501 öffnen und es dort erneut versuchen.",
          )}
        />
      )}

      <Field label={t("view.settings.passkey_user", "Benutzer")} htmlFor="passkey-user">
        <Select
          id="passkey-user"
          value={state.targetUserId}
          onChange={(e) => state.setTargetUserId(e.target.value)}
          className="w-full max-w-sm"
        >
          {users.length === 0 && <option value={state.targetUserId}>{state.targetUserId}</option>}
          {users.map((user) => (
            <option key={user.id} value={user.id}>
              {user.username ?? user.id} ({user.role ?? "user"})
            </option>
          ))}
        </Select>
      </Field>

      {state.isLoading ? (
        <LoadingBlock t={t} label={t("view.settings.passkey_loading", "Lädt Passkey-Konfiguration…")} />
      ) : !state.isLoaded ? (
        <p className="text-xs leading-snug text-[var(--status-warning)]">
          {t(
            "view.settings.passkey_not_loaded",
            "Deine Passkeys konnten gerade nicht geladen werden. Es ist nichts gelöscht. Bitte die Seite in einer Minute neu laden.",
          )}
        </p>
      ) : (
        <div className="space-y-3">
          <CheckRow
            id="passkey-enabled"
            checked={enabled}
            disabled={state.isSaving || (noPasskey && !config.enabled)}
            onChange={setEnabled}
            label={t("settings.users.passkey_enable", "Aktivieren")}
            hint={t(
              "view.settings.passkey_disable_hint",
              "Abschalten ist selbst eine kritische Aktion: existieren bereits Passkeys, verlangt der Server eine Passkey-Bestätigung.",
            )}
          />

          <Field label={t("settings.users.passkey_scope_label", "Geltungsbereich")} htmlFor="passkey-scope">
            <Select
              id="passkey-scope"
              value={scope}
              disabled={state.isSaving}
              onChange={(e) => setScope(e.target.value)}
              className="w-full max-w-sm"
            >
              <option value="all">{t("settings.users.passkey_scope_all", "Für alle HITL-Freigaben erzwingen")}</option>
              <option value="selected">
                {t("settings.users.passkey_scope_selected", "Nur für ausgewählte Kategorien")}
              </option>
            </Select>
          </Field>

          <fieldset
            disabled={!selectedScope || state.isSaving}
            className={selectedScope ? "space-y-1.5" : "space-y-1.5 opacity-55"}
          >
            <legend className="mb-1 text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {t("view.settings.passkey_categories", "Kategorien")}
            </legend>
            {PASSKEY_CATEGORIES.map((category) => (
              <CheckRow
                key={category.id}
                id={`passkey-cat-${category.id}`}
                checked={categories[category.id] ?? true}
                disabled={!selectedScope || state.isSaving}
                onChange={(next) => setCategories((prev) => ({ ...prev, [category.id]: next }))}
                label={t(category.labelKey, category.fallback)}
              />
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="primary"
              disabled={!dirty || state.isSaving}
              onClick={() =>
                void state.save(enabled, selectedScope ? "selected" : "all", categories)
              }
            >
              <Busy pending={state.isSaving}>{t("settings.save_btn", "Einstellungen speichern")}</Busy>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={state.isSaving || !supported || noPasskey}
              onClick={() => void state.testPasskey()}
            >
              <Fingerprint className="w-3 h-3" />
              <span>{t("settings.users.passkey_test_btn", "Testen")}</span>
            </Button>
          </div>

          {noPasskey && (
            <p className="text-xs leading-snug text-[var(--status-warning)]">
              {t(
                "view.settings.passkey_missing_hint",
                "Für diesen Benutzer ist noch kein Passkey hinterlegt. Registriere unten zuerst einen, danach kannst du ihn testen und die Pflicht aktivieren.",
              )}
            </p>
          )}

          {/* Credentials */}
          <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
                {t("settings.users.passkey_devices_label", "Registrierte Passkeys")}
              </span>
            </div>

            {credentials.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                {t("settings.users.passkey_none", "Noch kein Passkey registriert.")}
              </p>
            ) : (
              <ul className="space-y-1">
                {credentials.map((credential) => (
                  <li
                    key={credential.id}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-card)] px-2 py-1.5"
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <KeyRound className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
                        <span className="truncate text-xs font-semibold text-[var(--text-primary)]">
                          {credential.label || "Passkey"}
                        </span>
                        <span className="shrink-0 font-mono font-sans! text-xs text-[var(--text-muted)]">
                          ({credential.id.slice(0, 12)}…)
                        </span>
                      </span>
                      <span className="truncate pl-4 font-mono text-[11px] text-[var(--text-muted)]">
                        {credential.origin || credential.rp_id
                          ? `${credential.origin || credential.rp_id}${credential.origin && credential.rp_id ? ` · RP: ${credential.rp_id}` : ""}`
                          : t("view.settings.passkey_legacy_origin", "Standard-Adresse (Desktop)")}
                      </span>
                    </span>
                    <Button
                      size="xs"
                      variant="ghost"
                      disabled={state.isSaving}
                      onClick={() => setPendingRemoval(credential)}
                      className="shrink-0 text-[var(--status-danger)]"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t("view.settings.remove", "Entfernen")}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-wrap items-end gap-2 pt-1">
              <Field
                label={t("view.settings.passkey_label", "Bezeichnung")}
                htmlFor="passkey-label"
                className="min-w-48 flex-1"
              >
                <Input
                  id="passkey-label"
                  value={label}
                  autoComplete="off"
                  placeholder="Mein Passkey"
                  onChange={(e) => setLabel(e.target.value)}
                />
              </Field>
              <Button
                size="sm"
                variant="secondary"
                disabled={state.isSaving || !supported || label.trim().length === 0}
                onClick={async () => {
                  const ok = await state.addPasskey(label.trim());
                  if (ok) setLabel("");
                }}
              >
                <Plus className="w-3 h-3" />
                <span>{t("settings.users.passkey_add_btn", "+ Passkey registrieren")}</span>
              </Button>
            </div>

            {!supported && (
              <p className="flex items-start gap-1 text-xs leading-snug text-[var(--status-warning)]">
                <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
                <span>
                  {t(
                    "view.settings.passkey_register_blocked",
                    "Registrieren und Testen sind ohne sicheren Kontext deaktiviert.",
                  )}
                </span>
              </p>
            )}
          </div>
        </div>
      )}

      <AgentAuthenticatorPanel />

      {pendingRemoval && (
        <ConfirmDialog
          open
          tone="default"
          title={t("view.settings.passkey_remove_title", "Passkey entfernen")}
          description={t(
            "view.settings.passkey_remove_body",
            "Der Passkey „{label}“ wird aus dem Konto entfernt. Ist HITL erzwungen, verlangt der Server vorher eine Bestätigung mit einem verbleibenden Passkey.",
            { label: pendingRemoval.label || "Passkey" },
          )}
          confirmLabel={t("view.settings.remove", "Entfernen")}
          loading={state.isSaving}
          onClose={() => setPendingRemoval(null)}
          onConfirm={async () => {
            const ok = await state.removePasskey(pendingRemoval.id);
            if (ok) setPendingRemoval(null);
          }}
        />
      )}
    </Panel>
    </div>
  );
}
