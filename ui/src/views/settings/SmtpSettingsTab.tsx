/* Tab 3 — SMTP & E-Mail.
 *
 * Layout:
 *   1. Transport      — enable/auto-send, host/port/user/password/TLS, sender + recipient
 *   2. Testversand    — `POST /api/v1/settings/smtp/test` with a clear outcome banner
 *   3. Posteingang    — `POST /api/v1/inbox/emails/sync` with counters
 *
 * RBAC: every write path here answers **503** when the admin role is missing
 * (`require_admin_or_503`), so the banner text for `admin_required` says
 * "Admin-Session erforderlich" instead of looking like a server fault.
 *
 * Secrets: the password input renders the `••••••••` sentinel when a secret is
 * stored. It is never written to state outside this form, never logged, and the
 * hook only posts it when the user typed something new.
 */

import { KeyRound, MailCheck, RefreshCw, Save, Send, Undo2 } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import {
  Busy,
  CheckRow,
  ErrorBanner,
  Field,
  LoadingBlock,
  Panel,
  ResultBanner,
} from "./SettingsKit";
import { useSmtpSettings, type SmtpDraft } from "./useSmtpSettings";
import { SMTP_DEFAULT_PORT, type TFn } from "./shared";

function TransportFields({
  draft,
  patch,
  disabled,
  hasStoredPassword,
  t,
}: {
  draft: SmtpDraft;
  patch: (next: Partial<SmtpDraft>) => void;
  disabled: boolean;
  hasStoredPassword: boolean;
  t: TFn;
}) {
  return (
    <>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("settings.comm.smtp_host", "SMTP-Server *")} htmlFor="smtp-host">
          <Input
            id="smtp-host"
            value={draft.host}
            disabled={disabled}
            autoComplete="off"
            placeholder={t("settings.comm.ph_smtp_host", "z. B. smtp.gmail.com")}
            onChange={(e) => patch({ host: e.target.value })}
          />
        </Field>
        <Field label={t("settings.comm.smtp_port", "Port")} htmlFor="smtp-port">
          <Input
            id="smtp-port"
            type="number"
            inputMode="numeric"
            min={1}
            max={65535}
            value={String(draft.port)}
            disabled={disabled}
            placeholder={String(SMTP_DEFAULT_PORT)}
            onChange={(e) => {
              const parsed = Number.parseInt(e.target.value, 10);
              patch({ port: Number.isNaN(parsed) ? SMTP_DEFAULT_PORT : parsed });
            }}
          />
        </Field>
        <Field label={t("settings.comm.smtp_user", "Benutzername")} htmlFor="smtp-user">
          <Input
            id="smtp-user"
            value={draft.username}
            disabled={disabled}
            autoComplete="off"
            onChange={(e) => patch({ username: e.target.value })}
          />
        </Field>
        <Field
          label={t("settings.comm.smtp_password", "Passwort")}
          htmlFor="smtp-password"
          hint={
            hasStoredPassword
              ? t(
                  "view.settings.smtp_password_keep",
                  "Ein Passwort ist hinterlegt — leer lassen, um es zu behalten.",
                )
              : t("view.settings.smtp_password_empty", "Noch kein Passwort gespeichert.")
          }
        >
          <Input
            id="smtp-password"
            type="password"
            value={draft.password}
            disabled={disabled}
            autoComplete="new-password"
            leadingIcon={<KeyRound className="w-3 h-3" />}
            onChange={(e) => patch({ password: e.target.value })}
          />
        </Field>
        <Field label={t("settings.comm.smtp_from", "Absender (From)")} htmlFor="smtp-from">
          <Input
            id="smtp-from"
            type="email"
            value={draft.from_email}
            disabled={disabled}
            autoComplete="off"
            placeholder="archon@example.com"
            onChange={(e) => patch({ from_email: e.target.value })}
          />
        </Field>
        <Field label={t("settings.comm.smtp_to", "Standard-Empfänger (To)")} htmlFor="smtp-to">
          <Input
            id="smtp-to"
            type="email"
            value={draft.to_email}
            disabled={disabled}
            autoComplete="off"
            placeholder="inbox@example.com"
            onChange={(e) => patch({ to_email: e.target.value })}
          />
        </Field>
      </div>

      <div className="flex flex-wrap items-center gap-4">
        <CheckRow
          id="smtp-enabled"
          checked={draft.enabled}
          disabled={disabled}
          onChange={(next) => patch({ enabled: next })}
          label={t("settings.comm.smtp_enabled", "SMTP-Versand aktiv")}
        />
        <CheckRow
          id="smtp-auto-send"
          checked={draft.auto_send}
          disabled={disabled}
          onChange={(next) => patch({ auto_send: next })}
          label={t("settings.comm.smtp_auto_send", "Automatisch senden")}
        />
      </div>
    </>
  );
}

export function SmtpSettingsTab() {
  const { t } = useI18n();
  const state = useSmtpSettings();
  const busy = state.isSaving || state.isTesting || state.isSyncing;

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {state.error && (
        <ErrorBanner error={state.error} t={t} onDismiss={state.dismissError} />
      )}

      <Panel
        title={t("settings.comm.smtp_title", "SMTP-Versand")}
        description={t(
          "settings.comm.smtp_desc",
          "Zugangsdaten für ausgehende System-Mails. Das Passwort wird maskiert gespeichert und nie im Klartext angezeigt.",
        )}
        actions={
          <>
            <Badge tone={state.draft.enabled ? "success" : "neutral"}>
              {state.draft.enabled
                ? t("view.settings.smtp_state_on", "Aktiv")
                : t("view.settings.smtp_state_off", "Inaktiv")}
            </Badge>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void state.reload()}
              disabled={state.isLoading || busy}
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t("view.settings.reload", "Neu laden")}</span>
            </Button>
          </>
        }
      >
        {state.isLoading ? (
          <LoadingBlock t={t} label={t("view.settings.smtp_loading", "Lädt SMTP-Konfiguration...")} />
        ) : (
          <div className="space-y-3">
            {state.isDirty && (
              <p className="text-[10.5px] leading-snug text-[var(--status-warning)]">
                {t(
                  "view.settings.smtp_dirty",
                  "Ungespeicherte Änderungen — der Testversand speichert das Formular automatisch vorher.",
                )}
              </p>
            )}
            <TransportFields
              draft={state.draft}
              patch={state.patch}
              disabled={state.isSaving}
              hasStoredPassword={state.hasStoredPassword}
              t={t}
            />
            {state.saveResult && (
              <ResultBanner tone={state.saveResult.tone} message={state.saveResult.message} />
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => void state.save()}
                disabled={state.isSaving || !state.isDirty}
              >
                <Busy pending={state.isSaving}>
                  <Save className="w-3 h-3" />
                  <span>{t("settings.save_btn", "Speichern")}</span>
                </Busy>
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={state.reset}
                disabled={state.isSaving || !state.isDirty}
              >
                <Undo2 className="w-3 h-3" />
                <span>{t("view.settings.discard", "Verwerfen")}</span>
              </Button>
            </div>
          </div>
        )}
      </Panel>

      <Panel
        title={t("view.settings.smtp_test_title", "Testversand")}
        description={t(
          "view.settings.smtp_test_desc",
          "Schickt eine Test-Mail mit dem aktuell gespeicherten Setup an den Standard-Empfänger. Das Formular wird vorher gespeichert.",
        )}
        actions={
          <Button
            size="xs"
            variant="secondary"
            onClick={() => void state.test()}
            disabled={state.isLoading || busy}
          >
            <Busy pending={state.isTesting}>
              <Send className="w-3 h-3" />
              <span>{t("view.settings.smtp_test_btn", "Test-Mail senden")}</span>
            </Busy>
          </Button>
        }
      >
        {state.testResult ? (
          <ResultBanner tone={state.testResult.tone} message={state.testResult.message} />
        ) : (
          <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
            {t(
              "view.settings.smtp_test_idle",
              "Noch kein Test ausgeführt. Ergebnis erscheint hier inklusive Server-Meldung.",
            )}
          </p>
        )}
      </Panel>

      <Panel
        title={t("view.settings.sync_title", "Posteingang synchronisieren")}
        description={t(
          "view.settings.sync_desc",
          "Holt neue Nachrichten per IMAP in den Archon-Posteingang. Fehlerhafte Mails werden in Quarantäne verschoben.",
        )}
        actions={
          <Button
            size="xs"
            variant="secondary"
            onClick={() => void state.syncInbox()}
            disabled={busy}
          >
            <Busy pending={state.isSyncing}>
              <MailCheck className="w-3 h-3" />
              <span>{t("view.settings.sync_btn", "Jetzt synchronisieren")}</span>
            </Busy>
          </Button>
        }
      >
        {state.syncResult ? (
          <ResultBanner tone={state.syncResult.tone} message={state.syncResult.message} />
        ) : (
          <p className="text-[10.5px] leading-snug text-[var(--text-muted)]">
            {t(
              "view.settings.sync_idle",
              "Manueller Sync — zeigt danach Anzahl neuer, fehlgeschlagener und quarantänisierter Mails.",
            )}
          </p>
        )}
      </Panel>
    </div>
  );
}
