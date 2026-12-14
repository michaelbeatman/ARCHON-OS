/* Kommunikations-Tab nativ (P1f, 13.12.2026) — ersetzt die generierte
 * Comm-Capture-Tab (SMTP / Telegram / n8n gestapelt wie im Classic).
 *
 * Verträge:
 *   SMTP:     GET|POST /api/v1/settings/smtp, POST /api/v1/settings/smtp/test
 *             (Test speichert zuerst, wie Classic testSmtpConnection)
 *   Telegram: GET|POST /api/guardian/plugins/evey-telegram-ux/config
 *             Token wird nur maskiert vom Server geliefert; gesendet wird
 *             ein neues Token nur, wenn der Nutzer eins eingegeben hat
 *             (Server behandelt Maskenwerte als unverändert).
 *   n8n:      kein Persistenz-Endpunkt (Classic hatte hartcodierte Werte
 *             und einen Fake-Ping) — native Fassung führt einen echten
 *             Health-Check gegen {origin}/healthz aus und sagt das offen.
 *
 * Die Kalender-Sync-Karte der generierten Tab war im React-Modal bereits
 * tot (Classic bindet seine eigene DOM-Kopie in der Kalender-Ansicht,
 * die Modal-Kopie hatte keine Handler) — sie entfällt hier; Kalender-
 * Einstellungen gehören in die Kalender-Ansicht (Backlog).
 * "In Hermes Core bearbeiten" bleibt transitional über den Bus (bis P7).
 */

import { useEffect, useState } from "react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Banner, Busy, CheckRow, ErrorBanner, Field, LoadingBlock, Panel } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 font-mono text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500";

export function SettingsCommTab() {
  const { t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // SMTP
  const [smtpReady, setSmtpReady] = useState(false);
  const [smtpEnabled, setSmtpEnabled] = useState(false);
  const [smtpAuto, setSmtpAuto] = useState(false);
  const [smtpHost, setSmtpHost] = useState("");
  const [smtpPort, setSmtpPort] = useState("587");
  const [smtpUser, setSmtpUser] = useState("");
  const [smtpPass, setSmtpPass] = useState("");
  const [smtpFrom, setSmtpFrom] = useState("");
  const [smtpTo, setSmtpTo] = useState("");
  const [smtpTls, setSmtpTls] = useState(true);
  const [smtpFeedback, setSmtpFeedback] = useState<string | null>(null);
  const [smtpBusy, setSmtpBusy] = useState(false);

  // Telegram (Guardian-Plugin evey-telegram-ux)
  const [tgTokenSet, setTgTokenSet] = useState(false);
  const [tgTokenMasked, setTgTokenMasked] = useState("");
  const [tgNewToken, setTgNewToken] = useState("");
  const [tgChatIds, setTgChatIds] = useState("");
  const [tgSilent, setTgSilent] = useState(false);
  const [tgBusy, setTgBusy] = useState(false);

  // n8n (lokal, kein Backend)
  const [n8nUrl, setN8nUrl] = useState("http://localhost:5678/webhook/");
  const [n8nKey, setN8nKey] = useState("");
  const [n8nPingBusy, setN8nPingBusy] = useState(false);
  const [n8nPingResult, setN8nPingResult] = useState<string | null>(null);

  const loadSmtp = async () => {
    try {
      const data = await apiFetch<Rec>("/api/v1/settings/smtp");
      const cfg = asRec(data.config);
      setSmtpEnabled(cfg.enabled === true);
      setSmtpAuto(cfg.auto_send === true);
      setSmtpHost(sStr(cfg, "host"));
      setSmtpPort(String(typeof cfg.port === "number" ? cfg.port : parseInt(sStr(cfg, "port"), 10) || 587));
      setSmtpUser(sStr(cfg, "username"));
      setSmtpPass(sStr(cfg, "password"));
      setSmtpFrom(sStr(cfg, "from_email"));
      setSmtpTo(sStr(cfg, "to_email"));
      setSmtpTls(cfg.use_tls !== false);
      setSmtpReady(true);
    } catch {
      setSmtpFeedback(t("settings.comm.smtp_load_error", "Fehler beim Laden der SMTP-Einstellungen."));
    }
  };

  const loadTelegram = async () => {
    try {
      const data = await apiFetch<Rec>("/api/guardian/plugins/evey-telegram-ux/config");
      const cfg = asRec(data.config);
      setTgTokenSet(cfg.bot_token_set === true || (typeof cfg.bot_token === "string" && cfg.bot_token.length > 0));
      setTgTokenMasked(sStr(cfg, "bot_token"));
      setTgChatIds(sStr(cfg, "allowed_chat_ids"));
      setTgSilent(cfg.silent_notifications === true);
    } catch {
      /* Anzeige bleibt im Leerzustand — Speichern meldet Fehler ehrlich */
    }
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      await Promise.all([loadSmtp(), loadTelegram()]);
      if (alive) setIsLoading(false);
    })();
    return () => {
      alive = false;
    };
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const smtpStatus = !smtpReady
    ? t("settings.comm.smtp_loading", "Wird geladen …")
    : smtpEnabled && smtpHost
      ? `${t("settings.comm.smtp_active", "Aktiv")} (${smtpAuto ? t("settings.comm.smtp_auto_on", "Auto-Versand AN") : t("settings.comm.smtp_manual", "Manuell")})`
      : smtpFeedback && smtpFeedback.startsWith("Fehler")
        ? t("settings.comm.smtp_error_state", "Fehler beim Laden")
        : t("settings.comm.smtp_inactive", "Inaktiv / Nicht konfiguriert");

  const saveSmtp = async (showNotice = true): Promise<boolean> => {
    setSmtpBusy(true);
    if (showNotice) setSmtpFeedback(t("settings.comm.saving", "Speichere …"));
    try {
      const r = await fetch("/api/v1/settings/smtp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: smtpEnabled,
          auto_send: smtpAuto,
          host: smtpHost.trim(),
          port: parseInt(smtpPort, 10) || 587,
          username: smtpUser.trim(),
          password: smtpPass,
          from_email: smtpFrom.trim(),
          to_email: smtpTo.trim(),
          use_tls: smtpTls,
        }),
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      if (showNotice) setSmtpFeedback(t("settings.comm.smtp_saved", "Erfolgreich gespeichert!"));
      void loadSmtp();
      return true;
    } catch (err) {
      setSmtpFeedback(`✕ ${err instanceof Error ? err.message : String(err)}`);
      return false;
    } finally {
      setSmtpBusy(false);
    }
  };

  const testSmtp = async () => {
    setSmtpFeedback(t("settings.comm.sending_test", "Sende Test-E-Mail …"));
    if (!(await saveSmtp(false))) return;
    setSmtpBusy(true);
    try {
      const r = await fetch("/api/v1/settings/smtp/test", { method: "POST" });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (d.status === "sent") {
        setSmtpFeedback(t("settings.comm.test_sent", "Test-Mail erfolgreich gesendet!"));
        setNotice(t("settings.comm.test_sent_notice", "Test-Mail wurde erfolgreich zugestellt!"));
      } else {
        throw new Error(typeof d.message === "string" ? d.message : typeof d.detail === "string" ? d.detail : t("settings.comm.test_failed", "Senden fehlgeschlagen"));
      }
    } catch (err) {
      setSmtpFeedback(`✕ ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setSmtpBusy(false);
    }
  };

  const saveTelegram = async () => {
    setTgBusy(true);
    setError(null);
    setNotice(null);
    try {
      const cfg: Rec = {
        allowed_chat_ids: tgChatIds.trim(),
        silent_notifications: tgSilent,
      };
      const token = tgNewToken.trim();
      if (token) cfg.bot_token = token;
      const r = await fetch("/api/guardian/plugins/evey-telegram-ux/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ config: cfg }),
      });
      const d = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok || (typeof d.status === "string" && d.status !== "success")) {
        throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
      }
      setTgNewToken("");
      setNotice(t("settings.comm.telegram_saved", "Telegram-Einstellungen gespeichert."));
      void loadTelegram();
    } catch (err) {
      setError(toSettingsError(err, t("settings.comm.telegram_save_failed", "Telegram-Einstellungen konnten nicht gespeichert werden.")));
    } finally {
      setTgBusy(false);
    }
  };

  const pingN8n = async () => {
    setN8nPingBusy(true);
    setN8nPingResult(null);
    try {
      const raw = n8nUrl.trim() || "http://localhost:5678/webhook/";
      const origin = new URL(raw).origin;
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 4000);
      try {
        await fetch(`${origin}/healthz`, { method: "GET", mode: "no-cors", signal: ctrl.signal });
        setN8nPingResult(t("settings.comm.n8n_reachable", "✓ n8n unter {origin} erreichbar.", { origin }));
      } finally {
        window.clearTimeout(timer);
      }
    } catch {
      setN8nPingResult(t("settings.comm.n8n_unreachable", "✕ n8n nicht erreichbar (läuft der Dienst auf Port 5678?)."));
    } finally {
      setN8nPingBusy(false);
    }
  };

  return (
    <div className="h-full space-y-4 overflow-y-auto pr-1">
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {isLoading ? (
        <LoadingBlock t={t} />
      ) : (
        <>
          <div>
            <h4 className="mb-1 text-sm font-bold text-[var(--text-primary)]">
              {t("settings.comm.smtp_title", "E-Mail & SMTP Benachrichtigungen")}
            </h4>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {t(
                "settings.comm.smtp_desc",
                "Hinterlege hier die SMTP-Zugangsdaten deines Mail-Servers. Fertige Berichte, wichtige Zwischenberichte und HITL-Approval-Anfragen können bei aktiver Option vollautomatisch an deine Adresse versendet werden.",
              )}
            </p>
          </div>
          <Panel
            title={t("settings.comm.smtp_status_title", "SMTP-Status")}
            actions={
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${smtpEnabled && smtpHost ? "bg-emerald-500" : "bg-zinc-400"}`} />
                <span className="text-[10px] font-mono text-[var(--text-muted)]">{smtpStatus}</span>
              </div>
            }
          >
            <div className="space-y-3">
              <CheckRow
                id="setting-smtp-enabled"
                checked={smtpEnabled}
                onChange={setSmtpEnabled}
                label={t("settings.comm.smtp_enable", "SMTP-Versand aktivieren")}
                disabled={smtpBusy}
              />
              <CheckRow
                id="setting-smtp-auto-send"
                checked={smtpAuto}
                onChange={setSmtpAuto}
                label={t("settings.comm.auto_report_title", "Automatischer Bericht- & Approval-Versand")}
                hint={t(
                  "settings.comm.auto_report_desc",
                  "Wenn aktiv, werden Berichte bei Fertigstellung, Zwischenberichte und Genehmigungs-Meldungen automatisch an die Empfängeradresse gemailt.",
                )}
                disabled={smtpBusy}
              />
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label={t("settings.comm.smtp_host_label", "SMTP Server / Host")} htmlFor="setting-smtp-host">
                  <input id="setting-smtp-host" type="text" placeholder="smtp.gmail.com oder mail.domain.de" className={inputCls} value={smtpHost} disabled={smtpBusy} onChange={(e) => setSmtpHost(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.port_label", "Port")} htmlFor="setting-smtp-port">
                  <input id="setting-smtp-port" type="number" placeholder="587" className={inputCls} value={smtpPort} disabled={smtpBusy} onChange={(e) => setSmtpPort(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.smtp_user_label", "Benutzername / Login-E-Mail")} htmlFor="setting-smtp-user">
                  <input id="setting-smtp-user" type="text" placeholder="deine-mail@domain.de" className={inputCls} value={smtpUser} disabled={smtpBusy} onChange={(e) => setSmtpUser(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.smtp_pass_label", "Passwort / App-Token")} htmlFor="setting-smtp-pass">
                  <input id="setting-smtp-pass" type="password" autoComplete="new-password" placeholder="••••••••••••••••" className={inputCls} value={smtpPass} disabled={smtpBusy} onChange={(e) => setSmtpPass(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.smtp_from_label", "Absender E-Mail (From)")} htmlFor="setting-smtp-from">
                  <input id="setting-smtp-from" type="email" placeholder="archon@domain.de" className={inputCls} value={smtpFrom} disabled={smtpBusy} onChange={(e) => setSmtpFrom(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.smtp_to_label", "Standard Empfänger E-Mail (To)")} htmlFor="setting-smtp-to">
                  <input id="setting-smtp-to" type="email" placeholder="chef@domain.de" className={inputCls} value={smtpTo} disabled={smtpBusy} onChange={(e) => setSmtpTo(e.target.value)} />
                </Field>
              </div>
              <CheckRow
                id="setting-smtp-tls"
                checked={smtpTls}
                onChange={setSmtpTls}
                label={t("settings.comm.starttls_label", "STARTTLS Verschlüsselung erzwingen (empfohlen für Port 587)")}
                disabled={smtpBusy}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <div className="flex gap-2">
                  <Button size="sm" variant="primary" onClick={() => void saveSmtp()} disabled={smtpBusy}>
                    <Busy pending={smtpBusy}>{t("settings.comm.smtp_save", "SMTP Speichern")}</Busy>
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => void testSmtp()} disabled={smtpBusy}>
                    <Busy pending={smtpBusy}>{t("settings.comm.smtp_test", "Test-E-Mail senden")}</Busy>
                  </Button>
                </div>
                <span id="smtp-feedback" className="font-mono text-xs">{smtpFeedback}</span>
              </div>
            </div>
          </Panel>

          <div className="border-t border-[var(--border)] pt-4">
            <h4 className="mb-1 text-sm font-bold text-[var(--text-primary)]">
              {t("settings.comm.telegram_title", "Telegram Bot Anbindung & 2-Way Stream")}
            </h4>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {t("settings.comm.telegram_desc", "Der Telegram-Bot streamt mobile Eingaben direkt in den Triage-Eingang und ermöglicht das Steuern von Tasks via Messenger.")}
            </p>
          </div>
          <Panel
            title={t("settings.comm.telegram_stream", "Telegram Stream")}
            description={tgTokenSet ? t("settings.comm.telegram_active", "Aktiv (/inbox/telegram)") : t("settings.comm.telegram_no_token", "Kein Token gesetzt")}
            actions={
              <Button
                size="sm"
                variant="secondary"
                onClick={() => {
                  try {
                    window.sessionStorage.setItem("archon:hermes-profile-intent", "telegram_bot");
                  } catch {
                    /* ignore */
                  }
                  window.dispatchEvent(
                    new CustomEvent("archon:settings-goto", { detail: { tab: "kernel", profileId: "telegram_bot" } }),
                  );
                  window.dispatchEvent(
                    new CustomEvent("archon:hermes-profile-intent", { detail: { profileId: "telegram_bot" } }),
                  );
                }}
              >
                {t("settings.comm.edit_in_core", "In Hermes Core bearbeiten")}
              </Button>
            }
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field
                  label={t("settings.comm.bot_token_label", "Bot Token (aus BotFather)")}
                  hint={tgTokenSet ? t("settings.comm.token_hint_set", "Aktuell gesetzt: {masked} — leer lassen = unverändert.", { masked: tgTokenMasked || "••••" }) : t("settings.comm.token_hint_unset", "Noch kein Token gesetzt.")}
                  htmlFor="setting-telegram-token"
                >
                  <input
                    id="setting-telegram-token"
                    type="password"
                    autoComplete="new-password"
                    placeholder={tgTokenSet ? "••••••••:••••••••••••••••" : t("settings.comm.token_placeholder", "Bot-Token eingeben")}
                    className={inputCls}
                    value={tgNewToken}
                    disabled={tgBusy}
                    onChange={(e) => setTgNewToken(e.target.value)}
                  />
                </Field>
                <Field label={t("settings.comm.chat_id_label", "Standard Empfänger / Chat ID")} hint={t("settings.comm.chat_id_hint", "Erlaubte Chat-IDs (kommagetrennt) — TELEGRAM_ALLOWED_USERS im telegram_bot-Profil.")} htmlFor="setting-telegram-chatid">
                  <input id="setting-telegram-chatid" type="text" placeholder="z. B. 123456789" className={inputCls} value={tgChatIds} disabled={tgBusy} onChange={(e) => setTgChatIds(e.target.value)} />
                </Field>
              </div>
              <CheckRow
                id="setting-telegram-silent"
                checked={tgSilent}
                onChange={setTgSilent}
                label={t("settings.comm.silent_label", "Stille Benachrichtigungen")}
                hint={t("settings.comm.silent_hint", "Telegram-Nachrichten ohne Ton zustellen.")}
                disabled={tgBusy}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {t("settings.comm.telegram_profile_hint", "Verbindung über Hermes Profil 'telegram_bot'.")}
                </span>
                <Button size="sm" variant="primary" onClick={() => void saveTelegram()} disabled={tgBusy}>
                  <Busy pending={tgBusy}>{t("settings.comm.telegram_save", "Telegram speichern")}</Busy>
                </Button>
              </div>
            </div>
          </Panel>

          <div className="border-t border-[var(--border)] pt-4">
            <h4 className="mb-1 text-sm font-bold text-[var(--text-primary)]">
              {t("settings.comm.n8n_title", "n8n Workflow Automation Mesh")}
            </h4>
            <p className="text-[11px] leading-snug text-[var(--text-muted)]">
              {t("settings.comm.n8n_desc", "Autonome Workflows, Webhook-Trigger und Daten-Pipelines. Ermöglicht Agenten das Ausführen komplexer Multi-Step-Automationen ohne eigene API-Keys.")}
            </p>
          </div>
          <Panel
            title={t("settings.comm.n8n_gateway", "n8n Gateway")}
            actions={
              <a
                href="http://localhost:5678"
                target="_blank"
                rel="noreferrer"
                className="rounded bg-[var(--secondary)] px-2.5 py-1 font-mono text-[11px] transition hover:bg-[var(--secondary)]/80"
              >
                {t("settings.comm.n8n_open", "n8n Canvas öffnen")}
              </a>
            }
          >
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label={t("settings.comm.webhook_url_label", "Webhook Base URL")} htmlFor="setting-n8n-url">
                  <input id="setting-n8n-url" type="text" className={inputCls} value={n8nUrl} disabled={n8nPingBusy} onChange={(e) => setN8nUrl(e.target.value)} />
                </Field>
                <Field label={t("settings.comm.webhook_key_label", "MCP Webhook API-Key")} hint={t("settings.comm.n8n_key_hint", "Wird nur für diese Sitzung gehalten, nicht gespeichert (Anbindung über Umgebung/MCP).")} htmlFor="setting-n8n-key">
                  <input id="setting-n8n-key" type="password" autoComplete="new-password" placeholder="••••••••••••••••" className={inputCls} value={n8nKey} disabled={n8nPingBusy} onChange={(e) => setN8nKey(e.target.value)} />
                </Field>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  {n8nPingResult ?? "MCP Tool: 'mcp__n8n__trigger_workflow'"}
                </span>
                <Button size="sm" variant="primary" onClick={() => void pingN8n()} disabled={n8nPingBusy}>
                  <Busy pending={n8nPingBusy}>{t("settings.comm.ping", "Ping senden")}</Busy>
                </Button>
              </div>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {t("settings.comm.n8n_hint", "Hinweis: URL/Key werden nicht persistiert — die n8n-Anbindung läuft über die Server-Umgebung und das MCP-Mesh.")}
              </p>
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}

export default SettingsCommTab;
