/* Routing-Tab (P1b, 12.12.2026) — native Zusammensetzung statt der
 * generierten Capture-Tab:
 *   1. `ModelRoutingPanel`  — Modell-Routing-Editor (Port aus system_settings.js)
 *   2. Zero-Egress-Karte    — Posture-Prüfung + Privacy-Modal-Öffner
 *                             (Bus-Handler, bis P7)
 *   3. `LlmProvidersTab`    — Provider/Katalog/Keys/Test (konsolidiert die
 *                             generierte Provider-Sektion + den OmniRoute-Block)
 * Die generierten Kosten-Caps-Felder (`setting-routing-cap-*`) wurden
 * weggelassen: kein Saver (Classic wie Bus) liest sie — tote Felder.
 */

import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { ModelRoutingPanel } from "./ModelRoutingPanel";
import { LlmProvidersTab } from "./LlmProvidersTab";
import { Panel } from "./SettingsKit";

export function SettingsRoutingTab() {
  const { t } = useI18n();

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      <div>
        <h4 className="mb-1 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <span data-i18n="settings.routing.title">{t("settings.routing.title", "Multi-Provider & Gateway Management")}</span>
        </h4>
        <p className="text-[11px] leading-snug text-[var(--text-muted)]">
          {t(
            "settings.routing.desc",
            "Wähle und verwalte die LLM-Provider aus dem Hermes-Katalog (OpenRouter, Google AI/Gemini, OmniRoute, Groq, OpenAI). Aktiviere den gewünschten Provider für den Livebetrieb deiner Agenten.",
          )}
        </p>
      </div>

      <ModelRoutingPanel />

      <Panel
        title={t("settings.routing.privacy_title", "Datenschutz-Routing für sensible Daten")}
        description={t(
          "settings.routing.privacy_desc",
          "Finanz-, Vertrags- und CRM-Daten verlassen das System nie unverschlüsselt (Delegation an Lokales LLM / Mistral AI).",
        )}
        actions={
          <div className="flex flex-col items-stretch gap-1.5 sm:flex-row">
            <Button
              size="sm"
              variant="secondary"
              data-legacy-click="verifyZeroEgressSettingsPosture('routing-ze-posture-box')"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t("settings.routing.check_posture", "Posture prüfen")}</span>
            </Button>
            <Button size="sm" variant="secondary" data-legacy-click="openPrivacySettingsModal()">
              {t("settings.routing.configure_btn", "Konfigurieren")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-emerald-500/10 px-1.5 py-0.2 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
            {t("settings.routing.zero_egress", "Zero Egress")}
          </span>
          <span
            className="rounded border border-teal-500/25 bg-teal-500/10 px-1.5 py-0.2 font-mono text-[10px] font-bold text-teal-700 dark:text-teal-300"
            title={t("settings.routing.sha256_mandatory_title", "GoBD-Revisionspflicht: Nicht abschaltbar")}
          >
            {t("settings.routing.sha256_mandatory", "SHA-256 Hashkette: PFLICHT-AKTIV")}
          </span>
        </div>
        <div id="routing-ze-posture-box" className="hidden rounded-lg border border-[var(--border)] bg-[var(--surface-canvas)] p-2.5 font-mono text-[11px]" />
      </Panel>

      <LlmProvidersTab />
    </div>
  );
}

export default SettingsRoutingTab;
