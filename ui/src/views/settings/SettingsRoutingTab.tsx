/* Routing-Tab (P1b, 12.12.2026) — native Zusammensetzung statt der
 * generierten Capture-Tab:
 *   1. `ModelRoutingPanel`  — Modell-Routing-Editor (Port aus system_settings.js)
 *   2. Zero-Egress-Karte    — Posture-Prüfung (nativer Fetch, Paket 6b) +
 *                             Privacy-Modal-Öffner (Event-Dispatch)
 *   3. `LlmProvidersTab`    — Provider/Katalog/Keys/Test (konsolidiert die
 *                             generierte Provider-Sektion + den OmniRoute-Block)
 * Die generierten Kosten-Caps-Felder (`setting-routing-cap-*`) wurden
 * weggelassen: kein Saver (Classic wie Bus) liest sie — tote Felder.
 */

import { useState } from "react";
import { ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/cn";
import { useI18n } from "@/lib/i18n";
import { ModelRoutingPanel } from "./ModelRoutingPanel";
import { LlmProvidersTab } from "./LlmProvidersTab";
import { Panel } from "./SettingsKit";

interface PostureState {
  tone: "ok" | "warn" | "error" | "loading";
  text: string;
}

export function SettingsRoutingTab() {
  const { t } = useI18n();
  const [posture, setPosture] = useState<PostureState | null>(null);

  const verifyPosture = async () => {
    setPosture({ tone: "loading", text: "Prüfe Zero-Egress-Konfiguration, Docker-Worker-Netzwerk (Internal=true) & SHA-256-Hashkette…" });
    try {
      const res = await fetch("/api/operations/governance/zero-egress-audit");
      const data = (await res.json().catch(() => ({}))) as {
        posture?: {
          fail_closed_verified?: boolean;
          hard_block_on_local_offline?: boolean;
          zero_egress_strict?: boolean;
          docker_worker_network?: { network_name?: string; internal_no_internet_route?: boolean };
          audit_chain?: { valid?: boolean; total_records?: number; llm_dispatch_records?: number };
        };
      };
      const p = data.posture || {};
      const net = p.docker_worker_network || {};
      const chain = p.audit_chain || {};
      const ok = Boolean(p.fail_closed_verified && net.internal_no_internet_route && chain.valid);
      setPosture({
        tone: ok ? "ok" : "warn",
        text:
          `${ok ? "✓ VERIFIZIERT" : "⚠ HINWEIS"} | ` +
          `Hard-Block: ${p.hard_block_on_local_offline ? "EIN" : "AUS"} | ` +
          `Strict: ${p.zero_egress_strict ? "EIN" : "AUS"} | ` +
          `Worker-Netz (${net.network_name || "archon-worker-zero-egress_net"}): Internal=${Boolean(net.internal_no_internet_route)} | ` +
          `SHA-256 Kette: ${chain.valid ? "INTAKT" : "FEHLER"} (${chain.total_records || 0} Blöcke, ${chain.llm_dispatch_records || 0} LLM-Dispatches)`,
      });
    } catch (e) {
      setPosture({ tone: "error", text: `Prüffehler: ${e instanceof Error ? e.message : "?"}` });
    }
  };

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      <div>
        <h4 className="mb-1 flex items-center gap-2 text-sm font-bold text-[var(--text-primary)]">
          <span data-i18n="settings.routing.title">{t("settings.routing.title", "Multi-Provider & Gateway Management")}</span>
        </h4>
        <p className="text-xs leading-snug text-[var(--text-muted)]">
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
              onClick={() => void verifyPosture()}
              disabled={posture?.tone === "loading"}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>{t("settings.routing.check_posture", "Posture prüfen")}</span>
            </Button>
            <Button
              size="sm"
              variant="secondary"
              onClick={() =>
                window.dispatchEvent(new CustomEvent("archon:open-dialog", { detail: { name: "openPrivacySettingsModal" } }))
              }
            >
              {t("settings.routing.configure_btn", "Konfigurieren")}
            </Button>
          </div>
        }
      >
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded bg-[var(--ds-bg-subtle)] px-1.5 py-0.2 text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]">
            {t("settings.routing.zero_egress", "Zero Egress")}
          </span>
          <span
            className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-1.5 py-0.2 font-mono font-sans! text-xs font-bold text-[var(--ds-success)] dark:text-[var(--ds-success)]"
            title={t("settings.routing.sha256_mandatory_title", "GoBD-Revisionspflicht: Nicht abschaltbar")}
          >
            {t("settings.routing.sha256_mandatory", "SHA-256 Hashkette: PFLICHT-AKTIV")}
          </span>
        </div>
        {posture && (
          <div
            role="status"
            className={cn(
              "mt-2 rounded-lg border p-2.5 font-mono font-sans! text-xs",
              posture.tone === "ok" && "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]",
              posture.tone === "warn" && "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] dark:text-[var(--ds-warning)]",
              posture.tone === "error" && "border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)]",
              posture.tone === "loading" && "border-[var(--border)] bg-[var(--surface-canvas)] text-[var(--text-muted)]",
            )}
          >
            {posture.text}
          </div>
        )}
      </Panel>

      <LlmProvidersTab />
    </div>
  );
}

export default SettingsRoutingTab;
