/* Lebenszeichen (Dead-Man-Switch) und Alertmanager.
 *
 * Vertrag: GET|POST /api/v1/settings/monitoring, POST .../test-heartbeat,
 * POST .../test-alert (archon/routers/monitoring_settings.py). Die Adresse
 * kommt nur als Host zurück, weil sie ein Token enthalten kann.
 */

import { useEffect, useState } from "react";
import { Button, Input } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Busy, CheckRow, ErrorBanner, Field, LoadingBlock, Panel, ResultBanner } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

const API = "/api/v1/settings/monitoring";

type HeartbeatState = "off" | "missing_url" | "waiting" | "ok" | "failing";

interface Monitoring {
  heartbeat: { enabled: boolean; url_hint: string; state: HeartbeatState };
  alertmanager: { reachable: boolean; telegram_configured: boolean };
}

interface TestResult {
  ok: boolean;
  detail: string;
}

const STATE_TEXT: Record<HeartbeatState, string> = {
  off: "Ausgeschaltet",
  missing_url: "Eingeschaltet, aber es fehlt die Adresse",
  waiting: "Eingeschaltet, das erste Lebenszeichen folgt in höchstens zwei Minuten",
  ok: "Läuft, der Empfänger bestätigt die Lebenszeichen",
  failing: "Der Empfänger antwortet nicht",
};

export function MonitoringPanel() {
  const { t } = useI18n();
  const [data, setData] = useState<Monitoring | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"" | "save" | "heartbeat" | "alert">("");
  const [error, setError] = useState<SettingsError | null>(null);
  const [result, setResult] = useState<TestResult | null>(null);

  const apply = (next: Monitoring) => {
    setData(next);
    setEnabled(next.heartbeat.enabled);
    setUrl("");
  };

  const run = async (kind: "save" | "heartbeat" | "alert", action: () => Promise<TestResult>) => {
    setBusy(kind);
    setError(null);
    setResult(null);
    try {
      setResult(await action());
    } catch (err) {
      setError(toSettingsError(err, t("settings.monitoring.failed", "Das hat nicht geklappt.")));
    } finally {
      setBusy("");
    }
  };

  useEffect(() => {
    let alive = true;
    apiFetch<Monitoring>(API)
      .then((next) => alive && apply(next))
      .catch(
        (err) =>
          alive && setError(toSettingsError(err, t("settings.monitoring.load_failed", "Die Überwachung konnte nicht geladen werden."))),
      );
    return () => {
      alive = false;
    };
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () =>
    run("save", async () => {
      apply(await apiFetch<Monitoring>(API, { method: "POST", body: { enabled, url: url.trim() || null } }));
      return { ok: true, detail: t("settings.monitoring.saved", "Gespeichert. Die Einstellung gilt sofort.") };
    });

  const test = (kind: "heartbeat" | "alert") =>
    run(kind, async () => {
      const outcome = await apiFetch<TestResult>(`${API}/test-${kind}`, { method: "POST", body: {} });
      apply(await apiFetch<Monitoring>(API));
      return outcome;
    });

  if (!data && !error) return <LoadingBlock t={t} />;
  const am = data?.alertmanager;
  const unsaved = Boolean(data) && (enabled !== data?.heartbeat.enabled || url.trim() !== "");

  return (
    <div id="settings-monitoring" className="space-y-3">
      <ErrorBanner error={error} t={t} onDismiss={() => setError(null)} />
      {result && <ResultBanner tone={result.ok ? "success" : "warning"} message={result.detail} onDismiss={() => setResult(null)} />}
      {data && am && (
        <>
          <Panel
            title={t("settings.monitoring.heartbeat_title", "Lebenszeichen an einen Empfänger außerhalb")}
            description={t(
              "settings.monitoring.heartbeat_desc",
              "Archon meldet sich alle zwei Minuten bei einem Dienst auf einem anderen Rechner. Bleibt die Meldung aus, schlägt dieser Dienst Alarm. Sinnvoll auf einem Server, der durchgehend läuft. Auf einem Laptop kann es aus bleiben.",
            )}
          >
            <CheckRow
              id="settings-heartbeat-enabled"
              checked={enabled}
              onChange={setEnabled}
              disabled={busy !== ""}
              label={t("settings.monitoring.heartbeat_enable", "Lebenszeichen senden")}
              hint={t(`settings.monitoring.state_${data.heartbeat.state}`, STATE_TEXT[data.heartbeat.state])}
            />
            <Field
              label={t("settings.monitoring.heartbeat_url", "Adresse des Empfängers")}
              htmlFor="settings-heartbeat-url"
              hint={
                data.heartbeat.url_hint
                  ? t("settings.monitoring.url_keep", "Gespeichert: {host} Leer lassen, um sie zu behalten.", { host: data.heartbeat.url_hint })
                  : t("settings.monitoring.url_hint", "Zum Beispiel die Ping-Adresse von Healthchecks.io oder die Push-Adresse von Uptime Kuma.")
              }
            >
              <Input
                id="settings-heartbeat-url"
                className="font-mono font-sans!"
                autoComplete="off"
                value={url}
                disabled={busy !== ""}
                placeholder="https://hc-ping.com/…"
                onChange={(e) => setUrl(e.target.value)}
              />
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={() => void save()} disabled={busy !== "" || !unsaved}>
                <Busy pending={busy === "save"}>{t("settings.monitoring.save", "Speichern")}</Busy>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void test("heartbeat")} disabled={busy !== "" || unsaved || !data.heartbeat.url_hint}>
                <Busy pending={busy === "heartbeat"}>{t("settings.monitoring.test_heartbeat", "Lebenszeichen testen")}</Busy>
              </Button>
            </div>
          </Panel>
          <Panel
            title={t("settings.monitoring.alertmanager_title", "Alertmanager")}
            description={t(
              "settings.monitoring.alertmanager_desc",
              "Meldet Störungen, die Archon auf demselben Rechner bemerkt, per Telegram. Er läuft in einem eigenen Container.",
            )}
          >
            <ul className="space-y-1 text-xs text-[var(--ds-text-primary)]">
              <li>
                {am.reachable
                  ? t("settings.monitoring.am_running", "Container: läuft")
                  : t("settings.monitoring.am_stopped", "Container: läuft nicht")}
              </li>
              <li>
                {am.telegram_configured
                  ? t("settings.monitoring.tg_ready", "Telegram: eingerichtet")
                  : t("settings.monitoring.tg_missing", "Telegram: Bot-Token oder Chat-ID fehlt in der .env")}
              </li>
            </ul>
            {!am.reachable && (
              <p className="text-xs leading-snug text-[var(--ds-text-muted)]">
                {t("settings.monitoring.am_start", "So startest du ihn im Projektordner:")}{" "}
                <code className="font-mono font-sans! select-all">docker compose --profile monitoring up -d prometheus alertmanager</code>
              </p>
            )}
            <Button size="sm" variant="secondary" onClick={() => void test("alert")} disabled={busy !== "" || !am.reachable || !am.telegram_configured}>
              <Busy pending={busy === "alert"}>{t("settings.monitoring.test_alert", "Testalarm senden")}</Busy>
            </Button>
          </Panel>
        </>
      )}
    </div>
  );
}
