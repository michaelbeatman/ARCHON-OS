/* Modell-Routing pro Aufgabe — native Portierung aus
 * `static/js/system_settings.js` (loadModelRoutingSettings-Familie, Z.3317ff).
 *
 * Vertrag (`archon/routers/core_settings.py` + Classic):
 *   GET  /api/settings/model-routing → {config:{enabled, routes, autonomy, support_profile_id}}
 *   POST /api/settings/model-routing ← {enabled, routes, autonomy, support_profile_id}
 *   GET  /api/hermes/profiles        → {profiles:[{id,name,model}]} (Support-Profil-Select)
 * Gespeichert werden nur Zeilen mit task UND model; label faellt auf task zurueck.
 */

import { useCallback, useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { Busy, ErrorBanner, Field, Panel } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

const MR_PROVIDERS = ["openrouter", "omniroute", "google", "openai", "groq", "mistral", "nvidia"] as const;

interface RouteRow {
  task: string;
  label: string;
  provider: string;
  model: string;
}

interface MrConfig {
  enabled: boolean;
  routes: RouteRow[];
  autonomy: { operations: string; orchestrator: string };
  support_profile_id?: string;
}

interface ProfileOption {
  id: string;
  label: string;
}

const EMPTY_CONFIG: MrConfig = {
  enabled: false,
  routes: [],
  autonomy: { operations: "approval", orchestrator: "approval" },
  support_profile_id: "default",
};

const inputCls =
  "rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs font-mono font-sans! text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";
const selectCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1.5 text-xs font-mono font-sans! text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-[var(--ds-accent)]";

export function ModelRoutingPanel() {
  const { t } = useI18n();
  const [config, setConfig] = useState<MrConfig>(EMPTY_CONFIG);
  const [profiles, setProfiles] = useState<ProfileOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<SettingsError | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const applyConfig = useCallback((cfg: MrConfig | undefined) => {
    if (!cfg) return;
    setConfig({
      enabled: Boolean(cfg.enabled),
      routes: Array.isArray(cfg.routes) ? cfg.routes : [],
      autonomy: {
        operations: cfg.autonomy?.operations || "approval",
        orchestrator: cfg.autonomy?.orchestrator || "approval",
      },
      support_profile_id: cfg.support_profile_id || "default",
    });
  }, []);

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [data, profData] = await Promise.all([
        apiFetch<{ config?: MrConfig }>("/api/settings/model-routing"),
        apiFetch<{ profiles?: Array<{ id?: string; name?: string; model?: string }> }>("/api/hermes/profiles").catch(() => null),
      ]);
      if (profData && Array.isArray(profData.profiles) && profData.profiles.length) {
        setProfiles(
          profData.profiles.map((p) => ({
            id: String(p.id || ""),
            label: `${p.name || p.id || ""}${p.model ? ` (${p.model})` : ""}`,
          })),
        );
      }
      applyConfig(data?.config);
    } catch (err) {
      setError(toSettingsError(err, t("settings.routing.load_failed", "Modell-Routing konnte nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  }, [applyConfig, t]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const patchRow = (idx: number, field: keyof RouteRow, value: string) =>
    setConfig((prev) => ({
      ...prev,
      routes: prev.routes.map((r, i) => (i === idx ? { ...r, [field]: value } : r)),
    }));

  const addRow = () =>
    setConfig((prev) => ({
      ...prev,
      routes: [...(prev.routes || []), { task: "", label: "", provider: "openrouter", model: "" }],
    }));

  const removeRow = (idx: number) =>
    setConfig((prev) => ({ ...prev, routes: prev.routes.filter((_, i) => i !== idx) }));

  const save = async () => {
    setIsSaving(true);
    setError(null);
    setStatus(null);
    const payload = {
      enabled: config.enabled,
      routes: config.routes
        .map((r) => ({
          task: r.task.trim(),
          label: r.label.trim() || r.task.trim(),
          provider: r.provider,
          model: r.model.trim(),
        }))
        .filter((r) => r.task && r.model),
      autonomy: {
        operations: config.autonomy.operations || "approval",
        orchestrator: config.autonomy.orchestrator || "approval",
      },
      support_profile_id: config.support_profile_id || "default",
    };
    try {
      const data = await apiFetch<{ config?: MrConfig }>("/api/settings/model-routing", {
        method: "POST",
        body: payload,
      });
      applyConfig(data?.config);
      setStatus(`${t("settings.routing.saved", "Gespeichert")} ${new Date().toLocaleTimeString()}`);
    } catch (err) {
      const se = toSettingsError(err, t("settings.routing.save_failed", "Modell-Routing konnte nicht gespeichert werden."));
      setStatus(`${t("settings.routing.error_prefix", "Fehler: ")}${se.message || se.status}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Panel
      title={t("settings.routing.model_routing_title", "Modell-Routing pro Aufgabe")}
      description={t(
        "settings.routing.model_routing_desc",
        "Du entscheidest, welches Modell eine Aufgabe bekommt — nicht der Orchestrator. Gilt für Operations und Orchestrator, sobald aktiv.",
      )}
      actions={
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            className="accent-sky-600"
            checked={config.enabled}
            disabled={isLoading || isSaving}
            onChange={(e) => setConfig((prev) => ({ ...prev, enabled: e.target.checked }))}
          />
          <span>{t("settings.routing.active_label", "aktiv")}</span>
        </label>
      }
    >
      {error && <ErrorBanner error={error} t={t} />}
      {isLoading ? (
        <p className="py-4 text-center font-mono font-sans! text-xs text-[var(--text-muted)]">
          {t("settings.routing.loading", "Lade Modell-Routing…")}
        </p>
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-12 gap-2 px-1 font-mono font-sans! text-xs uppercase text-[var(--text-muted)]">
            <span className="col-span-3">{t("settings.routing.col_task", "Aufgabe")}</span>
            <span className="col-span-2">{t("settings.routing.col_key", "Key")}</span>
            <span className="col-span-2">{t("settings.routing.col_provider", "Anbieter")}</span>
            <span className="col-span-4">{t("settings.routing.col_model", "Modell")}</span>
            <span className="col-span-1" />
          </div>
          <div className="space-y-2">
            {config.routes.map((r, i) => (
              <div key={i} className="grid grid-cols-12 items-center gap-2">
                <input
                  className={`col-span-3 ${inputCls}`}
                  value={r.label}
                  placeholder={t("settings.routing.col_task", "Aufgabe")}
                  onChange={(e) => patchRow(i, "label", e.target.value)}
                />
                <input
                  className={`col-span-2 ${inputCls}`}
                  value={r.task}
                  placeholder="key"
                  onChange={(e) => patchRow(i, "task", e.target.value)}
                />
                <select
                  className={`col-span-2 ${selectCls}`}
                  value={r.provider}
                  onChange={(e) => patchRow(i, "provider", e.target.value)}
                >
                  {MR_PROVIDERS.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
                <input
                  className={`col-span-4 ${inputCls}`}
                  value={r.model}
                  placeholder="provider/model"
                  onChange={(e) => patchRow(i, "model", e.target.value)}
                />
                <button
                  type="button"
                  className="col-span-1 cursor-pointer text-[var(--text-muted)] hover:text-[var(--ds-danger)]"
                  title={t("settings.routing.remove", "Entfernen")}
                  onClick={() => removeRow(i)}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="secondary" onClick={addRow} disabled={isSaving}>
              <Plus className="h-3.5 w-3.5" />
              <span>{t("settings.routing.add_task_btn", "+ Aufgabe")}</span>
            </Button>
            <Button size="sm" variant="primary" onClick={() => void save()} disabled={isSaving}>
              <Busy pending={isSaving}>{t("common.save", "Speichern")}</Busy>
            </Button>
            {status && <span className="text-xs text-[var(--text-muted)]">{status}</span>}
          </div>
          <div className="grid grid-cols-1 gap-3 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-3">
            <Field label={t("settings.routing.ops_autonomy", "Operations-Autonomie")} htmlFor="mr-autonomy-operations">
              <select
                id="mr-autonomy-operations"
                className={selectCls}
                value={config.autonomy.operations}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, autonomy: { ...prev.autonomy, operations: e.target.value } }))
                }
              >
                <option value="manual">{t("settings.routing.opt_manual", "manual — nur Vorschläge")}</option>
                <option value="approval">{t("settings.routing.opt_approval", "approval — Freigabe nötig")}</option>
                <option value="autonomous">{t("settings.routing.opt_autonomous", "autonomous — handelt selbst")}</option>
              </select>
            </Field>
            <Field label={t("settings.routing.orch_autonomy", "Orchestrator-Autonomie")} htmlFor="mr-autonomy-orchestrator">
              <select
                id="mr-autonomy-orchestrator"
                className={selectCls}
                value={config.autonomy.orchestrator}
                onChange={(e) =>
                  setConfig((prev) => ({ ...prev, autonomy: { ...prev.autonomy, orchestrator: e.target.value } }))
                }
              >
                <option value="manual">{t("settings.routing.opt_manual", "manual — nur Vorschläge")}</option>
                <option value="approval">{t("settings.routing.opt_approval", "approval — Freigabe nötig")}</option>
                <option value="autonomous">{t("settings.routing.opt_autonomous", "autonomous — handelt selbst")}</option>
              </select>
            </Field>
            <Field label={t("settings.routing.support_profile", "Hilfe-/Support-Agent (Profil)")} htmlFor="mr-support-profile">
              <select
                id="mr-support-profile"
                className={selectCls}
                value={config.support_profile_id || "default"}
                onChange={(e) => setConfig((prev) => ({ ...prev, support_profile_id: e.target.value }))}
              >
                {profiles.length === 0 && <option value={config.support_profile_id || "default"}>{config.support_profile_id || "default"}</option>}
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      )}
    </Panel>
  );
}

export default ModelRoutingPanel;
