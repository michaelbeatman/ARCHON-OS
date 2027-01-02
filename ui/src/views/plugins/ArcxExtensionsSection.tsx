/**
 * AexExtensionsSection — Einheitliche Archon Extension (ARCX v1.1) Plugin-Zentrale:
 * - Neues Plugin hinzufügen (GitHub „Inspect → Approve“ ODER manuelles Formular)
 * - Alle ARCX-Plugins (inkl. aller Workflow-Bausteine) in einer einheitlichen Liste
 *   mit An/Aus-Toggle, Konfigurieren-Dialog (Einstellungen & Übergabeparameter) und Entfernen.
 */
import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  GitBranch,
  Layers,
  Plus,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Workflow,
  Wrench,
} from "lucide-react";
import { Badge, Button, Card, Input } from "@/components/ui";
import { confirmAction } from "@/components/ui/confirm";
import { cn } from "@/lib/cn";
import { AexConfigDialog } from "./ArcxConfigDialog";
import { VERIFICATION_LABELS, type AexVerificationSpec } from "./arcxTypes";

export interface AexPortSpec {
  type?: string;
  required?: boolean;
  description?: string;
  filename?: string;
  default?: unknown;
}

export interface AexManifestData {
  id: string;
  name?: string;
  version?: string;
  description?: string;
  category?: string;
  enabled?: boolean;
  builtin?: boolean;
  workflow_node_id?: string | null;
  trust_tier?: "sandboxed" | "host_verified";
  expose_as?: string[];
  adapter?: {
    type?: string;
    command?: string[];
    endpoint?: string;
    module_path?: string;
    timeout_sec?: number;
    network?: string;
    omniroute_proxy?: boolean;
  };
  settings?: Record<string, unknown>;
  inputs?: Record<string, AexPortSpec>;
  outputs?: Record<string, AexPortSpec>;
  verification?: AexVerificationSpec;
}

interface AexEntry {
  manifest: AexManifestData;
  sha256: string;
  path: string;
  valid: boolean;
  error?: string;
}

interface InspectResult {
  status: string;
  repo: string;
  repo_url: string;
  default_branch?: string;
  license?: string;
  risk_level: "green" | "yellow" | "red";
  risk_notes: string[];
  draft_manifest: AexManifestData;
}

function slugifyId(raw: string): string {
  return raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function AexExtensionsSection() {
  const [items, setItems] = useState<AexEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [configTarget, setConfigTarget] = useState<AexManifestData | null>(null);

  const [addMode, setAddMode] = useState<"github" | "manual">("github");

  // GitHub Inspect -> Approve State
  const [repoUrl, setRepoUrl] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspectResult, setInspectResult] = useState<InspectResult | null>(null);
  const [draftJson, setDraftJson] = useState("");
  const [approving, setApproving] = useState(false);

  // Manuelles Plugin-Formular State
  const [manualName, setManualName] = useState("");
  const [manualId, setManualId] = useState("");
  const [manualCategory, setManualCategory] = useState("automation");
  const [manualAdapter, setManualAdapter] = useState<"cli" | "mcp" | "http" | "python_module">("cli");
  const [manualCommandOrUrl, setManualCommandOrUrl] = useState("");
  const [manualTrustTier, setManualTrustTier] = useState<"sandboxed" | "host_verified">("sandboxed");
  const [manualExposeWorkflow, setManualExposeWorkflow] = useState(true);
  const [manualExposeTool, setManualExposeTool] = useState(true);
  const [manualOmniroute, setManualOmniroute] = useState(false);
  const [manualDescription, setManualDescription] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadAex = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/aex", { credentials: "same-origin" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ARCX-Plugins konnten nicht geladen werden.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAex();
  }, [loadAex]);

  const handleToggle = async (mf: AexManifestData) => {
    const nextEnabled = mf.enabled === false;
    setBusyId(mf.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/aex/${encodeURIComponent(mf.id)}/toggle`, {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled: nextEnabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setNotice(`Plugin „${mf.name || mf.id}“ ${nextEnabled ? "aktiviert" : "deaktiviert"}.`);
      await loadAex();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Umschalten fehlgeschlagen.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (mf: AexManifestData) => {
    const confirmed = await confirmAction({
      title: `Plugin „${mf.name || mf.id}“ entfernen?`,
      description:
        `Plugin „${mf.name || mf.id}“ (${mf.id}) wirklich dauerhaft entfernen?\nTipp: Über den Schalter oben rechts kannst du es alternativ nur deaktivieren.`,
      confirmLabel: "Entfernen",
      tone: "danger",
    });
    if (!confirmed) return;
    setBusyId(mf.id);
    setActionError(null);
    try {
      const res = await fetch(`/api/aex/${encodeURIComponent(mf.id)}`, {
        method: "DELETE",
        credentials: "same-origin",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setNotice(`Plugin „${mf.name || mf.id}“ wurde entfernt.`);
      await loadAex();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Entfernen fehlgeschlagen.");
    } finally {
      setBusyId(null);
    }
  };

  const handleInspect = async () => {
    const clean = repoUrl.trim();
    if (!clean) return;
    setInspecting(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/aex/inspect-github", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo_url: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setInspectResult(data as InspectResult);
      setDraftJson(JSON.stringify(data.draft_manifest, null, 2));
    } catch (err) {
      setInspectResult(null);
      setDraftJson("");
      setActionError(err instanceof Error ? err.message : "GitHub-Inspect fehlgeschlagen.");
    } finally {
      setInspecting(false);
    }
  };

  const handleApprove = async () => {
    if (!draftJson.trim()) return;
    setApproving(true);
    setActionError(null);
    setNotice(null);
    try {
      const parsed = JSON.parse(draftJson);
      const res = await fetch("/api/aex/approve", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manifest: parsed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setNotice(
        `ARCX „${String(data?.id || parsed?.id || "")}“ gespeichert — sofort als Workflow-Baustein & Agent-Tool verfügbar.`,
      );
      setInspectResult(null);
      setDraftJson("");
      setRepoUrl("");
      await loadAex();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Freigabe fehlgeschlagen.");
    } finally {
      setApproving(false);
    }
  };

  const handleManualCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim();
    const cleanId = slugifyId(manualId || cleanName);
    if (!cleanName || !cleanId) {
      setActionError("Bitte Name und gültige ID angeben.");
      return;
    }
    const exposeAs: string[] = [];
    if (manualExposeWorkflow) exposeAs.push("workflow_node");
    if (manualExposeTool) exposeAs.push("agent_tool");
    if (exposeAs.length === 0) {
      setActionError("Bitte mindestens Workflow-Baustein oder Agent-Tool auswählen.");
      return;
    }

    const cmdOrUrl = manualCommandOrUrl.trim();
    const adapter: Record<string, unknown> = {
      type: manualAdapter,
      timeout_sec: 300,
      network: manualAdapter === "http" ? "allowlist" : "none",
      omniroute_proxy: manualOmniroute,
    };
    if (manualAdapter === "http") {
      adapter.endpoint = cmdOrUrl || "http://127.0.0.1:8080/run";
    } else if (manualAdapter === "python_module") {
      adapter.module_path = cmdOrUrl || cleanId.replace(/-/g, "_");
    } else {
      adapter.command = cmdOrUrl ? cmdOrUrl.split(/\s+/).filter(Boolean) : [cleanId];
    }

    const manifest = {
      aex_version: "1.0",
      id: cleanId,
      name: cleanName,
      version: "1.0.0",
      description: manualDescription.trim() || `${cleanName} (ARCX-Plugin)`,
      category: manualCategory,
      license: "MIT",
      enabled: true,
      builtin: false,
      trust_tier: manualTrustTier,
      expose_as: exposeAs,
      adapter,
      settings: {},
      inputs: {
        input: {
          type: "text",
          required: true,
          description: "Eingabe / Auftrag für den Baustein",
          default: "",
        },
      },
      outputs: {
        result: {
          type: "json",
          description: "Strukturiertes Ergebnis",
        },
      },
    };

    setSavingManual(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/aex/approve", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manifest }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(String(data?.detail || `HTTP ${res.status}`));
      setNotice(
        `Neues Plugin „${cleanName}“ (aex:${cleanId}) angelegt — sofort in Plugins & Workflow Studio verfügbar.`,
      );
      setManualName("");
      setManualId("");
      setManualCommandOrUrl("");
      setManualDescription("");
      await loadAex();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Plugin konnte nicht angelegt werden.");
    } finally {
      setSavingManual(false);
    }
  };

  const activeCount = items.filter((i) => i.valid && i.manifest.enabled !== false).length;

  return (
    <section
      className="space-y-4 rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-4"
      data-testid="aex-extensions-section"
      aria-label="Archon Extensions (ARCX) & Workflow-Bausteine"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-[var(--ds-accent)]" aria-hidden />
            <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--ds-text-primary)]">
              Archon Extensions (ARCX) — Plugins &amp; Workflow-Bausteine
            </h2>
            <Badge tone="neutral" className="font-mono font-sans! text-xs">
              {activeCount} / {items.length} aktiv
            </Badge>
          </div>
          <p className="text-xs text-[var(--ds-text-muted)]">
            Alle Bausteine einheitlich steuern: ein-/ausschalten, Einstellungen &amp; Übergabeparameter konfigurieren, neue Tools anlegen oder aus GitHub importieren.
          </p>
        </div>
        <Button
          size="xs"
          variant="ghost"
          onClick={() => void loadAex()}
          disabled={loading}
          data-testid="aex-refresh-btn"
        >
          <RefreshCw className={cn("h-3 w-3", loading && "animate-spin")} aria-hidden />
          Neu laden
        </Button>
      </div>

      {/* Neues Plugin hinzufügen (GitHub Import ODER Manuelles Formular) */}
      <Card className="space-y-3 p-3.5" data-testid="aex-add-plugin-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Plugin-Eingabemodus">
            <button
              type="button"
              role="tab"
              aria-selected={addMode === "github"}
              data-testid="aex-tab-github"
              onClick={() => {
                setAddMode("github");
                setActionError(null);
              }}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition",
                addMode === "github"
                  ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)] hover:border-[var(--ds-border-strong)]",
              )}
            >
              <GitBranch className="h-3 w-3" aria-hidden />
              Aus GitHub importieren
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={addMode === "manual"}
              data-testid="aex-tab-manual"
              onClick={() => {
                setAddMode("manual");
                setActionError(null);
              }}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition",
                addMode === "manual"
                  ? "border-[var(--ds-accent)] bg-[var(--accent-soft)] text-[var(--ds-accent)]"
                  : "border-[var(--ds-border)] bg-[var(--ds-bg-surface)] text-[var(--ds-text-secondary)] hover:border-[var(--ds-border-strong)]",
              )}
            >
              <Plus className="h-3 w-3" aria-hidden />
              Neues Plugin anlegen
            </button>
          </div>
          <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
            plugins/arcx/&lt;id&gt;/aex.json
          </span>
        </div>

        {actionError && (
          <div
            role="alert"
            data-testid="aex-action-error"
            className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
          >
            {actionError}
          </div>
        )}
        {notice && (
          <div
            role="status"
            data-testid="aex-action-notice"
            className="flex items-center justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-xs text-[var(--ds-success)] dark:text-[var(--ds-success)]"
          >
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
              {notice}
            </span>
            <button type="button" onClick={() => setNotice(null)} className="cursor-pointer opacity-70 hover:opacity-100" aria-label="Schließen">
              ✕
            </button>
          </div>
        )}

        {addMode === "github" ? (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="https://github.com/owner/repo"
                aria-label="GitHub Repository URL für ARCX-Import"
                data-testid="aex-github-url-input"
                className="min-w-[240px] flex-1 font-mono font-sans! text-xs"
              />
              <Button
                size="sm"
                variant="secondary"
                disabled={inspecting || !repoUrl.trim()}
                onClick={() => void handleInspect()}
                data-testid="aex-inspect-btn"
              >
                {inspecting ? "Prüfe Repo …" : "Inspect (rein lesend)"}
              </Button>
            </div>

            {inspectResult && (
              <div
                className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3"
                data-testid="aex-inspect-preview"
              >
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge
                    tone={
                      inspectResult.risk_level === "green"
                        ? "success"
                        : inspectResult.risk_level === "yellow"
                          ? "warning"
                          : "danger"
                    }
                  >
                    Risiko: {inspectResult.risk_level.toUpperCase()}
                  </Badge>
                  <span className="font-mono font-sans! font-semibold text-[var(--ds-text-primary)]">
                    {inspectResult.repo}
                  </span>
                  <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                    Lizenz: {inspectResult.license || "UNKNOWN"} · Branch: {inspectResult.default_branch || "main"}
                  </span>
                </div>

                {inspectResult.risk_notes?.length > 0 && (
                  <ul className="list-disc space-y-0.5 pl-4 text-xs text-[var(--ds-text-secondary)]">
                    {inspectResult.risk_notes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                )}

                <div className="space-y-1">
                  <label htmlFor="aex-draft-json" className="block font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                    aex.json Entwurf (vor Freigabe anpassbar):
                  </label>
                  <textarea
                    id="aex-draft-json"
                    data-testid="aex-draft-json-textarea"
                    value={draftJson}
                    onChange={(e) => setDraftJson(e.target.value)}
                    rows={10}
                    className="w-full rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] p-2 font-mono font-sans! text-xs text-[var(--ds-text-primary)] focus:border-[var(--ds-accent)] focus:outline-none"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setInspectResult(null);
                      setDraftJson("");
                    }}
                  >
                    Abbrechen
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={approving}
                    onClick={() => void handleApprove()}
                    data-testid="aex-approve-btn"
                  >
                    {approving ? "Speichere …" : "Freigeben & Installieren (Approve)"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <form onSubmit={(e) => void handleManualCreate(e)} className="space-y-3" data-testid="aex-manual-form">
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-4">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Plugin-Name *</label>
                <Input
                  value={manualName}
                  onChange={(e) => {
                    setManualName(e.target.value);
                    if (!manualId) setManualId(slugifyId(e.target.value));
                  }}
                  placeholder="z. B. Mein Video-Tool"
                  data-testid="aex-manual-name"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">ID (Slug) *</label>
                <Input
                  value={manualId}
                  onChange={(e) => setManualId(slugifyId(e.target.value))}
                  placeholder="z. B. mein-video-tool"
                  className="font-mono font-sans! text-xs"
                  data-testid="aex-manual-id"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Adapter-Typ</label>
                <select
                  value={manualAdapter}
                  onChange={(e) => setManualAdapter(e.target.value as "cli" | "mcp" | "http" | "python_module")}
                  data-testid="aex-manual-adapter"
                  className="os-input w-full rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2.5 py-1.5 text-xs text-[var(--ds-text-primary)]"
                >
                  <option value="cli">CLI-Tool / Externer Agent</option>
                  <option value="mcp">MCP-Server</option>
                  <option value="http">HTTP-Webhook / API</option>
                  <option value="python_module">Python-Modul</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Kategorie &amp; Trust-Tier</label>
                <div className="flex gap-1.5">
                  <select
                    value={manualCategory}
                    onChange={(e) => setManualCategory(e.target.value)}
                    className="os-input w-1/2 rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1.5 text-xs text-[var(--ds-text-primary)]"
                  >
                    <option value="automation">automation</option>
                    <option value="coding">coding</option>
                    <option value="media">media</option>
                    <option value="research">research</option>
                    <option value="security">security</option>
                  </select>
                  <select
                    value={manualTrustTier}
                    onChange={(e) => setManualTrustTier(e.target.value as "sandboxed" | "host_verified")}
                    className="os-input w-1/2 rounded-[10px] shadow-[var(--ds-shadow-inset)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1.5 text-xs text-[var(--ds-text-primary)]"
                  >
                    <option value="sandboxed">sandboxed</option>
                    <option value="host_verified">host_verified</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid gap-2.5 md:grid-cols-2">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">
                  {manualAdapter === "http"
                    ? "Ziel-URL"
                    : manualAdapter === "python_module"
                      ? "Python-Modulpfad"
                      : "Startbefehl (ohne -y/--yes oder Shell-Metazeichen)"}
                </label>
                <Input
                  value={manualCommandOrUrl}
                  onChange={(e) => setManualCommandOrUrl(e.target.value)}
                  placeholder={
                    manualAdapter === "http"
                      ? "http://127.0.0.1:8080/api/run"
                      : manualAdapter === "python_module"
                        ? "backend.my_custom_tool"
                        : "z. B. opencode run {{inputs.input}}"
                  }
                  className="font-mono font-sans! text-xs"
                  data-testid="aex-manual-command"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-[var(--ds-text-secondary)]">Kurzbeschreibung</label>
                <Input
                  value={manualDescription}
                  onChange={(e) => setManualDescription(e.target.value)}
                  placeholder="Was macht dieser Baustein?"
                  data-testid="aex-manual-description"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ds-text-secondary)]">
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={manualExposeWorkflow} onChange={(e) => setManualExposeWorkflow(e.target.checked)} />
                  Als Workflow-Baustein
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={manualExposeTool} onChange={(e) => setManualExposeTool(e.target.checked)} />
                  Als Agent-Tool
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                  <input type="checkbox" checked={manualOmniroute} onChange={(e) => setManualOmniroute(e.target.checked)} />
                  Über OmniRoute-Proxy routen
                </label>
              </div>
              <Button
                type="submit"
                size="sm"
                variant="primary"
                disabled={savingManual || !manualName.trim()}
                data-testid="aex-manual-submit-btn"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden />
                {savingManual ? "Speichere …" : "Plugin anlegen & aktivieren"}
              </Button>
            </div>
          </form>
        )}
      </Card>

      {/* Einheitliche Liste aller ARCX-Plugins */}
      {error ? (
        <div
          role="alert"
          className="rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]"
        >
          ARCX-Fehler: {error}
        </div>
      ) : loading && items.length === 0 ? (
        <p className="py-3 text-center font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
          Lade ARCX-Plugins …
        </p>
      ) : items.length === 0 ? (
        <p className="py-2 text-xs text-[var(--ds-text-muted)]">
          Keine ARCX-Plugins vorhanden. Lege oben ein neues Plugin an oder importiere ein GitHub-Repo.
        </p>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" data-testid="aex-cards-grid">
          {items.map((entry) => {
            const mf = entry.manifest;
            const enabled = mf.enabled !== false;
            const busy = busyId === mf.id;
            const inCount = Object.keys(mf.inputs || {}).length;
            const outCount = Object.keys(mf.outputs || {}).length;
            const settingsCount = Object.keys(mf.settings || {}).length;
            const isHost = mf.trust_tier === "host_verified";
            return (
              <Card
                key={mf.id}
                className={cn("flex flex-col gap-2 p-3.5 transition-opacity", !enabled && "opacity-60")}
                data-testid={`aex-card-${mf.id}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[var(--ds-text-primary)]">
                      {mf.name || mf.id}
                    </div>
                    <div className="truncate font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      {mf.workflow_node_id ? `${mf.workflow_node_id} · ` : ""}aex:{mf.id} · {mf.category || "automation"}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !entry.valid}
                    onClick={() => void handleToggle(mf)}
                    aria-label={`Plugin ${mf.name || mf.id} ${enabled ? "deaktivieren" : "aktivieren"}`}
                    aria-pressed={enabled}
                    data-testid={`aex-toggle-${mf.id}`}
                    className={cn(
                      "relative h-4 w-8 shrink-0 rounded-full transition-colors",
                      enabled ? "bg-emerald-600" : "bg-[var(--ds-bg-subtle)] dark:bg-slate-600",
                      busy ? "cursor-default opacity-50" : "cursor-pointer",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-[var(--ds-bg-surface)] transition-transform",
                        enabled ? "translate-x-4" : "translate-x-0",
                      )}
                    />
                  </button>
                </div>

                {!entry.valid ? (
                  <p className="font-mono font-sans! text-xs text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
                    Ungültiges Manifest: {entry.error}
                  </p>
                ) : (
                  <>
                    {mf.description && (
                      <p className="line-clamp-2 text-xs leading-snug text-[var(--ds-text-secondary)]">
                        {mf.description}
                      </p>
                    )}

                    {mf.verification?.state && (
                      <p
                        className={cn(
                          "text-xs leading-snug",
                          mf.verification.state === "broken" ? "text-[var(--ds-danger)]" : "text-[var(--ds-text-muted)]",
                        )}
                      >
                        <span className="font-medium">{VERIFICATION_LABELS[mf.verification.state]}</span>
                        {mf.verification.needs && ` Braucht: ${mf.verification.needs}.`}
                        {mf.verification.note && ` ${mf.verification.note}`}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 text-xs">
                      <Badge tone={isHost ? "warning" : "success"} className="text-xs">
                        {isHost ? (
                          <span className="inline-flex items-center gap-1">
                            <ShieldAlert className="h-2.5 w-2.5" aria-hidden />
                            host_verified
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            <ShieldCheck className="h-2.5 w-2.5" aria-hidden />
                            sandboxed
                          </span>
                        )}
                      </Badge>
                      <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 font-mono font-sans! text-[var(--ds-text-secondary)]">
                        <Terminal className="h-2.5 w-2.5" aria-hidden />
                        {mf.adapter?.type || "cli"}
                      </span>
                      {mf.expose_as?.includes("workflow_node") && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-[var(--ds-text-secondary)]">
                          <Workflow className="h-2.5 w-2.5 text-[var(--ds-accent)]" aria-hidden />
                          Workflow
                        </span>
                      )}
                      {mf.expose_as?.includes("agent_tool") && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-2 py-0.5 text-[var(--ds-text-secondary)]">
                          <Wrench className="h-2.5 w-2.5 text-[var(--ds-accent)]" aria-hidden />
                          {mf.adapter?.type === "core_hook" ? "Tool" : "Tool (Agenten: noch nicht angeschlossen)"}
                        </span>
                      )}
                      {mf.adapter?.omniroute_proxy && (
                        <Badge tone="neutral" className="font-mono font-sans! text-xs">
                          OmniRoute
                        </Badge>
                      )}
                    </div>

                    <div className="mt-auto flex items-center gap-1.5 border-t border-[var(--ds-border)]/60 pt-2 text-xs">
                      <span className="font-mono font-sans! text-[var(--ds-text-muted)]">
                        {settingsCount} Opt · {inCount} In · {outCount} Out
                      </span>
                      <span className="ml-auto flex items-center gap-1">
                        <Button
                          size="xs"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => setConfigTarget(mf)}
                          data-testid={`aex-config-btn-${mf.id}`}
                        >
                          <Settings2 className="h-3 w-3" aria-hidden />
                          Konfigurieren
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          disabled={busy}
                          onClick={() => void handleDelete(mf)}
                          aria-label={`Plugin ${mf.name || mf.id} entfernen`}
                          data-testid={`aex-delete-btn-${mf.id}`}
                        >
                          <Trash2 className="h-3 w-3 text-[var(--ds-danger)]" aria-hidden />
                        </Button>
                      </span>
                    </div>
                  </>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <AexConfigDialog
        manifest={configTarget}
        onClose={() => setConfigTarget(null)}
        onSaved={() => {
          setNotice("Plugin-Konfiguration gespeichert.");
          void loadAex();
        }}
      />
    </section>
  );
}
