/* Tab 4 — LLM-Provider.
 *
 *   1. `LlmProviderListPanel` — provider choice, model, OmniRoute scope, masked keys
 *   2. Connection test         — `POST /api/llm-providers/test-connection`
 *
 * `test-connection` answers **200 `{status:"ok", result}`** even when the probe
 * fails: the outcome lives in `result.available` / `result.error_code`
 * (`SSRF_BLOCKED`, `LOCAL_MODEL_UNVERIFIED`), so the banner reads `result`, not
 * the HTTP envelope.
 */

import { useState } from "react";
import { PlugZap } from "lucide-react";
import { Badge, Button, Input } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { Busy, ErrorBanner, Field, Panel, ResultBanner } from "./SettingsKit";
import { LlmProviderListPanel } from "./LlmProviderListPanel";
import { useLlmProviders } from "./useLlmProviders";
import { DEFAULT_LOCAL_LLM_URL } from "./s2-contracts";

function ConnectionTestPanel({
  state,
  t,
}: {
  state: ReturnType<typeof useLlmProviders>;
  t: ReturnType<typeof useI18n>["t"];
}) {
  const [url, setUrl] = useState(DEFAULT_LOCAL_LLM_URL);
  const [provider, setProvider] = useState("local");
  const result = state.testResult;

  const tone = !result ? "info" : result.available ? "success" : "danger";
  const message = !result
    ? t(
        "view.settings.llm_test_idle",
        "Noch kein Test ausgeführt. Lokale Probe nur für Loopback-Hosts und freigegebene Ports (11434, 1234, 8000, 8080, 5000).",
      )
    : result.available
      ? t("view.settings.llm_test_ok", "Erreichbar in {ms} ms", { ms: result.latency_ms })
      : `${result.error_code ? `[${result.error_code}] ` : ""}${result.error ?? ""}`;

  return (
    <Panel
      title={t("view.settings.llm_test_title", "Verbindungstest")}
      description={t(
        "view.settings.llm_test_desc",
        "Prüft die Live-Erreichbarkeit eines Endpunkts. Lokale Ziele laufen über die SSRF-geschützte Allowlist des Servers.",
      )}
      actions={
        <Button
          size="xs"
          variant="secondary"
          onClick={() => void state.testConnection(provider, url)}
          disabled={state.isTesting}
        >
          <Busy pending={state.isTesting}>
            <PlugZap className="w-3 h-3" />
            <span>{t("view.settings.llm_test_btn", "Verbindung testen")}</span>
          </Busy>
        </Button>
      }
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("view.settings.llm_test_provider", "Provider")} htmlFor="llm-test-provider">
          <Input
            id="llm-test-provider"
            value={provider}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setProvider(e.target.value)}
          />
        </Field>
        <Field label={t("view.settings.llm_base_url", "Base-URL")} htmlFor="llm-test-url">
          <Input
            id="llm-test-url"
            value={url}
            autoComplete="off"
            spellCheck={false}
            className="font-mono font-sans!"
            onChange={(e) => setUrl(e.target.value)}
          />
        </Field>
      </div>

      <ResultBanner tone={tone} message={message} />

      {result && result.models.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-xs font-mono font-sans! font-bold uppercase tracking-wider text-[var(--text-muted)]">
            {t("view.settings.llm_test_models", "Gemeldete Modelle")}
          </span>
          {result.models.slice(0, 8).map((model) => (
            <Badge key={model} tone="neutral">
              {model}
            </Badge>
          ))}
        </div>
      )}
    </Panel>
  );
}

export function LlmProvidersTab() {
  const { t } = useI18n();
  const state = useLlmProviders();

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {state.error && <ErrorBanner error={state.error} t={t} onDismiss={state.dismissError} />}
      {state.notice && (
        <ResultBanner tone="success" message={state.notice} onDismiss={state.dismissNotice} />
      )}

      <LlmProviderListPanel state={state} t={t} />
      <ConnectionTestPanel state={state} t={t} />

      <p className="px-1 text-xs leading-snug text-[var(--text-muted)]">
        {t(
          "view.settings.llm_footer",
          "Hinweis: Preise und Modelllisten können als „degraded“ (HTTP 502 mit Nutzlast) zurückkommen — dann stammen die Daten aus dem statischen Fallback, nicht aus einer Live-Abfrage.",
        )}
      </p>
    </div>
  );
}
