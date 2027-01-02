/* System-Tabs nativ (P1e, 13.12.2026) — ersetzt die generierten Tabs
 * services / frameworks / credentials.
 *
 * Verträge (Classic-Originale wissensbibliothek.js, guardian.js,
 * skill_markt.js, M98-Fragment static/views/api_credentials_view.html):
 * Services: GET|POST /api/v1/services (Array), GET /api/v1/models,
 * GET /api/roles, GET /api/settings (workspace_dir),
 * GET /api/hermes/settings (loaded_path)
 * Cache: POST /api/guardian/cache/clear, POST /api/ticker/clear,
 * POST /api/agents (rohes Array — Reset wie Classic)
 * Frameworks: GET|POST /api/boardroom/frameworks (kategorisiert),
 * POST /api/boardroom/frameworks/reset
 * Credentials: GET|POST /api/operations/keys (+/scopes, /{id}/rotate,
 * /{id}/revoke), GET|POST|DELETE /api/provider-keys,
 * POST /api/provider-keys/omniroute/scope
 *
 * Sicherheitsinvariante Credentials: Frische Tokens erscheinen nur in der
 * Einmal-Anzeige (React-State, nie persistiert/geloggt); Provider-Keys
 * werden nur als Server-Maske angezeigt, Eingaben nach dem Setzen geleert.
 */

import { useEffect, useMemo, useState } from "react";
import { RefreshCw, Trash2 } from "lucide-react";
import { Button, noPasswordManager } from "@/components/ui";
import { confirmAction } from "@/components/ui/confirm";
import { apiFetch } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  clearAllWorkspaceDrafts,
  isWorkspacePersistenceEnabled,
  setWorkspacePersistenceEnabled,
} from "@/lib/workspacePersistence";
import { MonitoringPanel } from "./MonitoringPanel";
import { Banner, Busy, ErrorBanner, Field, LoadingBlock, Panel } from "./SettingsKit";
import { toSettingsError, type SettingsError } from "./shared";

type Rec = Record<string, unknown>;

const asRec = (v: unknown): Rec => (v !== null && typeof v === "object" ? (v as Rec) : {});
const sStr = (r: Rec, k: string): string => (typeof r[k] === "string" ? (r[k] as string) : r[k] == null ? "" : String(r[k]));

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500";
const selectCls =
  "w-full cursor-pointer rounded-lg border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs text-[var(--foreground)] focus:outline-none focus:ring-1 focus:ring-sky-500";

function TabShell({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <div className="h-full space-y-3 overflow-y-auto pr-1">
      <div>
        <h4 className="mb-1 text-sm font-bold text-[var(--ds-text-primary)]">{title}</h4>
        <p className="text-xs leading-snug text-[var(--ds-text-muted)]">{description}</p>
      </div>
      {children}
    </div>
  );
}

async function postJsonOk(url: string, body: unknown): Promise<Rec> {
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
  const d = (await r.json().catch(() => ({}))) as Rec;
  if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : `HTTP ${r.status}`);
  return d;
}

/* ------------------------------------------------------------------ *
 * Services — Container-Runtime & Docker-Dienste
 * ------------------------------------------------------------------ */

const FALLBACK_MODELS = ["free-forever", "gpt-4o", "gpt-4o-mini", "claude-3-5-sonnet", "deepseek-r1", "hermes-3", "llama-3.3-70b"];
const OMNI_FALLBACK_SCOPES = ["free", "best_free", "best_reasoning", "best_coding", "best_fast"];

export function SettingsServicesTab() {
  const { t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [services, setServices] = useState<Rec[]>([]);
  const [models, setModels] = useState<string[]>(FALLBACK_MODELS);
  const [modelsStale, setModelsStale] = useState(false);
  const [roles, setRoles] = useState<Array<{ id: string; name: string }>>([]);
  const [workspaceDir, setWorkspaceDir] = useState("");
  const [hermesCfgPath, setHermesCfgPath] = useState("");
  const [saving, setSaving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [persistState, setPersistState] = useState<boolean>(() => isWorkspacePersistenceEnabled());

  const load = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [svc, mdl, rls, stg, herm] = await Promise.all([
        apiFetch<unknown>("/api/v1/services"),
        apiFetch<unknown>("/api/v1/models").catch(() => null),
        apiFetch<unknown>("/api/roles").catch(() => null),
        apiFetch<Rec>("/api/settings").catch(() => null),
        apiFetch<Rec>("/api/hermes/settings").catch(() => null),
      ]);
      setServices(Array.isArray(svc) ? (svc as Rec[]) : []);
      // Modelle: Array oder {models, source} (Classic loadModelsFromServer)
      let list: string[] = [];
      let source = "live";
      if (Array.isArray(mdl)) list = mdl.map(String);
      else if (mdl && typeof mdl === "object") {
        const m = mdl as Rec;
        if (Array.isArray(m.models)) list = (m.models as unknown[]).map(String);
        if (typeof m.source === "string") source = m.source;
      }
      if (!list.length) {
        list = FALLBACK_MODELS;
        source = "static_fallback";
      }
      setModels(list);
      setModelsStale(source === "static_fallback" || source === "http_error");
      if (Array.isArray(rls)) {
        setRoles(
          (rls as Rec[]).map((r) => ({ id: sStr(r, "id"), name: sStr(r, "name") || sStr(r, "id") })).filter((r) => r.id),
        );
      }
      setWorkspaceDir(stg ? sStr(stg, "workspace_dir") : "");
      setHermesCfgPath(herm ? sStr(herm, "loaded_path") || sStr(herm, "active_path") : "");
    } catch (err) {
      setError(toSettingsError(err, t("settings.services.load_failed", "Dienste konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchService = (id: string, patch: Rec) => {
    setServices((prev) => prev.map((s) => (sStr(s, "id") === id ? { ...s, ...patch } : s)));
  };

  const onRoleChange = (svc: Rec, roleId: string) => {
    const role = roles.find((r) => r.id === roleId);
    patchService(sStr(svc, "id"), { role: role ? role.name : roleId });
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/v1/services", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(services),
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setNotice(t("settings.services.saved", "Dienste gespeichert."));
      window.dispatchEvent(new CustomEvent("archon:services-changed"));
    } catch (err) {
      setError(toSettingsError(err, t("settings.services.save_failed", "Dienste konnten nicht gespeichert werden.")));
    } finally {
      setSaving(false);
    }
  };

  const clearGuardianCache = async () => {
    const ok = await confirmAction({
      title: t("settings.services.clear_cache_title", "Cache leeren?"),
      description: t("settings.services.clear_cache_confirm", "Möchtest du den Delegations- und Prompt-Cache wirklich leeren?"),
      confirmLabel: t("settings.services.clear_cache_action", "Cache leeren"),
    });
    if (!ok) return;
    setActionBusy(true);
    setNotice(null);
    try {
      const d = await postJsonOk("/api/guardian/cache/clear", {});
      setNotice(typeof d.message === "string" && d.message ? d.message : t("settings.services.cache_cleared", "Cache geleert"));
    } catch (err) {
      setError(toSettingsError(err, t("settings.services.cache_clear_failed", "Cache konnte nicht geleert werden.")));
    } finally {
      setActionBusy(false);
    }
  };

  const resetSystemData = async () => {
    const ok = await confirmAction({
      title: t("settings.services.reset_title", "System zurücksetzen?"),
      description: t(
        "settings.services.reset_confirm",
        "Möchtest du wirklich alle Caches und konfigurierten Agenten zurücksetzen? Dies setzt das System in den Werkszustand zurück.",
      ),
      confirmLabel: t("settings.services.reset_action", "Alles zurücksetzen"),
      tone: "danger",
    });
    if (!ok) return;
    setActionBusy(true);
    try {
      const t1 = await fetch("/api/ticker/clear", { method: "POST" });
      if (!t1.ok) throw new Error(`HTTP ${t1.status} beim Leeren des Tickers`);
      const t2 = await fetch("/api/agents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify([]),
      });
      if (!t2.ok) throw new Error(`HTTP ${t2.status} beim Zurücksetzen der Agenten`);
      window.location.reload();
    } catch (err) {
      setError(toSettingsError(err, t("settings.services.reset_failed", "Zurücksetzen fehlgeschlagen.")));
      setActionBusy(false);
    }
  };

  return (
    <TabShell
      title={t("settings.services.title", "Container-Runtime & Docker-Dienste")}
      description={t(
        "settings.services.desc",
        "Überwache und verwalte die Hintergrund-Container (Archon OS, Hermes Daemon, OmniRoute, n8n, Pocketbase).",
      )}
    >
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {isLoading ? (
        <LoadingBlock t={t} />
      ) : (
        <>
          <Panel
            title={t("settings.services.active_title", "Aktive System-Services & Port-Kopplungen")}
            actions={
              <div className="flex flex-wrap gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => void load()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t("settings.services.refresh", "Dienste aktualisieren")}</span>
                </Button>
                <Button size="sm" variant="primary" onClick={() => void save()} disabled={saving}>
                  <Busy pending={saving}>{t("settings.services.save", "Dienste speichern")}</Busy>
                </Button>
              </div>
            }
          >
            {services.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--ds-text-muted)]">
                {t("settings.services.none", "Keine Dienste vom Server erhalten.")}
              </p>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {services.map((svc) => {
                  const id = sStr(svc, "id");
                  const roleValue = roles.find((r) => r.name === sStr(svc, "role") || r.id === sStr(svc, "role"))?.id ?? sStr(svc, "role");
                  const modelValue = sStr(svc, "model");
                  const modelOptions = modelValue && !models.includes(modelValue) ? [modelValue, ...models] : models;
                  return (
                    <div key={id} className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3.5 shadow-xs">
                      <div className="min-w-0 flex-1 space-y-1 text-xs">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-block h-2 w-2 rounded-full ${svc.online ? "bg-[var(--ds-text-primary)] " : "bg-zinc-400 dark:bg-zinc-600"}`} />
                          <span className="text-xs font-bold uppercase">{sStr(svc, "name") || id}</span>
                          <span className="rounded bg-[var(--secondary)] px-1.5 py-0.5 text-xs">@{id}</span>
                        </div>
                        <p className="text-xs leading-tight text-[var(--ds-text-muted)]">{sStr(svc, "description")}</p>
                        <div className="mt-2 flex gap-2 border-t border-[var(--border)] pt-2">
                          <label className="min-w-0 flex-1">
                            <span className="mb-0.5 block text-xs font-bold uppercase">{t("settings.services.model", "Modell")}</span>
                            <select
                              aria-label={t("settings.services.model", "Modell")}
                              className={selectCls}
                              value={modelValue}
                              disabled={saving}
                              onChange={(e) => patchService(id, { model: e.target.value })}
                            >
                              {modelOptions.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                  {modelsStale ? t("settings.services.model_stale", " (möglicherweise veraltet)") : ""}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label className="min-w-0 flex-1">
                            <span className="mb-0.5 block text-xs font-bold uppercase">{t("settings.services.role", "Rolle")}</span>
                            <select
                              aria-label={t("settings.services.role", "Rolle")}
                              className={selectCls}
                              value={roleValue}
                              disabled={saving || roles.length === 0}
                              onChange={(e) => onRoleChange(svc, e.target.value)}
                            >
                              {roles.length === 0 && <option value={roleValue}>{roleValue || "—"}</option>}
                              {roles.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      </div>
                      <div className="flex h-full flex-col items-end justify-between gap-2 text-xs">
                        <span className={`text-xs font-bold tracking-wider uppercase ${svc.active ? "" : "text-[var(--ds-text-muted)]"}`}>
                          {svc.active ? t("settings.services.coupled", "GEKOPPELT") : t("settings.services.inactive", "INAKTIV")}
                        </span>
                        <input
                          type="checkbox"
                          aria-label={t("settings.services.toggle_active", "Dienst aktiv schalten")}
                          checked={Boolean(svc.active)}
                          disabled={saving}
                          onChange={(e) => patchService(id, { active: e.target.checked, coupled: e.target.checked })}
                          className="h-4 w-4 cursor-pointer rounded accent-zinc-900 dark:accent-zinc-100"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
          <MonitoringPanel />
          <Panel title={t("settings.services.paths_title", "System-Pfade & Cache-Verwaltung")}>
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label={t("settings.services.workspace_dir", "Workspace Hauptverzeichnis")} htmlFor="setting-workspace-dir">
                  <input id="setting-workspace-dir" type="text" readOnly className={`${inputCls} cursor-not-allowed text-[var(--ds-text-muted)]`} value={workspaceDir} />
                </Field>
                <Field label={t("settings.services.active_cfg", "Aktive Hermes-Konfiguration")} htmlFor="hermes-active-cfg-path-display">
                  <input id="hermes-active-cfg-path-display" type="text" readOnly className={`${inputCls} cursor-not-allowed text-[var(--ds-text-muted)]`} value={hermesCfgPath} />
                </Field>
              </div>
              <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-3">
                <Button size="sm" variant="secondary" onClick={() => void clearGuardianCache()} disabled={actionBusy}>
                  <Trash2 className="h-3.5 w-3.5" />
                  <Busy pending={actionBusy}>{t("settings.services.clear_cache", "Prompt- & Delegations-Cache leeren")}</Busy>
                </Button>
                <Button size="sm" variant="secondary" onClick={() => void resetSystemData()} disabled={actionBusy} className="border-[var(--ds-border)] text-[var(--ds-danger)]">
                  <Busy pending={actionBusy}>{t("settings.services.reset_system", "System-Cache & Session-Daten bereinigen")}</Busy>
                </Button>
              </div>
              <p className="text-xs text-[var(--ds-text-muted)]">
                {t(
                  "settings.services.reset_hint",
                  "Hinweis: Das Bereinigen setzt zusätzlich die konfigurierten Agenten auf leer zurück (Werkszustand) und lädt die Seite neu — wie bisher im Classic.",
                )}
              </p>
            </div>
          </Panel>
          <Panel title="Permanenter Arbeitszustand & Entwürfe">
            <div className="space-y-2.5 text-xs">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={persistState}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setPersistState(next);
                    setWorkspacePersistenceEnabled(next);
                    setNotice(
                      next
                        ? "Permanenter Arbeitszustand aktiviert — Entwürfe & Studio-Sessions bleiben bei Tab-Wechsel erhalten."
                        : "Permanenter Arbeitszustand deaktiviert & lokale UI-Entwürfe geleert.",
                    );
                  }}
                  className="mt-0.5 h-4 w-4 cursor-pointer rounded accent-emerald-600"
                />
                <span>
                  <strong className="block text-[var(--ds-text-primary)]">
                    Arbeitszustand &amp; Entwürfe lokal merken (empfohlen auf eigenem Rechner)
                  </strong>
                  <span className="text-xs text-[var(--ds-text-muted)]">
                    Speichert offene Workflow-Entwürfe, aktive Sub-Tabs und VoiceOver-Sessions (Audio-Takes liegen zusätzlich dauerhaft serverseitig in{" "}
                    <code className="">data/voiceover_sessions/</code>). Passwörter, API-Keys und Secrets werden niemals lokal gespeichert.
                  </span>
                </span>
              </label>
              <div>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    const n = clearAllWorkspaceDrafts();
                    setNotice(`${n} lokale UI-Entwürfe geleert (serverseitige VoiceOver-Aufnahmen bleiben erhalten).`);
                  }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Lokale UI-Entwürfe jetzt leeren</span>
                </Button>
              </div>
            </div>
          </Panel>
        </>
      )}
    </TabShell>
  );
}

/* ------------------------------------------------------------------ *
 * Frameworks — Boardroom-Methodiken
 * ------------------------------------------------------------------ */

type FwVal = string | { system_instruction?: string; summary?: string };
type Categorized = Record<string, Record<string, FwVal>>;

const FW_CATEGORIES = [
  "1. Bisherige, Agile & Innovation",
  "2. Ursachenanalyse, Logik & Problem-Solving",
  "3. Operations, Lean & Qualität",
  "4. Strategie, Priorisierung & Change",
  "5. Kognitive Entzerrung & Kritisches Denken",
  "6. Systemdenken & Komplexität",
  "7. Zukunftsforschung, Risiko & Resilienz",
];

const FIRST_CAT = "1. Bisherige, Agile & Innovation";

function fwInstruction(v: FwVal | undefined): string {
  if (typeof v === "string") return v;
  return v?.system_instruction || v?.summary || "";
}

function firstFrameworkName(source: Categorized): string {
  for (const fws of Object.values(source)) {
    const names = Object.keys(fws);
    if (names.length) return names[0] ?? "";
  }
  return "";
}

export function SettingsFrameworksTab() {
  const { t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [data, setData] = useState<Categorized>({});
  const [filterCat, setFilterCat] = useState("all");
  const [selected, setSelected] = useState("");
  const [formName, setFormName] = useState("");
  const [formCat, setFormCat] = useState(FIRST_CAT);
  const [instruction, setInstruction] = useState("");
  const [busy, setBusy] = useState(false);

  const categories = useMemo(() => {
    const extra = Object.keys(data).filter((c) => !FW_CATEGORIES.includes(c));
    return [...FW_CATEGORIES, ...extra];
  }, [data]);

  const visibleNames = useMemo(() => {
    const out: string[] = [];
    for (const [cat, fws] of Object.entries(data)) {
      if (filterCat !== "all" && filterCat !== cat) continue;
      out.push(...Object.keys(fws));
    }
    return out;
  }, [data, filterCat]);

  const selectFramework = (name: string, source: Categorized) => {
    setSelected(name);
    for (const [cat, fws] of Object.entries(source)) {
      if (name in fws) {
        setFormName(name);
        setFormCat(cat);
        setInstruction(fwInstruction(fws[name]));
        return;
      }
    }
    setFormName(name);
    setInstruction("");
  };

  const load = async (selectFirst = true) => {
    setIsLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/boardroom/frameworks");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as Categorized;
      const clean: Categorized = json && typeof json === "object" ? json : {};
      setData(clean);
      if (selectFirst) {
        const first = firstFrameworkName(clean);
        if (first) selectFramework(first, clean);
      }
    } catch (err) {
      setError(toSettingsError(err, t("settings.frameworks.load_failed", "Frameworks konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFilterChange = (cat: string) => {
    setFilterCat(cat);
    const names = Object.entries(data)
      .filter(([c]) => cat === "all" || c === cat)
      .flatMap(([, fws]) => Object.keys(fws));
    const first = names[0];
    if (first) selectFramework(first, data);
  };

  const createNew = () => {
    const newName = `Neues Methodik-Framework ${Math.floor(Math.random() * 1000)}`;
    const targetCat = filterCat !== "all" ? filterCat : FIRST_CAT;
    setData((prev) => ({
      ...prev,
      [targetCat]: { ...(prev[targetCat] ?? {}), [newName]: "Beschreibe hier die methodischen Phasen und Anweisungen für die Agenten." },
    }));
    setSelected(newName);
    setFormName(newName);
    setFormCat(targetCat);
    setInstruction("Beschreibe hier die methodischen Phasen und Anweisungen für die Agenten.");
    setNotice(t("settings.frameworks.created_hint", "Neues Framework angelegt — zum Übernehmen „Framework Speichern“ klicken."));
  };

  const deleteSelected = () => {
    if (!selected) return;
    setData((prev) => {
      const next: Categorized = {};
      for (const [cat, fws] of Object.entries(prev)) {
        const copy = { ...fws };
        delete copy[selected];
        next[cat] = copy;
      }
      return next;
    });
    setSelected("");
    setFormName("");
    setInstruction("");
    setNotice(t("settings.frameworks.deleted_hint", "Framework entfernt — die Änderung wird erst mit „Framework Speichern“ übernommen."));
  };

  const save = async () => {
    const name = formName.trim();
    const text = instruction.trim();
    if (!name || !text) {
      const msg = t("settings.frameworks.required", "Bitte Framework-Namen und System-Instruktion ausfüllen!");
      setError(toSettingsError(new Error(msg), msg));
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next: Categorized = {};
      for (const [cat, fws] of Object.entries(data)) {
        const copy = { ...fws };
        if (selected && selected !== name) delete copy[selected];
        next[cat] = copy;
      }
      if (!next[formCat]) next[formCat] = {};
      next[formCat][name] = text;
      const saved = await postJsonOk("/api/boardroom/frameworks", next);
      if (saved.status !== "success") throw new Error(t("settings.frameworks.not_confirmed", "Schreibvorgang nicht bestätigt"));
      // Gegenlesen wie Classic (D-17): nur Erfolg melden, wenn der Serverbestand stimmt.
      const checkRes = await fetch("/api/boardroom/frameworks");
      if (!checkRes.ok) throw new Error(`HTTP ${checkRes.status} beim Gegenlesen`);
      const persisted = (await checkRes.json()) as Categorized;
      const storedText = fwInstruction(persisted?.[formCat]?.[name]);
      if (storedText !== text) throw new Error(t("settings.frameworks.not_stored", "Framework nicht im Serverbestand gefunden"));
      setData(persisted);
      setSelected(name);
      setNotice(t("settings.frameworks.saved", "Methodik-Framework erfolgreich gespeichert."));
      window.dispatchEvent(new CustomEvent("archon:frameworks-changed"));
    } catch (err) {
      setError(toSettingsError(err, t("settings.frameworks.save_failed", "Framework konnte nicht gespeichert werden.")));
    } finally {
      setBusy(false);
    }
  };

  const resetAll = async () => {
    const ok = await confirmAction({
      title: t("settings.frameworks.reset_title", "Frameworks zurücksetzen?"),
      description: t("settings.frameworks.reset_confirm", "Möchtest du alle Methodik-Frameworks auf die Werkseinstellungen zurücksetzen?"),
      confirmLabel: t("settings.frameworks.reset_action", "Zurücksetzen"),
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await fetch("/api/boardroom/frameworks/reset", { method: "POST" });
      const saved = (await r.json().catch(() => ({}))) as Rec;
      if (!r.ok || saved.status !== "success") throw new Error(t("settings.frameworks.reset_not_confirmed", "Zurücksetzen nicht bestätigt"));
      const checkRes = await fetch("/api/boardroom/frameworks");
      if (!checkRes.ok) throw new Error(`HTTP ${checkRes.status} beim Gegenlesen`);
      const persisted = (await checkRes.json()) as Categorized;
      const count = Object.values(persisted || {}).reduce((acc, g) => acc + Object.keys(g || {}).length, 0);
      if (count === 0) throw new Error(t("settings.frameworks.reset_empty", "Keine Basis-Frameworks im Serverbestand"));
      setData(persisted);
      const first = firstFrameworkName(persisted);
      if (first) selectFramework(first, persisted);
      setNotice(t("settings.frameworks.reset_done", "Erfolgreich auf alle {count} Basis-Frameworks zurückgesetzt.", { count }));
      window.dispatchEvent(new CustomEvent("archon:frameworks-changed"));
    } catch (err) {
      setError(toSettingsError(err, t("settings.frameworks.reset_failed", "Zurücksetzen fehlgeschlagen.")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <TabShell
      title={t("settings.frameworks.title", "Boardroom-Methodiken (Frameworks)")}
      description={t("settings.frameworks.desc", "35 kuratierte Denk-Frameworks für strategische Debatten — Namen, Kategorien und Instruktionen verwalten.")}
    >
      {error && <ErrorBanner error={error} t={t} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {isLoading ? (
        <LoadingBlock t={t} />
      ) : (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <Field label={t("settings.frameworks.filter_label", "1. Kategorie Filter")} htmlFor="setting-framework-category-filter">
              <select id="setting-framework-category-filter" className={selectCls} value={filterCat} disabled={busy} onChange={(e) => onFilterChange(e.target.value)}>
                <option value="all">{t("settings.frameworks.all_categories", "Alle Kategorien (35 Methodiken)")}</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t("settings.frameworks.load_label", "2. Framework laden")} htmlFor="setting-framework-select">
              <select
                id="setting-framework-select"
                className={selectCls}
                value={selected}
                disabled={busy || visibleNames.length === 0}
                onChange={(e) => selectFramework(e.target.value, data)}
              >
                {visibleNames.length === 0 && <option value="">{t("settings.frameworks.none", "Keine Frameworks")}</option>}
                {categories
                  .filter((c) => filterCat === "all" || c === filterCat)
                  .map((c) => (
                    <optgroup key={c} label={c}>
                      {Object.keys(data[c] ?? {}).map((n) => (
                        <option key={`${c}:${n}`} value={n}>
                          {n}
                        </option>
                      ))}
                    </optgroup>
                  ))}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <Field label={t("settings.frameworks.name", "Framework Name")} htmlFor="setting-framework-name" className="md:col-span-2">
              <input
                id="setting-framework-name"
                type="text"
                className={`${inputCls} font-semibold`}
                value={formName}
                disabled={busy}
                onChange={(e) => setFormName(e.target.value)}
              />
            </Field>
            <Field label={t("settings.frameworks.category", "Kategorie")} htmlFor="setting-framework-category">
              <select id="setting-framework-category" className={selectCls} value={formCat} disabled={busy} onChange={(e) => setFormCat(e.target.value)}>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          <Field label={t("settings.frameworks.instruction", "System-Instruktion (Inhalt & Phasen)")} htmlFor="setting-framework-instruction">
            <textarea
              id="setting-framework-instruction"
              rows={10}
              className={`${inputCls} leading-relaxed`}
              placeholder={t("settings.frameworks.instruction_placeholder", "Instruktion beschreiben …")}
              value={instruction}
              disabled={busy}
              onChange={(e) => setInstruction(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3">
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => void resetAll()} disabled={busy} className="text-[var(--ds-warning)]" title={t("settings.frameworks.reset_title", "Auf alle 35 Standard-Methodiken zurücksetzen")}>
                <Busy pending={busy}>{t("settings.frameworks.reset_btn", "Reset (35 Base Frameworks)")}</Busy>
              </Button>
              <Button size="sm" variant="secondary" onClick={deleteSelected} disabled={busy || !selected} className="border-[var(--ds-border)] text-[var(--ds-danger)]" title={t("settings.frameworks.delete_title", "Framework löschen")}>
                {t("settings.frameworks.delete_btn", "Löschen")}
              </Button>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={createNew} disabled={busy}>
                {t("settings.frameworks.new_btn", "Neues Framework")}
              </Button>
              <Button size="sm" variant="primary" onClick={() => void save()} disabled={busy}>
                <Busy pending={busy}>{t("settings.frameworks.save_btn", "Framework Speichern")}</Busy>
              </Button>
            </div>
          </div>
        </div>
      )}
    </TabShell>
  );
}

/* ------------------------------------------------------------------ *
 * Credentials — M98 (eingehende Tokens + Provider-Keys)
 * ------------------------------------------------------------------ */

interface ScopeDef {
  scope: string;
  description: string;
}
interface IncomingKey {
  key_id: string;
  name: string;
  key_prefix: string;
  scopes: string[];
  is_active: boolean;
  last_used_at?: string;
}
interface ProviderKey {
  provider: string;
  name?: string;
  has_key: boolean;
  key_masked?: string;
  source?: string;
  base_url?: string;
  scope?: string;
  model?: string;
  available_scopes?: string[];
}

export function SettingsCredentialsTab() {
  const { t } = useI18n();
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<SettingsError | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [scopes, setScopes] = useState<ScopeDef[]>([]);
  const [keys, setKeys] = useState<IncomingKey[]>([]);
  const [providers, setProviders] = useState<ProviderKey[]>([]);
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState("");
  const [newRpm, setNewRpm] = useState("60");
  const [newRpd, setNewRpd] = useState("5000");
  const [checkedScopes, setCheckedScopes] = useState<string[]>([]);
  const [oneTimeToken, setOneTimeToken] = useState<string | null>(null);
  const [providerInputs, setProviderInputs] = useState<Record<string, string>>({});
  const [omniScope, setOmniScope] = useState("best_coding");
  const [omniModel, setOmniModel] = useState("");
  const [omniBaseUrl, setOmniBaseUrl] = useState("");
  const [busy, setBusy] = useState(false);

  const loadAll = async () => {
    setIsLoading(true);
    setError(null);
    setActionError(null);
    try {
      const [sc, ky, pv] = await Promise.all([
        apiFetch<Rec>("/api/operations/keys/scopes").catch(() => null),
        apiFetch<Rec>("/api/operations/keys"),
        apiFetch<Rec>("/api/provider-keys"),
      ]);
      setScopes(Array.isArray(sc?.scopes) ? (sc.scopes as ScopeDef[]) : []);
      setKeys(Array.isArray(ky.keys) ? (ky.keys as IncomingKey[]) : []);
      const list = (Array.isArray(pv.provider_keys) ? pv.provider_keys : []) as ProviderKey[];
      setProviders(list);
      const omni = list.find((p) => p.provider === "omniroute");
      if (omni) {
        setOmniScope(omni.scope || "best_coding");
        setOmniModel(omni.model || "");
        setOmniBaseUrl(omni.base_url || "");
      }
    } catch (err) {
      setError(toSettingsError(err, t("settings.credentials.load_failed", "Credentials konnten nicht geladen werden.")));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // nur beim Mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const createKey = () =>
    run(async () => {
      const res = await postJsonOk("/api/operations/keys", {
        name: newName.trim(),
        scopes: checkedScopes.length ? checkedScopes : ["read_only"],
        rate_limit_rpm: Number(newRpm || 0) || 60,
        rate_limit_rpd: Number(newRpd || 0) || 5000,
      });
      const result = asRec(res.result);
      if (typeof result.raw_token === "string" && result.raw_token) setOneTimeToken(result.raw_token);
      setNewName("");
      await loadAll();
    });

  const rotateKey = (keyId: string) =>
    run(async () => {
      const res = await postJsonOk(`/api/operations/keys/${encodeURIComponent(keyId)}/rotate`, {});
      const result = asRec(res.result);
      if (typeof result.raw_token === "string" && result.raw_token) setOneTimeToken(result.raw_token);
      await loadAll();
    });

  const revokeKey = (keyId: string) =>
    run(async () => {
      await postJsonOk(`/api/operations/keys/${encodeURIComponent(keyId)}/revoke`, {});
      await loadAll();
    });

  const setProviderKey = (provider: string) =>
    run(async () => {
      const value = (providerInputs[provider] ?? "").trim();
      if (!value) throw new Error(t("settings.credentials.enter_key_first", "Bitte zuerst einen Key eingeben."));
      await postJsonOk(`/api/provider-keys/${encodeURIComponent(provider)}`, { key_value: value });
      setProviderInputs((prev) => ({ ...prev, [provider]: "" }));
      setNotice(t("settings.credentials.provider_saved", "Provider-Key gespeichert (nur Maske wird angezeigt)."));
      await loadAll();
    });

  const revokeProviderKey = (provider: string) =>
    run(async () => {
      const r = await fetch(`/api/provider-keys/${encodeURIComponent(provider)}`, { method: "DELETE" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      await loadAll();
    });

  const saveOmniScope = () =>
    run(async () => {
      await postJsonOk("/api/provider-keys/omniroute/scope", {
        scope: omniScope || "best_coding",
        model: omniModel.trim() ? omniModel.trim() : null,
        base_url: omniBaseUrl.trim() ? omniBaseUrl.trim() : null,
      });
      setNotice(t("settings.credentials.omni_saved", "OmniRoute-Scope gespeichert."));
      await loadAll();
    });

  const copyToken = async () => {
    if (!oneTimeToken) return;
    try {
      await navigator.clipboard.writeText(oneTimeToken);
      setNotice(t("settings.credentials.copied", "Token kopiert."));
    } catch {
      /* Zwischenablage nicht verfügbar — Token bleibt sichtbar */
    }
  };

  const omniRow = providers.find((p) => p.provider === "omniroute");
  const omniScopes = omniRow?.available_scopes?.length ? omniRow.available_scopes : OMNI_FALLBACK_SCOPES;

  return (
    <TabShell
      title={t("settings.credentials.title", "Credentials & Scopes")}
      description={t(
        "settings.credentials.desc",
        "Eingehende Archon-Tokens und ausgehende Provider-Keys — Anzeige ausschließlich als Maske.",
      )}
    >
      {error && <ErrorBanner error={error} t={t} />}
      {actionError && <Banner tone="danger" title={actionError} onDismiss={() => setActionError(null)} />}
      {notice && <Banner tone="success" title={notice} onDismiss={() => setNotice(null)} />}
      {oneTimeToken && (
        <div className="space-y-2 rounded-lg border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
          <p className="text-xs">
            {t("settings.credentials.one_time_hint", "Einmalanzeige: der frische Token wird nur hier gezeigt und nicht gespeichert. Bitte jetzt kopieren.")}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input type="text" readOnly value={oneTimeToken} autoComplete="off" className={`${inputCls} min-w-0 flex-1 select-all`} />
            <Button size="sm" variant="secondary" onClick={() => void copyToken()}>
              {t("settings.credentials.copy", "Kopieren")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setOneTimeToken(null)}>
              {t("settings.credentials.close", "Schließen")}
            </Button>
          </div>
        </div>
      )}
      {isLoading ? (
        <LoadingBlock t={t} />
      ) : (
        <>
          <Panel
            title={t("settings.credentials.incoming_title", "Eingehende Archon-Tokens")}
            description={`${keys.length} ${t("settings.credentials.tokens", "Token(s)")}`}
            actions={
              <div className="flex gap-1.5">
                <Button size="sm" variant="secondary" onClick={() => void loadAll()}>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t("settings.credentials.reload", "Aktualisieren")}</span>
                </Button>
                <Button size="sm" variant="primary" onClick={() => setCreateOpen((v) => !v)} disabled={busy}>
                  {t("settings.credentials.create_toggle", "+ Neuen Token erzeugen")}
                </Button>
              </div>
            }
          >
            <div className="space-y-3">
              {createOpen && (
                <div className="space-y-3 border-b border-[var(--border)] pb-3">
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-3">
                    <input type="text" maxLength={120} placeholder={t("settings.credentials.name_ph", "Name / Verwendungszweck")} className={inputCls} value={newName} disabled={busy} onChange={(e) => setNewName(e.target.value)} />
                    <input type="number" min="0" aria-label="RPM" className={inputCls} value={newRpm} disabled={busy} onChange={(e) => setNewRpm(e.target.value)} />
                    <input type="number" min="0" aria-label="RPD" className={inputCls} value={newRpd} disabled={busy} onChange={(e) => setNewRpd(e.target.value)} />
                  </div>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
                    {scopes.map((s) => (
                      <label key={s.scope} className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--border)] bg-[var(--secondary)]/20 p-2 select-none">
                        <input
                          type="checkbox"
                          className="mt-0.5"
                          checked={checkedScopes.includes(s.scope)}
                          disabled={busy}
                          onChange={(e) =>
                            setCheckedScopes((prev) => (e.target.checked ? [...prev, s.scope] : prev.filter((x) => x !== s.scope)))
                          }
                        />
                        <span>
                          <span className="text-xs font-bold">{s.scope}</span>
                          <span className="block text-xs text-[var(--ds-text-muted)]">{s.description}</span>
                        </span>
                      </label>
                    ))}
                  </div>
                  <Button size="sm" variant="primary" onClick={() => void createKey()} disabled={busy}>
                    <Busy pending={busy}>{t("settings.credentials.create_key", "Key erzeugen")}</Busy>
                  </Button>
                </div>
              )}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs uppercase">
                      <th className="px-4 py-2 font-bold">{t("settings.credentials.col_name", "Name")}</th>
                      <th className="px-3 py-2 font-bold">{t("settings.credentials.col_prefix", "Präfix (Maske)")}</th>
                      <th className="px-3 py-2 font-bold">Scopes</th>
                      <th className="px-3 py-2 font-bold">{t("settings.credentials.col_status", "Status")}</th>
                      <th className="px-3 py-2 font-bold">{t("settings.credentials.col_last_used", "Letzte Nutzung")}</th>
                      <th className="px-4 py-2 text-right font-bold">{t("settings.credentials.col_actions", "Aktionen")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs">
                    {keys.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-5 text-center text-[var(--ds-text-muted)]">
                          {t("settings.credentials.no_tokens", "Keine Tokens vorhanden.")}
                        </td>
                      </tr>
                    ) : (
                      keys.map((k) => (
                        <tr key={k.key_id}>
                          <td className="px-4 py-2">{k.name}</td>
                          <td className="px-3 py-2">{k.key_prefix}</td>
                          <td className="px-3 py-2">{(k.scopes || []).join(", ")}</td>
                          <td className="px-3 py-2">
                            <span className={`rounded px-1.5 py-0.5 ${k.is_active ? "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)]" : "bg-[var(--secondary)]"}`}>
                              {k.is_active ? t("settings.credentials.active", "aktiv") : t("settings.credentials.inactive", "inaktiv")}
                            </span>
                          </td>
                          <td className="px-3 py-2">{k.last_used_at || "—"}</td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <Button size="sm" variant="secondary" disabled={busy} onClick={() => void rotateKey(k.key_id)}>
                              {t("settings.credentials.rotate", "Rotieren")}
                            </Button>{" "}
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy}
                              className="border-[var(--ds-border)] text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
                              onClick={async () => {
                                const ok = await confirmAction({
                                  title: t("settings.credentials.revoke_title", "Token widerrufen?"),
                                  description: t("settings.credentials.revoke_confirm", "Diesen Token wirklich widerrufen?"),
                                  confirmLabel: t("settings.credentials.revoke_action", "Widerrufen"),
                                  tone: "danger",
                                });
                                if (ok) void revokeKey(k.key_id);
                              }}
                            >
                              {t("settings.credentials.revoke", "Widerrufen")}
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {scopes.length > 0 && (
                <div className="border-t border-[var(--border)] pt-2">
                  <span className="text-xs font-bold uppercase">{t("settings.credentials.scope_catalog", "Scope-Katalog")}:</span>
                  <div className="mt-1 grid grid-cols-1 gap-1.5 text-xs text-[var(--ds-text-muted)] md:grid-cols-2">
                    {scopes.map((s) => (
                      <div key={s.scope}>
                        <span className="font-bold text-[var(--ds-text-primary)]">{s.scope}</span> — {s.description}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </Panel>

          <Panel title={t("settings.credentials.providers_title", "Ausgehende Provider-Keys")} description={t("settings.credentials.providers_hint", "Nur Maske, Setzen/Rotieren/Widerrufen")}>
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--border)] text-xs uppercase">
                      <th className="px-4 py-2 font-bold">{t("settings.credentials.col_provider", "Provider")}</th>
                      <th className="px-3 py-2 font-bold">{t("settings.credentials.col_key", "Key (Maske)")}</th>
                      <th className="px-3 py-2 font-bold">{t("settings.credentials.col_source", "Quelle")}</th>
                      <th className="px-3 py-2 font-bold">Base-URL</th>
                      <th className="px-4 py-2 text-right font-bold">{t("settings.credentials.col_actions", "Aktionen")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border)] text-xs">
                    {providers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-5 text-center text-[var(--ds-text-muted)]">
                          {t("settings.credentials.no_provider_keys", "Keine Provider-Keys vorhanden.")}
                        </td>
                      </tr>
                    ) : (
                      providers.map((p) => (
                        <tr key={p.provider}>
                          <td className="px-4 py-2">{p.name || p.provider}</td>
                          <td className="px-3 py-2">
                            {p.has_key ? p.key_masked || "••••" : <span className="text-[var(--ds-text-muted)]">{t("settings.credentials.not_set", "nicht gesetzt")}</span>}
                          </td>
                          <td className="px-3 py-2">{p.source || "none"}</td>
                          <td className="px-3 py-2">{p.provider === "omniroute" ? p.base_url || "—" : "—"}</td>
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <input
                              type="password"
                              autoComplete="new-password" {...noPasswordManager}
                              placeholder={t("settings.credentials.new_key_ph", "Neuer Key")}
                              aria-label={`${t("settings.credentials.new_key_ph", "Neuer Key")} ${p.provider}`}
                              className="w-32 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs"
                              value={providerInputs[p.provider] ?? ""}
                              disabled={busy}
                              onChange={(e) => setProviderInputs((prev) => ({ ...prev, [p.provider]: e.target.value }))}
                            />{" "}
                            <Button size="sm" variant="primary" disabled={busy} onClick={() => void setProviderKey(p.provider)}>
                              {t("settings.credentials.set_key", "Setzen")}
                            </Button>{" "}
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={busy || !p.has_key}
                              className="border-[var(--ds-border)] text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
                              onClick={async () => {
                                const ok = await confirmAction({
                                  title: t("settings.credentials.revoke_provider_title", "Provider-Key widerrufen?"),
                                  description: t("settings.credentials.revoke_provider_confirm", "Provider-Key für {provider} wirklich widerrufen?", { provider: p.provider }),
                                  confirmLabel: t("settings.credentials.revoke_action", "Widerrufen"),
                                  tone: "danger",
                                });
                                if (ok) void revokeProviderKey(p.provider);
                              }}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              <span>{t("settings.credentials.revoke", "Widerrufen")}</span>
                            </Button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              <div className="space-y-2 border-t border-[var(--border)] pt-3">
                <p className="text-xs font-bold uppercase text-[var(--ds-text-muted)]">
                  {t("settings.credentials.omni_scope_title", "OmniRoute-Scope")}
                </p>
                <div className="grid grid-cols-1 gap-2 md:grid-cols-4">
                  <select aria-label={t("settings.credentials.omni_scope", "OmniRoute-Scope")} className={selectCls} value={omniScope} disabled={busy} onChange={(e) => setOmniScope(e.target.value)}>
                    {omniScopes.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input type="text" placeholder={t("settings.credentials.omni_model_ph", "Modell (optional)")} className={inputCls} value={omniModel} disabled={busy} onChange={(e) => setOmniModel(e.target.value)} />
                  <input type="text" placeholder="http(s)://…/v1" className={inputCls} value={omniBaseUrl} disabled={busy} onChange={(e) => setOmniBaseUrl(e.target.value)} />
                  <Button size="sm" variant="primary" onClick={() => void saveOmniScope()} disabled={busy}>
                    <Busy pending={busy}>{t("settings.credentials.omni_save", "Scope speichern")}</Busy>
                  </Button>
                </div>
              </div>
            </div>
          </Panel>
        </>
      )}
    </TabShell>
  );
}
