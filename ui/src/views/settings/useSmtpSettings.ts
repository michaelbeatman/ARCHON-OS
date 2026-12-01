/* State for tab 3 — SMTP & E-Mail (`archon/routers/email_settings.py`).
 *
 * Backend contracts that drive this hook:
 *   - `GET  /api/v1/settings/smtp`      → 200 `{status, config}`; password masked
 *                                         as the literal `"••••••••"` when one is
 *                                         stored, `""` when none is.
 *   - `POST /api/v1/settings/smtp`      → 200 `{status:"success"|"error"}`; a
 *                                         posted sentinel keeps the stored secret.
 *   - `POST /api/v1/settings/smtp/test` → saves first, then mails; `send_smtp_email`
 *                                         answers `"success"` / `"skipped"` / `"error"`.
 *   - `POST /api/v1/inbox/emails/sync`  → `sync_imap_inbox(limit=30)`; HTTP 500 with
 *                                         `{status:"error", message, synced:0}` on IMAP
 *                                         failure, so a failed sync still arrives as an
 *                                         `ApiError` carrying a JSON body.
 *
 * Secret hygiene: the password only ever leaves this hook when the user actually
 * typed a new value. Neither the mask nor the typed value is logged or persisted.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  EMAIL_SYNC_API,
  SMTP_API,
  SMTP_DEFAULT_PORT,
  SMTP_TEST_API,
  isPasswordMasked,
  toSettingsError,
  type EmailSyncResponse,
  type SettingsError,
  type SmtpConfig,
  type SmtpGetResponse,
  type SmtpTestResponse,
} from "./shared";

export type SmtpDraft = SmtpConfig;

export const EMPTY_SMTP_DRAFT: SmtpDraft = {
  enabled: false,
  auto_send: false,
  host: "",
  port: SMTP_DEFAULT_PORT,
  username: "",
  password: "",
  from_email: "",
  to_email: "",
  use_tls: true,
};

/** Result of the last test / sync run, rendered as a banner by the tab. */
export interface SmtpRunResult {
  tone: "success" | "warning" | "danger";
  message: string;
}

function normalise(config: Partial<SmtpConfig> | undefined): SmtpDraft {
  return {
    enabled: config?.enabled === true,
    auto_send: config?.auto_send === true,
    host: config?.host ?? "",
    port: typeof config?.port === "number" ? config.port : SMTP_DEFAULT_PORT,
    username: config?.username ?? "",
    // The mask is the "a secret is stored" marker — the draft mirrors it so the
    // input can show it, and `buildPayload` strips it again before POSTing.
    password: config?.password ?? "",
    from_email: config?.from_email ?? "",
    to_email: config?.to_email ?? "",
    use_tls: config?.use_tls !== false,
  };
}

/** Strips the sentinel; returns `null` when nothing new was typed. */
function secretFor(draftPassword: string, stored: string): string | null {
  const typed = draftPassword.trim();
  if (!typed) return null;
  if (isPasswordMasked(typed)) return null;
  if (typed === stored && !isPasswordMasked(stored)) return null;
  return typed;
}

function buildPayload(draft: SmtpDraft, stored: SmtpDraft): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    enabled: draft.enabled,
    auto_send: draft.auto_send,
    host: draft.host.trim(),
    port: Number.isFinite(draft.port) ? draft.port : SMTP_DEFAULT_PORT,
    username: draft.username.trim(),
    from_email: draft.from_email.trim(),
    to_email: draft.to_email.trim(),
    use_tls: draft.use_tls,
  };
  const secret = secretFor(draft.password, stored.password);
  if (secret !== null) payload.password = secret;
  return payload;
}

export function useSmtpSettings() {
  const { t } = useI18n();
  const [config, setConfig] = useState<SmtpDraft>(EMPTY_SMTP_DRAFT);
  const [draft, setDraft] = useState<SmtpDraft>(EMPTY_SMTP_DRAFT);
  const [isLoading, setLoading] = useState(true);
  const [isSaving, setSaving] = useState(false);
  const [isTesting, setTesting] = useState(false);
  const [isSyncing, setSyncing] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [saveResult, setSaveResult] = useState<SmtpRunResult | null>(null);
  const [testResult, setTestResult] = useState<SmtpRunResult | null>(null);
  const [syncResult, setSyncResult] = useState<SmtpRunResult | null>(null);
  const ticket = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++ticket.current;
    setLoading(true);
    try {
      const data = await apiFetch<SmtpGetResponse>(SMTP_API);
      if (mine !== ticket.current) return;
      const next = normalise(data.config);
      setConfig(next);
      setDraft(next);
      setError(null);
    } catch (err) {
      if (mine !== ticket.current) return;
      setError(toSettingsError(err, t("view.settings.err_smtp_load", "SMTP-Einstellungen konnten nicht geladen werden.")));
    } finally {
      if (mine === ticket.current) setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const patch = useCallback((next: Partial<SmtpDraft>) => {
    setDraft((prev) => ({ ...prev, ...next }));
    setSaveResult(null);
  }, []);

  const isDirty =
    draft.enabled !== config.enabled ||
    draft.auto_send !== config.auto_send ||
    draft.host !== config.host ||
    draft.port !== config.port ||
    draft.username !== config.username ||
    draft.from_email !== config.from_email ||
    draft.to_email !== config.to_email ||
    draft.use_tls !== config.use_tls ||
    secretFor(draft.password, config.password) !== null;

  const reset = useCallback(() => {
    setDraft(config);
    setSaveResult(null);
  }, [config]);

  /** Saves the form. Returns `true` on success so callers can chain a test. */
  const save = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      setSaving(true);
      setError(null);
      try {
        const data = await apiFetch<{ status?: string; message?: string }>(SMTP_API, {
          method: "POST",
          body: buildPayload(draft, config),
        });
        if (data?.status !== "success") {
          setSaveResult({
            tone: "danger",
            message: data?.message ?? t("view.settings.smtp_save_error", "Der Server hat das Speichern abgelehnt."),
          });
          return false;
        }
        // Reload instead of trusting the draft: the server is the only authority
        // on the masked password and on any coerced port value.
        await reload();
        if (!options?.silent) {
          setSaveResult({
            tone: "success",
            message: t("view.settings.smtp_saved", "SMTP-Konfiguration gespeichert."),
          });
        }
        return true;
      } catch (err) {
        setError(toSettingsError(err, t("view.settings.err_smtp_save", "Speichern fehlgeschlagen.")));
        return false;
      } finally {
        setSaving(false);
      }
    },
    [config, draft, reload, t],
  );

  /**
   * `POST /smtp/test` persists the current form first (server behaviour), so a
   * dirty form is saved before the mail goes out — and an unsaved invalid port
   * never reaches the mailer.
   */
  const test = useCallback(async () => {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      if (isDirty) {
        const ok = await save({ silent: true });
        if (!ok) return;
      }
      const data = await apiFetch<SmtpTestResponse>(SMTP_TEST_API, { method: "POST" });
      const status = data?.status ?? "error";
      const message = data?.message?.trim();
      if (status === "success") {
        setTestResult({
          tone: "success",
          message: message || t("view.settings.smtp_test_ok", "Test-Mail wurde versendet."),
        });
      } else if (status === "skipped") {
        // `send_smtp_email` reports "skipped" when SMTP is disabled or unconfigured.
        setTestResult({
          tone: "warning",
          message:
            message ||
            t("view.settings.smtp_test_skipped", "Versand übersprungen — SMTP ist deaktiviert oder unvollständig konfiguriert."),
        });
      } else {
        setTestResult({
          tone: "danger",
          message: message || t("view.settings.smtp_test_error", "Der Test-Versand ist fehlgeschlagen."),
        });
      }
    } catch (err) {
      setTestResult({
        tone: "danger",
        message: toSettingsError(err, t("view.settings.smtp_test_error", "Der Test-Versand ist fehlgeschlagen.")).message,
      });
    } finally {
      setTesting(false);
    }
  }, [isDirty, save, t]);

  /** `POST /api/v1/inbox/emails/sync` — no auth dependency, so 500 carries the body. */
  const syncInbox = useCallback(async () => {
    setSyncing(true);
    setSyncResult(null);
    try {
      const data = await apiFetch<EmailSyncResponse>(EMAIL_SYNC_API, { method: "POST" });
      const synced = data?.synced ?? 0;
      const failed = data?.failed_count ?? 0;
      const quarantined = data?.quarantined_count ?? 0;
      if (data?.status !== "success") {
        setSyncResult({
          tone: "danger",
          message: data?.message?.trim() || t("view.settings.sync_error", "E-Mail-Sync fehlgeschlagen."),
        });
        return;
      }
      const parts = [
        t("view.settings.sync_synced", "{count} neue E-Mail(s)", { count: synced }),
        failed > 0 ? t("view.settings.sync_failed", "{count} fehlgeschlagen", { count: failed }) : "",
        quarantined > 0
          ? t("view.settings.sync_quarantined", "{count} in Quarantäne", { count: quarantined })
          : "",
      ].filter(Boolean);
      setSyncResult({
        tone: failed > 0 || quarantined > 0 ? "warning" : "success",
        message: parts.join(" · "),
      });
    } catch (err) {
      // The router answers 500 with a JSON body — `ApiError.detail` carries the
      // server's own `message`, which beats the generic HTTP label.
      const detail =
        err instanceof Error && "detail" in err && typeof err.detail === "string"
          ? err.detail
          : undefined;
      setSyncResult({
        tone: "danger",
        message:
          detail ??
          toSettingsError(err, t("view.settings.sync_error", "E-Mail-Sync fehlgeschlagen."))
            .message,
      });
    } finally {
      setSyncing(false);
    }
  }, [t]);

  return {
    draft,
    patch,
    isDirty,
    isLoading,
    isSaving,
    isTesting,
    isSyncing,
    error,
    dismissError: () => setError(null),
    reload,
    reset,
    save,
    test,
    syncInbox,
    saveResult,
    testResult,
    syncResult,
    hasStoredPassword: isPasswordMasked(config.password) || config.password.length > 0,
  };
}

export type UseSmtpSettings = ReturnType<typeof useSmtpSettings>;
