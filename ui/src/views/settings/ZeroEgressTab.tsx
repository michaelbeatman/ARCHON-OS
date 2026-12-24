/* Tab 5 — Zero-Egress & Privacy.
 *
 *   1. `EgressModeBanner`   — the loud mode indicator (strict / verified / hybrid / off)
 *   2. Routing form         — `POST /api/llm-providers/privacy-routing`
 *   3. `EgressAuditPanel`   — governance audit, probe, firewall log
 *
 * The routing form only ever sends explicit booleans. The server merge is
 * strengthening-only, so the hook re-reads the config after each save instead of
 * pretending the form is the source of truth.
 */

import { Undo2 } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { useI18n } from "@/lib/i18n";
import { Busy, CheckRow, ErrorBanner, Field, LoadingBlock, Panel, ResultBanner } from "./SettingsKit";
import { EgressAuditPanel } from "./EgressAuditPanel";
import { EgressModeBanner } from "./EgressModeBanner";
import { useZeroEgress } from "./useZeroEgress";

export function ZeroEgressTab() {
  const { t } = useI18n();
  const state = useZeroEgress();

  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      {state.error && <ErrorBanner error={state.error} t={t} onDismiss={state.dismissError} />}

      <EgressModeBanner
        tone={state.mode.tone}
        label={state.mode.label}
        status={state.status}
        audit={state.audit}
        t={t}
      />

      <Panel
        title={t("view.settings.routing_title", "Routing-Richtlinie")}
        description={t(
          "view.settings.routing_desc",
          "Steuert, ob sensible Kategorien (Finanzen, Verträge, CRM, HR) ausschließlich lokal verarbeitet werden und ob ein Cloud-Fallback erlaubt ist.",
        )}
      >
        {state.isLoading ? (
          <LoadingBlock t={t} label={t("view.settings.routing_loading", "Lädt Datenschutz-Konfiguration...")} />
        ) : (
          <div className="space-y-3">
            <div className="grid gap-1.5 sm:grid-cols-2">
              <CheckRow
                id="privacy-strict"
                checked={state.draft.zero_egress_strict}
                disabled={state.isSaving}
                onChange={(next) => state.patch({ zero_egress_strict: next })}
                label={t("view.settings.routing_strict", "Zero-Egress strikt")}
                hint={t(
                  "view.settings.routing_strict_hint",
                  "Alle Kategorien bleiben lokal; Cloud-Modelle werden umgeleitet oder hart blockiert.",
                )}
              />
              <CheckRow
                id="privacy-local-routing"
                checked={state.draft.sensitive_local_routing}
                disabled={state.isSaving}
                onChange={(next) => state.patch({ sensitive_local_routing: next })}
                label={t("view.settings.routing_sensitive", "Sensible Kategorien lokal")}
              />
              <CheckRow
                id="privacy-hard-block"
                checked={state.draft.hard_block_on_local_offline}
                disabled={state.isSaving}
                onChange={(next) => state.patch({ hard_block_on_local_offline: next })}
                label={t("view.settings.routing_hardblock", "Harter Fail-Closed-Block")}
                hint={t(
                  "view.settings.routing_hardblock_hint",
                  "Ist das lokale Modell offline, wird abgebrochen statt in die Cloud auszuweichen.",
                )}
              />
              <CheckRow
                id="privacy-eu-fallback"
                checked={state.draft.fallback_to_eu}
                disabled={state.isSaving}
                onChange={(next) => state.patch({ fallback_to_eu: next })}
                label={t("view.settings.routing_eu", "EU-Fallback (Mistral)")}
                hint={t(
                  "view.settings.routing_eu_hint",
                  "Kann Daten an einen EU-Cloud-Anbieter senden — nur ohne Hard-Block wirksam.",
                )}
              />
            </div>

            <Field
              label={t("view.settings.routing_local_url", "Lokaler LLM-Endpunkt")}
              htmlFor="privacy-local-url"
              hint={t(
                "view.settings.routing_local_url_hint",
                "Muss in der Zone LOCAL_ON_PREM liegen, sonst meldet der Audit einen kritischen Befund.",
              )}
            >
              <Input
                id="privacy-local-url"
                value={state.draft.local_llm_url}
                autoComplete="off"
                spellCheck={false}
                className="font-mono font-sans!"
                onChange={(e) => state.patch({ local_llm_url: e.target.value })}
              />
            </Field>

            {state.notice && (
              <ResultBanner tone="info" message={state.notice} onDismiss={state.dismissNotice} />
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => void state.save()}
                disabled={state.isSaving || !state.isDirty}
              >
                <Busy pending={state.isSaving}>{t("settings.save_btn", "Speichern")}</Busy>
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
              {state.draft.fallback_to_eu && state.draft.hard_block_on_local_offline && (
                <span className="text-xs leading-snug text-[var(--status-warning)]">
                  {t(
                    "view.settings.routing_eu_moot",
                    "EU-Fallback ist bei aktivem Hard-Block wirkungslos.",
                  )}
                </span>
              )}
            </div>

            {state.status?.dsgvo?.tooltip && (
              <p className="text-xs leading-snug text-[var(--text-muted)]">
                {state.status.dsgvo.tooltip}
              </p>
            )}
          </div>
        )}
      </Panel>

      <EgressAuditPanel state={state} t={t} />
    </div>
  );
}
