/* Tab 1 — Allgemein: gateway URL, system base info, UI language, ticker.
 *
 * Read-only overview of the fields `GET /api/settings` actually returns, plus
 * the one editable key (`gateway_url`) and the shared shell-ticker.
 */

import { useMemo } from "react";
import { Globe, RefreshCw, Save, Trash2 } from "lucide-react";
import { Badge, Button, Input, Select } from "@/components/ui";
import { SUPPORTED_LOCALES, useI18n, type LocaleCode } from "@/lib/i18n";
import { Banner, Busy, ErrorBanner, Field, InfoRow, LoadingBlock, Panel } from "./SettingsKit";
import { useGeneralSettings } from "./useGeneralSettings";

/** Nested blocks that belong to other tabs — shown as counts, never edited here. */
const READ_ONLY_BLOCKS = ["jev", "memory", "email_guard", "validate"] as const;

export function GeneralSettingsTab() {
  const { t, lang, setLang } = useI18n();
  const state = useGeneralSettings();
  const { settings, isLoading, isSaving, error, notice } = state;

  const blockSummary = useMemo(() => {
    if (!settings) return [] as Array<{ key: string; keys: number }>;
    return READ_ONLY_BLOCKS.map((key) => {
      const block = settings[key];
      const keys = block && typeof block === "object" ? Object.keys(block).length : 0;
      return { key, keys };
    });
  }, [settings]);

  if (isLoading && !settings) {
    return <LoadingBlock t={t} label={t("settings.users.loading", "Lädt Einstellungen…")} />;
  }

  return (
    <div className="space-y-3">
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={state.dismissNotice} />}

      <Panel
        title={t("view.settings.general_gateway_title", "Gateway & Systembasis")}
        description={t(
          "view.settings.general_gateway_desc",
          "Zentrale Verbindungs- und Pfadangaben. Nur der Gateway-URL ist hier editierbar — die verschachtelten Blöcke (JEV, Memory, Injection Guard, Quality Gate) verwaltet das klassische UI, weil das Backend sie beim Speichern komplett ersetzt.",
        )}
        actions={
          <Button
            size="xs"
            variant="ghost"
            onClick={() => void state.reload()}
            disabled={state.isLoading}
            title={t("view.settings.reload", "Neu laden")}
          >
            <RefreshCw className="w-3 h-3" />
            <span>{t("view.settings.reload", "Neu laden")}</span>
          </Button>
        }
      >
        <Field
          label={t("view.settings.gateway_url", "LLM-Gateway URL")}
          htmlFor="settings-gateway-url"
          hint={t(
            "view.settings.gateway_url_hint",
            "Wird von Agents und Providern als Basis-Endpunkt genutzt, wenn kein Provider eigenes Routing hat.",
          )}
        >
          <Input
            id="settings-gateway-url"
            value={state.gatewayUrl}
            onChange={(e) => state.setGatewayUrl(e.target.value)}
            placeholder="http://localhost:20128/v1"
            spellCheck={false}
            autoComplete="off"
            className="font-mono font-sans!"
          />
        </Field>

        <div className="space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-3 py-2.5">
          <InfoRow
            label={t("view.settings.workspace_dir", "Workspace")}
            value={settings?.workspace_dir || "—"}
            mono
          />
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
              {t("view.settings.readonly_blocks", "Weitere Blöcke (nur lesbar)")}
            </span>
            {blockSummary.map((block) => (
              <Badge key={block.key} tone="neutral">
                {block.key} · {block.keys}
              </Badge>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="primary"
            onClick={() => void state.save()}
            disabled={!state.isDirty || isSaving}
          >
            <Busy pending={isSaving}>{t("settings.save_btn", "Einstellungen speichern")}</Busy>
          </Button>
          {state.isDirty && (
            <Button size="sm" variant="ghost" onClick={() => state.setGatewayUrl(settings?.gateway_url ?? "")}>
              <Save className="w-3 h-3" />
              <span>{t("view.settings.reset_draft", "Änderungen verwerfen")}</span>
            </Button>
          )}
        </div>
      </Panel>

      <Panel
        title={t("settings.language", "Systemsprache")}
        description={t(
          "settings.language_desc",
          "Wähle die primäre Sprache für UI und Agenten-Kommunikation.",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <Select
            id="settings-language"
            aria-label={t("settings.language", "Systemsprache")}
            value={lang}
            onChange={(e) => setLang(e.target.value as LocaleCode)}
            className="min-w-48 font-mono font-sans!"
          >
            {SUPPORTED_LOCALES.map((locale) => (
              <option key={locale.code} value={locale.code}>
                {locale.code.toUpperCase()} — {locale.label}
              </option>
            ))}
          </Select>
        </div>
      </Panel>

      <Panel
        title={t("view.settings.ticker_title", "Live-Ticker")}
        description={t(
          "view.settings.ticker_desc",
          "Kurzfristige Statusmeldungen des Systems. Die Liste wird mit der Laufzeit geteilt und nur im Speicher gehalten.",
        )}
        actions={
          <>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => void state.reloadTicker()}
              disabled={state.isTickerLoading}
            >
              <RefreshCw className="w-3 h-3" />
              <span>{t("view.settings.reload", "Neu laden")}</span>
            </Button>
            <Button
              size="xs"
              variant="danger"
              onClick={() => void state.clearTicker()}
              disabled={state.isTickerClearing || state.ticker.length === 0}
            >
              <Busy pending={state.isTickerClearing}>
                <Trash2 className="w-3 h-3" />
                {t("view.settings.ticker_clear", "Leeren")}
              </Busy>
            </Button>
          </>
        }
      >
        {state.tickerError && <ErrorBanner error={state.tickerError} t={t} />}
        {state.isTickerLoading && state.ticker.length === 0 ? (
          <LoadingBlock t={t} label={t("view.settings.ticker_loading", "Lädt Ticker…")} />
        ) : state.ticker.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">
            {t("view.settings.ticker_empty", "Keine Meldungen im Ticker.")}
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto pr-1">
            {state.ticker.map((entry, index) => (
              <li
                key={`${index}-${entry.slice(0, 16)}`}
                className="select-text break-words rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--surface-canvas)] px-2 py-1 font-mono font-sans! text-xs leading-snug text-[var(--text-secondary)]"
              >
                {entry}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
