/**
 * AexConfigDialog — Baustein-spezifischer Konfigurationsdialog für ARCX-Plugins.
 *
 * Erlaubt das Bearbeiten von:
 * 1. Globalen Baustein-Einstellungen (`settings`, z. B. Codec, Webhook-URL, Modell)
 * 2. Übergabeparametern (`inputs` inkl. Typ, Default-Wert, Pflichtfeld, Beschreibung)
 * 3. Adapter & Sicherheit (Befehl/URL/Modul, Timeout, Trust-Tier, OmniRoute-Proxy, Expose-As)
 */
import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import type { AexManifestData, AexPortSpec } from "./ArcxExtensionsSection";

interface AexConfigDialogProps {
  manifest: AexManifestData | null;
  onClose: () => void;
  onSaved: () => void;
}

interface SettingRow {
  key: string;
  value: string;
  kind: "string" | "number" | "boolean";
}

interface InputRow {
  key: string;
  type: "text" | "json" | "file_path" | "media_audio" | "media_video" | "directory";
  required: boolean;
  defaultVal: string;
  description: string;
}

export function AexConfigDialog({ manifest, onClose, onSaved }: AexConfigDialogProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [trustTier, setTrustTier] = useState<"sandboxed" | "host_verified">("sandboxed");
  const [exposeWorkflow, setExposeWorkflow] = useState(true);
  const [exposeTool, setExposeTool] = useState(true);
  const [omniroute, setOmniroute] = useState(false);
  const [timeoutSec, setTimeoutSec] = useState(120);
  const [adapterTarget, setAdapterTarget] = useState("");

  const [settingRows, setSettingRows] = useState<SettingRow[]>([]);
  const [inputRows, setInputRows] = useState<InputRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!manifest) return;
    setError(null);
    setName(manifest.name || manifest.id);
    setDescription(manifest.description || "");
    setTrustTier(manifest.trust_tier === "host_verified" ? "host_verified" : "sandboxed");
    setExposeWorkflow(Boolean(manifest.expose_as?.includes("workflow_node")));
    setExposeTool(Boolean(manifest.expose_as?.includes("agent_tool")));
    setOmniroute(Boolean(manifest.adapter?.omniroute_proxy));
    setTimeoutSec(Number(manifest.adapter?.timeout_sec || 120));

    const adapterType = manifest.adapter?.type || "cli";
    if (adapterType === "http") {
      setAdapterTarget(manifest.adapter?.endpoint || "");
    } else if (adapterType === "python_module") {
      setAdapterTarget(manifest.adapter?.module_path || "");
    } else {
      setAdapterTarget((manifest.adapter?.command || []).join(" "));
    }

    const sRows: SettingRow[] = Object.entries(manifest.settings || {}).map(([k, v]) => {
      if (typeof v === "boolean") return { key: k, value: v ? "true" : "false", kind: "boolean" };
      if (typeof v === "number") return { key: k, value: String(v), kind: "number" };
      return { key: k, value: String(v ?? ""), kind: "string" };
    });
    setSettingRows(sRows);

    const iRows: InputRow[] = Object.entries(manifest.inputs || {}).map(([k, spec]) => ({
      key: k,
      type: (spec.type as InputRow["type"]) || "text",
      required: Boolean(spec.required),
      defaultVal: spec.default === undefined || spec.default === null ? "" : String(spec.default),
      description: spec.description || "",
    }));
    setInputRows(iRows);
  }, [manifest]);

  if (!manifest) return null;

  const adapterType = manifest.adapter?.type || "cli";

  const handleSave = async () => {
    const exposeAs: string[] = [];
    if (exposeWorkflow) exposeAs.push("workflow_node");
    if (exposeTool) exposeAs.push("agent_tool");
    if (exposeAs.length === 0) {
      setError("Bitte mindestens Workflow-Baustein oder Agent-Tool aktiv lassen.");
      return;
    }

    const settingsObj: Record<string, unknown> = {};
    for (const row of settingRows) {
      const k = row.key.trim();
      if (!k) continue;
      if (row.kind === "boolean") {
        settingsObj[k] = row.value === "true";
      } else if (row.kind === "number") {
        const n = Number(row.value);
        settingsObj[k] = Number.isFinite(n) ? n : row.value;
      } else {
        settingsObj[k] = row.value;
      }
    }

    const inputsObj: Record<string, AexPortSpec> = {};
    for (const row of inputRows) {
      const k = row.key.trim();
      if (!k) continue;
      inputsObj[k] = {
        type: row.type,
        required: row.required,
        description: row.description.trim(),
        default: row.defaultVal,
      };
    }

    const nextAdapter: Record<string, unknown> = {
      ...(manifest.adapter || {}),
      type: adapterType,
      timeout_sec: Math.max(5, Math.min(3600, Number(timeoutSec) || 120)),
      omniroute_proxy: omniroute,
    };
    if (adapterType === "http") {
      nextAdapter.endpoint = adapterTarget.trim();
    } else if (adapterType === "python_module") {
      nextAdapter.module_path = adapterTarget.trim();
    } else {
      nextAdapter.command = adapterTarget.trim().split(/\s+/).filter(Boolean);
    }

    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/aex/${encodeURIComponent(manifest.id)}/config`, {
        method: "PUT",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim() || manifest.id,
          description: description.trim(),
          trust_tier: trustTier,
          expose_as: exposeAs,
          adapter: nextAdapter,
          settings: settingsObj,
          inputs: inputsObj,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(String(data?.detail || `HTTP ${res.status}`));
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={Boolean(manifest)}
      onClose={onClose}
      title={`Plugin konfigurieren: ${manifest.name || manifest.id}`}
      size="lg"
    >
      <div className="space-y-5" data-testid="aex-config-dialog">
        {error && (
          <div
            role="alert"
            className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
          >
            {error}
          </div>
        )}

        {/* Basis & Adapter */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-secondary)]">
              Basis &amp; Adapter
            </h3>
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              aex:{manifest.id} · {adapterType}
            </Badge>
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Anzeigename</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Trust-Tier &amp; Timeout (Sek.)</label>
              <div className="flex gap-2">
                <select
                  value={trustTier}
                  onChange={(e) => setTrustTier(e.target.value as "sandboxed" | "host_verified")}
                  className="os-input flex-1 rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                >
                  <option value="sandboxed">sandboxed</option>
                  <option value="host_verified">host_verified</option>
                </select>
                <Input
                  type="number"
                  min={5}
                  max={3600}
                  value={timeoutSec}
                  onChange={(e) => setTimeoutSec(Number(e.target.value))}
                  className="w-24 font-mono font-sans! text-xs"
                />
              </div>
            </div>
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">
              {adapterType === "http"
                ? "Endpoint-URL"
                : adapterType === "python_module"
                  ? "Python-Modulpfad"
                  : "CLI-Befehl (ohne -y/--yes oder Shell-Metazeichen)"}
            </label>
            <Input
              value={adapterTarget}
              onChange={(e) => setAdapterTarget(e.target.value)}
              className="font-mono font-sans! text-xs"
              data-testid="aex-config-adapter-target"
            />
          </div>
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Beschreibung</label>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ds-text-secondary)]">
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={exposeWorkflow} onChange={(e) => setExposeWorkflow(e.target.checked)} />
              Workflow-Baustein
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={exposeTool} onChange={(e) => setExposeTool(e.target.checked)} />
              Agent-Tool
            </label>
            <label className="inline-flex cursor-pointer items-center gap-1.5">
              <input type="checkbox" checked={omniroute} onChange={(e) => setOmniroute(e.target.checked)} />
              Über OmniRoute-Proxy routen
            </label>
          </div>
        </div>

        {/* Baustein-spezifische Einstellungen */}
        <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-secondary)]">
              Baustein-Einstellungen ({settingRows.length})
            </h3>
            <Button
              size="xs"
              variant="ghost"
              onClick={() => setSettingRows((prev) => [...prev, { key: "", value: "", kind: "string" }])}
              data-testid="aex-config-add-setting"
            >
              <Plus className="h-3 w-3" aria-hidden />
              Einstellung
            </Button>
          </div>
          {settingRows.length === 0 ? (
            <p className="text-xs text-[var(--ds-text-muted)]">Keine globalen Einstellungen hinterlegt.</p>
          ) : (
            <div className="space-y-1.5">
              {settingRows.map((row, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <Input
                    value={row.key}
                    onChange={(e) =>
                      setSettingRows((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))
                    }
                    placeholder="Schlüssel (z. B. crf)"
                    className="w-44 font-mono font-sans! text-xs"
                  />
                  {row.kind === "boolean" ? (
                    <label className="flex flex-1 cursor-pointer items-center gap-2 text-xs text-[var(--ds-text-primary)]">
                      <input
                        type="checkbox"
                        checked={row.value === "true"}
                        onChange={(e) =>
                          setSettingRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, value: e.target.checked ? "true" : "false" } : r)),
                          )
                        }
                      />
                      {row.value === "true" ? "Aktiv (true)" : "Aus (false)"}
                    </label>
                  ) : (
                    <Input
                      value={row.value}
                      onChange={(e) =>
                        setSettingRows((prev) => prev.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
                      }
                      placeholder="Wert"
                      className="flex-1 font-mono font-sans! text-xs"
                    />
                  )}
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label="Einstellung entfernen"
                    onClick={() => setSettingRows((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3 w-3 text-[var(--ds-danger)]" aria-hidden />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Übergabeparameter (Inputs & Default-Werte) */}
        <div className="space-y-2 border-t border-[var(--ds-border)] pt-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-secondary)]">
              Übergabeparameter / Inputs ({inputRows.length})
            </h3>
            <Button
              size="xs"
              variant="ghost"
              onClick={() =>
                setInputRows((prev) => [
                  ...prev,
                  { key: "", type: "text", required: false, defaultVal: "", description: "" },
                ])
              }
              data-testid="aex-config-add-input"
            >
              <Plus className="h-3 w-3" aria-hidden />
              Parameter
            </Button>
          </div>
          {inputRows.length === 0 ? (
            <p className="text-xs text-[var(--ds-text-muted)]">Keine Übergabeparameter definiert.</p>
          ) : (
            <div className="space-y-2">
              {inputRows.map((row, idx) => (
                <div
                  key={idx}
                  className="grid gap-1.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/50 p-2 md:grid-cols-12"
                >
                  <Input
                    value={row.key}
                    onChange={(e) =>
                      setInputRows((prev) => prev.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))
                    }
                    placeholder="param_name"
                    className="font-mono font-sans! text-xs md:col-span-3"
                  />
                  <select
                    value={row.type}
                    onChange={(e) =>
                      setInputRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, type: e.target.value as InputRow["type"] } : r)),
                      )
                    }
                    className="os-input rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1 text-xs text-[var(--ds-text-primary)] md:col-span-2"
                  >
                    <option value="text">text</option>
                    <option value="json">json</option>
                    <option value="file_path">file_path</option>
                    <option value="media_audio">media_audio</option>
                    <option value="media_video">media_video</option>
                    <option value="directory">directory</option>
                  </select>
                  <Input
                    value={row.defaultVal}
                    onChange={(e) =>
                      setInputRows((prev) => prev.map((r, i) => (i === idx ? { ...r, defaultVal: e.target.value } : r)))
                    }
                    placeholder="Standardwert"
                    className="font-mono font-sans! text-xs md:col-span-3"
                  />
                  <Input
                    value={row.description}
                    onChange={(e) =>
                      setInputRows((prev) =>
                        prev.map((r, i) => (i === idx ? { ...r, description: e.target.value } : r)),
                      )
                    }
                    placeholder="Beschreibung"
                    className="text-xs md:col-span-3"
                  />
                  <div className="flex items-center justify-end gap-1.5 md:col-span-1">
                    <label title="Pflichtfeld" className="inline-flex cursor-pointer items-center text-xs">
                      <input
                        type="checkbox"
                        checked={row.required}
                        onChange={(e) =>
                          setInputRows((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, required: e.target.checked } : r)),
                          )
                        }
                      />
                    </label>
                    <Button
                      size="xs"
                      variant="ghost"
                      aria-label="Parameter entfernen"
                      onClick={() => setInputRows((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-3 w-3 text-[var(--ds-danger)]" aria-hidden />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--ds-border)] pt-3">
          <Button size="sm" variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button size="sm" variant="primary" disabled={saving} onClick={() => void handleSave()} data-testid="aex-config-save-btn">
            {saving ? "Speichere …" : "Einstellungen speichern"}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
