/**
 * WorkflowStationConfigModal — Umfangreiches Stations-Konfigurationsfenster für
 * den Workflow-Matrix-Editor (Prompt, Agent/Modell, dynamische ARCX-/Plugin-Parameter,
 * Tools, HITL-Gate, Timeout/Retries).
 */
import { useEffect, useState } from "react";
import { Plus, Settings2, ShieldAlert, Sliders, Terminal, Trash2 } from "lucide-react";
import { Badge, Button, Input, Modal } from "@/components/ui";
import type { MatrixNode } from "./WorkflowInspectorPanel";
import type { NodePluginEntry } from "./WorkflowCanvasPalette";

interface WorkflowStationConfigModalProps {
  node: MatrixNode | null;
  pluginSpec?: NodePluginEntry | null;
  onClose: () => void;
  onSave: (id: string, patch: Partial<MatrixNode>) => void;
  onDelete: (id: string) => void;
}

const DEFAULT_AGENTS = [
  "default",
  "research",
  "writer",
  "qa",
  "engineer",
  "analyst",
  "security",
  "executive_decision_architect",
];

const TOOL_PRESETS = [
  { id: "minimal", label: "Minimal (nur Lesen/Denken)" },
  { id: "research", label: "Research (Web + Wissensbasis)" },
  { id: "coding", label: "Coding (Workspace + Terminal)" },
  { id: "media", label: "Media (FFmpeg + Audio/Bild)" },
  { id: "full", label: "Vollzugriff (HITL-geschützt)" },
];

export function WorkflowStationConfigModal({
  node,
  pluginSpec,
  onClose,
  onSave,
  onDelete,
}: WorkflowStationConfigModalProps) {
  const [tab, setTab] = useState<"prompt" | "params" | "runtime">("prompt");
  const [title, setTitle] = useState("");
  const [agentId, setAgentId] = useState("default");
  const [modelOverride, setModelOverride] = useState("");
  const [prompt, setPrompt] = useState("");
  const [toolPreset, setToolPreset] = useState("minimal");
  const [forbiddenTools, setForbiddenTools] = useState("");
  const [requireHitl, setRequireHitl] = useState(false);
  const [timeoutSec, setTimeoutSec] = useState(300);
  const [retries, setRetries] = useState(0);
  const [onError, setOnError] = useState<"stop" | "continue">("stop");
  const [outputVar, setOutputVar] = useState("");
  const [params, setParams] = useState<Record<string, string>>({});
  const [customParamKey, setCustomParamKey] = useState("");
  const [agentOptions, setAgentOptions] = useState<string[]>(DEFAULT_AGENTS);

  useEffect(() => {
    fetch("/api/hermes/profiles", { credentials: "same-origin" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const list = Array.isArray(d) ? d : Array.isArray(d?.profiles) ? d.profiles : [];
        const ids = list
          .map((p: { id?: string; name?: string }) => String(p.id || p.name || "").trim())
          .filter(Boolean);
        if (ids.length > 0) {
          setAgentOptions(Array.from(new Set([...DEFAULT_AGENTS, ...ids])));
        }
      })
      .catch(() => {
        /* fallback to defaults */
      });
  }, []);

  useEffect(() => {
    if (!node) return;
    setTab("prompt");
    setTitle(node.title || "");
    setAgentId(node.agent_id || "default");
    setModelOverride(node.model_override || "");
    setPrompt(node.prompt || "");
    setToolPreset(node.tool_preset || "minimal");
    setForbiddenTools((node.forbidden_tools || []).join(", "));
    setRequireHitl(Boolean(node.require_hitl));
    setTimeoutSec(Number(node.timeout_sec || 300));
    setRetries(Number(node.retries || 0));
    setOnError(node.on_error === "continue" ? "continue" : "stop");
    setOutputVar(node.output_var || node.id);

    const nextParams: Record<string, string> = {};
    for (const field of pluginSpec?.params_schema || []) {
      const k = String(field.key || field.name || "").trim();
      if (k) nextParams[k] = field.default !== undefined && field.default !== null ? String(field.default) : "";
    }
    for (const [k, v] of Object.entries(node.params || {})) {
      nextParams[k] = v === undefined || v === null ? "" : String(v);
    }
    setParams(nextParams);
  }, [node, pluginSpec]);

  if (!node) return null;

  const schemaFields = pluginSpec?.params_schema || [];
  const schemaKeys = new Set(schemaFields.map((f) => String(f.key || f.name || "")));
  const extraParamKeys = Object.keys(params).filter((k) => !schemaKeys.has(k));

  const handleSave = () => {
    const cleanParams: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) {
      if (k.trim()) cleanParams[k.trim()] = v;
    }
    onSave(node.id, {
      title: title.trim() || node.id,
      agent_id: agentId,
      model_override: modelOverride.trim() || undefined,
      prompt,
      tool_preset: toolPreset,
      forbidden_tools: forbiddenTools
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      require_hitl: requireHitl,
      timeout_sec: Math.max(10, Math.min(3600, Number(timeoutSec) || 300)),
      retries: Math.max(0, Math.min(5, Number(retries) || 0)),
      on_error: onError,
      output_var: outputVar.trim() || node.id,
      params: cleanParams,
    });
    onClose();
  };

  return (
    <Modal
      open={Boolean(node)}
      onClose={onClose}
      title={`Station konfigurieren: ${node.title}`}
      size="lg"
    >
      <div className="space-y-4" data-testid="workflow-station-config-modal">
        {/* Kopfzeile mit Typ-Info & Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--ds-border)] pb-3">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "prompt"}
              onClick={() => setTab("prompt")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                tab === "prompt"
                  ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)]"
              }`}
            >
              <Settings2 className="h-3 w-3" aria-hidden />
              Prompt &amp; Agent
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "params"}
              onClick={() => setTab("params")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                tab === "params"
                  ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)]"
              }`}
            >
              <Terminal className="h-3 w-3" aria-hidden />
              Baustein-Parameter ({Object.keys(params).length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === "runtime"}
              onClick={() => setTab("runtime")}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                tab === "runtime"
                  ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)]"
              }`}
            >
              <Sliders className="h-3 w-3" aria-hidden />
              Ausführung &amp; HITL
            </button>
          </div>
          <Badge tone="neutral" className="font-mono font-sans! text-xs">
            {node.type} · #{node.id}
          </Badge>
        </div>

        {/* Tab 1: Prompt & Agent */}
        {tab === "prompt" && (
          <div className="space-y-3">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Stations-Titel
                </label>
                <Input value={title} onChange={(e) => setTitle(e.target.value)} data-testid="wf-station-title" />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Zuständiger Agent / Spezialist
                </label>
                <select
                  value={agentId}
                  onChange={(e) => setAgentId(e.target.value)}
                  className="os-input w-full rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                >
                  {agentOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Tool-Preset
                </label>
                <select
                  value={toolPreset}
                  onChange={(e) => setToolPreset(e.target.value)}
                  className="os-input w-full rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                >
                  {TOOL_PRESETS.map((tp) => (
                    <option key={tp.id} value={tp.id}>
                      {tp.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Modell-Override (optional)
                </label>
                <Input
                  value={modelOverride}
                  onChange={(e) => setModelOverride(e.target.value)}
                  placeholder="leer = Standard-Modell des Agenten"
                  className="font-mono font-sans! text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Aufgaben-Prompt / Instruktion für diese Station
                </label>
                <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                  Variablen: {"{{workflow.input}}"} · {"{{prev.output}}"}
                </span>
              </div>
              <textarea
                rows={7}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                data-testid="wf-station-prompt"
                placeholder="Beschreibe genau, was diese Station tun soll, welches Format erwartet wird und welche Prüfkriterien gelten …"
                className="w-full rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2.5 font-mono font-sans! text-xs text-[var(--ds-text-primary)] focus:border-[var(--ds-accent)] focus:outline-none"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                Verbotene Tools (kommagetrennt, optional)
              </label>
              <Input
                value={forbiddenTools}
                onChange={(e) => setForbiddenTools(e.target.value)}
                placeholder="z. B. shell_exec, email_send"
                className="font-mono font-sans! text-xs"
              />
            </div>
          </div>
        )}

        {/* Tab 2: Dynamische Baustein- & ARCX-Übergabeparameter */}
        {tab === "params" && (
          <div className="space-y-3">
            <p className="text-xs text-[var(--ds-text-muted)]">
              Übergabeparameter für diesen Baustein (überschreiben für diese Station die globalen Plugin-Defaults). Du kannst Variablen wie <code className="font-mono font-sans!">{"{{prev.output}}"}</code> verwenden.
            </p>

            {schemaFields.length > 0 && (
              <div className="space-y-2">
                {schemaFields.map((field) => {
                  const k = String(field.key || field.name || "");
                  if (!k) return null;
                  return (
                    <div
                      key={k}
                      className="space-y-1 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-mono font-sans! text-xs font-semibold text-[var(--ds-text-primary)]">
                          {field.label || k}
                          {field.required ? <span className="ml-1 text-[var(--ds-danger)]">*</span> : null}
                        </label>
                        <Badge tone="neutral" className="font-mono font-sans! text-xs">
                          {field.port_type || field.type || "text"}
                        </Badge>
                      </div>
                      {field.description && (
                        <p className="text-xs text-[var(--ds-text-muted)]">{field.description}</p>
                      )}
                      <Input
                        value={params[k] ?? ""}
                        onChange={(e) => setParams((prev) => ({ ...prev, [k]: e.target.value }))}
                        placeholder={field.default ? `Standard: ${String(field.default)}` : `Wert für ${k}`}
                        className="font-mono font-sans! text-xs"
                      />
                    </div>
                  );
                })}
              </div>
            )}

            {extraParamKeys.length > 0 && (
              <div className="space-y-2 border-t border-[var(--ds-border)] pt-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-muted)]">
                  Eigene Übergabeparameter
                </h4>
                {extraParamKeys.map((k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span className="w-40 truncate font-mono font-sans! text-xs font-semibold text-[var(--ds-text-primary)]">
                      {k}
                    </span>
                    <Input
                      value={params[k] ?? ""}
                      onChange={(e) => setParams((prev) => ({ ...prev, [k]: e.target.value }))}
                      className="flex-1 font-mono font-sans! text-xs"
                    />
                    <Button
                      size="xs"
                      variant="ghost"
                      onClick={() =>
                        setParams((prev) => {
                          const next = { ...prev };
                          delete next[k];
                          return next;
                        })
                      }
                    >
                      <Trash2 className="h-3 w-3 text-[var(--ds-danger)]" aria-hidden />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center gap-2 border-t border-[var(--ds-border)] pt-2">
              <Input
                value={customParamKey}
                onChange={(e) => setCustomParamKey(e.target.value)}
                placeholder="Neuer Parameter-Name (z. B. target_lang)"
                className="flex-1 font-mono font-sans! text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={!customParamKey.trim()}
                onClick={() => {
                  const k = customParamKey.trim();
                  if (!k) return;
                  setParams((prev) => ({ ...prev, [k]: prev[k] ?? "" }));
                  setCustomParamKey("");
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                Parameter hinzufügen
              </Button>
            </div>
          </div>
        )}

        {/* Tab 3: Ausführung, HITL & Fehlerbehandlung */}
        {tab === "runtime" && (
          <div className="space-y-3">
            <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
              <input
                type="checkbox"
                checked={requireHitl}
                onChange={(e) => setRequireHitl(e.target.checked)}
                className="mt-0.5"
              />
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                  <ShieldAlert className="h-3.5 w-3.5" aria-hidden />
                  Human-in-the-Loop (HITL) Freigabe erzwingen
                </div>
                <p className="text-xs text-[var(--ds-text-secondary)]">
                  Pausiert den Workflow vor der Ausführung dieser Station und schickt dir eine Freigabe-Rückfrage (UI / Telegram).
                </p>
              </div>
            </label>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Timeout (Sekunden)
                </label>
                <Input
                  type="number"
                  min={10}
                  max={3600}
                  value={timeoutSec}
                  onChange={(e) => setTimeoutSec(Number(e.target.value))}
                  className="font-mono font-sans! text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Max. Wiederholungen
                </label>
                <Input
                  type="number"
                  min={0}
                  max={5}
                  value={retries}
                  onChange={(e) => setRetries(Number(e.target.value))}
                  className="font-mono font-sans! text-xs"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                  Bei Fehler
                </label>
                <select
                  value={onError}
                  onChange={(e) => setOnError(e.target.value as "stop" | "continue")}
                  className="os-input w-full rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                >
                  <option value="stop">Workflow anhalten (Fail-Closed)</option>
                  <option value="continue">Trotzdem fortfahren</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ds-text-secondary)]">
                Output-Variablenname (für nachfolgende Stationen)
              </label>
              <Input
                value={outputVar}
                onChange={(e) => setOutputVar(e.target.value)}
                className="font-mono font-sans! text-xs"
              />
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-[var(--ds-border)] pt-3">
          <Button
            size="sm"
            variant="ghost"
            onClick={() => {
              onDelete(node.id);
              onClose();
            }}
            className="text-[var(--ds-danger)] hover:bg-[var(--ds-bg-subtle)]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Station entfernen
          </Button>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="ghost" onClick={onClose}>
              Abbrechen
            </Button>
            <Button size="sm" variant="primary" onClick={handleSave} data-testid="wf-station-save-btn">
              Übernehmen
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
