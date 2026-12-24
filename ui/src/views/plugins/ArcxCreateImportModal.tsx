import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Github, Globe, Plus, RefreshCw, Search, ShieldAlert, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Input, Select } from "@/components/ui";
import { ADAPTER_LABELS } from "./arcxTypes";

export interface AexCreateImportModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (newId: string) => void;
}

interface InspectResult {
  repo: string;
  risk_level: "green" | "yellow" | "red";
  risk_notes: string[];
  draft_manifest: Record<string, unknown>;
  draft_sha256: string;
}

interface NexusEntry {
  id: string;
  name: string;
  version: string;
  description: string;
  category: string;
  license: string;
  adapter_type: string;
  protocol?: string;
  trust_tier: string;
  safety?: { side_effects?: string; require_hitl?: boolean; require_passkey?: boolean };
  ui?: { icon?: string };
  sha256: string;
  installed: boolean;
  community_adapter?: boolean;
  has_ui_surface?: boolean;
  ui_surface_slot?: string;
  ui_surface_label?: string;
}

export function AexCreateImportModal({ open, onClose, onCreated }: AexCreateImportModalProps) {
  const [tab, setTab] = useState<"nexus" | "github" | "manual">("nexus");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Tab 1: ARCHON-NEXUS Katalog
  const [nexusItems, setNexusItems] = useState<NexusEntry[]>([]);
  const [nexusQuery, setNexusQuery] = useState("");
  const [nexusLoading, setNexusLoading] = useState(false);
  const [nexusSource, setNexusSource] = useState("");
  const [surfaceOptIn, setSurfaceOptIn] = useState<Record<string, boolean>>({});

  // Tab 2: GitHub Inspect -> Approve
  const [repoUrl, setRepoUrl] = useState("");
  const [inspected, setInspected] = useState<InspectResult | null>(null);

  // Tab 3: Manuelles ARCX-Plugin
  const [mId, setMId] = useState("");
  const [mName, setMName] = useState("");
  const [mCat, setMCat] = useState("automation");
  const [mDesc, setMDesc] = useState("");
  const [mAdapter, setMAdapter] = useState("http");
  const [mProtocol, setMProtocol] = useState("rest");
  const [mEndpoint, setMEndpoint] = useState("");
  const [mCommand, setMCommand] = useState("");
  const [mSideEffects, setMSideEffects] = useState("read_only");
  const [mRepo, setMRepo] = useState("");

  const loadNexus = useCallback(async (remote = false) => {
    setNexusLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ extensions?: NexusEntry[]; source?: string }>(
        `/api/arcx/nexus/catalog${remote ? "?remote=true" : ""}`,
      );
      setNexusItems(Array.isArray(res.extensions) ? res.extensions : []);
      setNexusSource(res.source || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "ARCHON-NEXUS Katalog konnte nicht geladen werden.");
    } finally {
      setNexusLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open && tab === "nexus") {
      void loadNexus(false);
    }
  }, [open, tab, loadNexus]);

  const filteredNexus = useMemo(() => {
    const q = nexusQuery.trim().toLowerCase();
    if (!q) return nexusItems;
    return nexusItems.filter((e) =>
      [e.id, e.name, e.description, e.category, e.adapter_type, e.license]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q),
    );
  }, [nexusItems, nexusQuery]);

  if (!open) return null;

  const handleInstallNexus = async (ext: NexusEntry) => {
    setBusy(true);
    setError(null);
    try {
      const enableSurface = Boolean(ext.has_ui_surface && surfaceOptIn[ext.id]);
      const res = await apiFetch<{ id: string }>("/api/arcx/nexus/install", {
        method: "POST",
        body: JSON.stringify({
          extension_id: ext.id,
          enable_ui_surface: enableSurface,
          ui_surface_slot: enableSurface ? (ext.ui_surface_slot || "sidebar") : undefined,
        }),
      });
      window.dispatchEvent(new CustomEvent("archon:aex-updated"));
      onCreated(res.id);
      await loadNexus(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Installation aus ARCHON-NEXUS fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleInspect = async () => {
    if (!repoUrl.trim()) return;
    setBusy(true);
    setError(null);
    setInspected(null);
    try {
      const res = await apiFetch<InspectResult>("/api/aex/inspect-github", {
        method: "POST",
        body: JSON.stringify({ repo_url: repoUrl.trim() }),
      });
      setInspected(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "GitHub-Analyse fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleApproveDraft = async () => {
    if (!inspected) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ id: string }>("/api/aex/approve", {
        method: "POST",
        body: JSON.stringify({ manifest: inspected.draft_manifest }),
      });
      setInspected(null);
      setRepoUrl("");
      onCreated(res.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Freigabe fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const handleManualCreate = async () => {
    const cleanId = mId.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
    if (!cleanId || !mName.trim()) {
      setError("Bitte ID und Name ausfüllen.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const adapter: Record<string, unknown> = {
        type: mAdapter,
        protocol: mAdapter === "http" ? mProtocol : mAdapter === "ros2" ? "rosbridge" : mAdapter === "mqtt" ? "mqtt311" : "",
        timeout_sec: 120,
        network: mAdapter === "cli" || mAdapter === "wasm" ? "none" : "local",
      };
      if (["http", "a2a", "mqtt", "ros2"].includes(mAdapter)) {
        adapter.endpoint = mEndpoint.trim();
      } else if (mAdapter === "cli") {
        adapter.command = mCommand.trim().split(/\s+/).filter(Boolean);
      } else if (mAdapter === "python_module") {
        adapter.module_path = mEndpoint.trim();
      } else if (mAdapter === "wasm") {
        adapter.wasm_path = mEndpoint.trim();
      }

      const manifest = {
        aex_version: "1.1",
        arcx_version: "1.1",
        id: cleanId,
        name: mName.trim(),
        version: "1.0.0",
        description: mDesc.trim(),
        category: mCat,
        enabled: true,
        trust_tier: "sandboxed",
        expose_as: ["workflow_node", "agent_tool"],
        adapter,
        safety: { side_effects: mSideEffects, dry_run_supported: true },
        inputs: { input: { type: "text", required: false, description: "Eingabe-Parameter" } },
        outputs: { result: { type: "json", filename: "result.json" } },
        source: { repo_url: mRepo.trim() },
      };

      const res = await apiFetch<{ id: string }>("/api/aex/approve", {
        method: "POST",
        body: JSON.stringify({ manifest }),
      });
      onCreated(res.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Anlegen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[1px]">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--ds-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Globe className="h-4 w-4 text-[var(--ds-accent)]" />
            <h2 className="text-sm font-bold text-[var(--ds-text-primary)]">ARCHON-NEXUS &amp; ARCX v1.1 Extension hinzufügen</h2>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-4 py-2">
          <Button variant={tab === "nexus" ? "primary" : "ghost"} size="xs" onClick={() => setTab("nexus")}>
            <Globe className="h-3.5 w-3.5" />
            ARCHON-NEXUS Katalog ({nexusItems.length})
          </Button>
          <Button variant={tab === "github" ? "primary" : "ghost"} size="xs" onClick={() => setTab("github")}>
            <Github className="h-3.5 w-3.5" />
            GitHub Import (Inspect → Approve)
          </Button>
          <Button variant={tab === "manual" ? "primary" : "ghost"} size="xs" onClick={() => setTab("manual")}>
            <Plus className="h-3.5 w-3.5" />
            Manuelles ARCX-Plugin
          </Button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {error && (
            <div className="rounded border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-3 py-2 text-[var(--ds-danger)] dark:text-[var(--ds-danger)]">
              {error}
            </div>
          )}

          {tab === "nexus" && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ds-text-muted)]" />
                  <Input
                    value={nexusQuery}
                    onChange={(e) => setNexusQuery(e.target.value)}
                    placeholder="ARCHON-NEXUS durchsuchen (ERP, OCR, ROS 2, MQTT, Media…)"
                    className="h-8 pl-8 text-xs"
                  />
                </div>
                <Button variant="secondary" size="xs" onClick={() => void loadNexus(true)} disabled={nexusLoading}>
                  <RefreshCw className={`h-3 w-3 ${nexusLoading ? "animate-spin" : ""}`} />
                  GitHub Live-Sync
                </Button>
              </div>
              <p className="text-xs text-[var(--ds-text-muted)]">
                Offener, kostenloser Community-Katalog (nur Manifeste &amp; SHA-256-Prüfsummen, keine Dritt-Binaries). Quelle: <code>{nexusSource || "lokal"}</code>
              </p>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {filteredNexus.map((ext) => (
                  <div
                    key={ext.id}
                    className="flex flex-col justify-between gap-2 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)]/40 p-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-bold text-[var(--ds-text-primary)]">
                          <span>{ext.ui?.icon || "🧩"}</span>
                          <span className="truncate">{ext.name}</span>
                        </span>
                        <Badge tone="neutral">{ADAPTER_LABELS[ext.adapter_type] ?? ext.adapter_type}</Badge>
                      </div>
                      <p className="line-clamp-2 text-xs text-[var(--ds-text-muted)]">{ext.description}</p>
                      <div className="flex flex-wrap gap-1 pt-0.5 text-xs">
                        <Badge tone="neutral">{ext.license}</Badge>
                        {ext.safety?.side_effects === "physical_actuation" && <Badge tone="danger">PHY-Gate</Badge>}
                        {ext.has_ui_surface && <Badge tone="warning">Eigene Ansicht</Badge>}
                        {ext.community_adapter && <Badge tone="info">Community Adapter</Badge>}
                      </div>
                      {ext.has_ui_surface && !ext.installed && (
                        <label className="mt-1.5 flex cursor-pointer items-center gap-1.5 rounded border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-2 py-1 text-xs text-[var(--ds-text-primary)]">
                          <input
                            type="checkbox"
                            checked={Boolean(surfaceOptIn[ext.id])}
                            onChange={(e) => setSurfaceOptIn((prev) => ({ ...prev, [ext.id]: e.target.checked }))}
                          />
                          <span>
                            Menüpunkt „{ext.ui_surface_label || ext.name}“ direkt einblenden (Opt-In)
                          </span>
                        </label>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t border-[var(--ds-border)] pt-2">
                      <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                        SHA: {ext.sha256.slice(0, 12)}…
                      </span>
                      {ext.installed ? (
                        <Badge tone="success">✓ Installiert</Badge>
                      ) : (
                        <Button variant="primary" size="xs" onClick={() => void handleInstallNexus(ext)} disabled={busy}>
                          <Download className="h-3 w-3" />
                          Installieren
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {tab === "github" && (
            <>
              <p className="text-[var(--ds-text-muted)]">
                Stufe 1 liest das Repository rein passiv (0 Code-Ausführung), prüft Lizenz &amp; Adapter und erstellt einen sicheren <code>sandboxed</code>-ARCX-Entwurf zur Freigabe.
              </p>
              <div className="flex gap-2">
                <Input
                  value={repoUrl}
                  onChange={(e) => setRepoUrl(e.target.value)}
                  placeholder="https://github.com/owner/repo"
                  className="h-9 flex-1 text-xs"
                />
                <Button variant="primary" size="sm" onClick={() => void handleInspect()} disabled={busy || !repoUrl.trim()}>
                  Inspect
                </Button>
              </div>

              {inspected && (
                <div className="space-y-2.5 rounded-[var(--ds-radius-md)] border border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] p-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[var(--ds-text-primary)]">{inspected.repo}</span>
                    <Badge tone={inspected.risk_level === "green" ? "success" : inspected.risk_level === "yellow" ? "warning" : "danger"}>
                      Risiko: {inspected.risk_level.toUpperCase()}
                    </Badge>
                  </div>
                  {inspected.risk_notes.length > 0 && (
                    <ul className="list-disc space-y-0.5 pl-4 text-xs text-[var(--ds-warning)] dark:text-[var(--ds-warning)]">
                      {inspected.risk_notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  )}
                  <pre className="max-h-56 overflow-auto rounded bg-black/5 p-2 font-mono font-sans! text-xs dark:bg-black/30">
                    {JSON.stringify(inspected.draft_manifest, null, 2)}
                  </pre>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono font-sans! text-xs text-[var(--ds-text-muted)]">
                      SHA-256: {inspected.draft_sha256.slice(0, 16)}…
                    </span>
                    <Button variant="primary" size="sm" onClick={() => void handleApproveDraft()} disabled={busy}>
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Approve &amp; Installieren
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}

          {tab === "manual" && (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">ARCX-ID (Slug)</span>
                <Input value={mId} onChange={(e) => setMId(e.target.value)} placeholder="z. B. mein-erp-sync" className="h-8 text-xs" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Anzeigename</span>
                <Input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Mein ERP Sync" className="h-8 text-xs" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Thema / Kategorie</span>
                <Select value={mCat} onChange={(e) => setMCat(e.target.value)} className="h-8 text-xs">
                  <option value="erp">Konnektivität &amp; ERP</option>
                  <option value="media">Media &amp; Audio</option>
                  <option value="knowledge">Wissen &amp; OCR</option>
                  <option value="coding">Coding &amp; Automation</option>
                  <option value="research">Research &amp; Daten</option>
                  <option value="finance">Finanzen</option>
                  <option value="robotics">Robotik (ROS 2)</option>
                  <option value="iot">IoT (MQTT)</option>
                </Select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Adapter-Typ (ARCX v1.1)</span>
                <Select value={mAdapter} onChange={(e) => setMAdapter(e.target.value)} className="h-8 text-xs">
                  <option value="http">HTTP / REST / JSON-RPC / GraphQL</option>
                  <option value="cli">CLI / Lokales Programm</option>
                  <option value="mcp">MCP Server Tool</option>
                  <option value="python_module">Python Modul</option>
                  <option value="wasm">WASM Sandbox (M115)</option>
                  <option value="a2a">A2A Peer-Agent (M120)</option>
                  <option value="mqtt">MQTT IoT-Broker</option>
                  <option value="ros2">ROS 2 Robotik (rosbridge)</option>
                </Select>
              </label>
              {mAdapter === "http" && (
                <label className="flex flex-col gap-1">
                  <span className="font-semibold">HTTP-Protokoll</span>
                  <Select value={mProtocol} onChange={(e) => setMProtocol(e.target.value)} className="h-8 text-xs">
                    <option value="rest">REST JSON</option>
                    <option value="jsonrpc">JSON-RPC 2.0 (z. B. Odoo)</option>
                    <option value="graphql">GraphQL</option>
                    <option value="openapi">OpenAPI</option>
                    <option value="webhook">Webhook</option>
                  </Select>
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Sicherheitsklasse (Safety)</span>
                <Select value={mSideEffects} onChange={(e) => setMSideEffects(e.target.value)} className="h-8 text-xs">
                  <option value="read_only">read_only (Lesend)</option>
                  <option value="write_reversible">write_reversible (Schreibend, umkehrbar)</option>
                  <option value="write_irreversible">write_irreversible (HITL Pflicht)</option>
                  <option value="physical_actuation">physical_actuation (Robotik: HITL + Passkey + Sim)</option>
                </Select>
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">
                  {mAdapter === "cli"
                    ? "CLI-Befehl (mit Leerzeichen getrennt)"
                    : mAdapter === "python_module"
                      ? "Python-Modulpfad (backend.* oder plugins.*)"
                      : mAdapter === "wasm"
                        ? "Pfad zur .wasm-Datei"
                        : "Endpoint-URL (http://, mqtt:// oder ws://)"}
                </span>
                {mAdapter === "cli" ? (
                  <Input value={mCommand} onChange={(e) => setMCommand(e.target.value)} placeholder="z. B. python script.py {{inputs.input}}" className="h-8 text-xs font-mono font-sans!" />
                ) : (
                  <Input value={mEndpoint} onChange={(e) => setMEndpoint(e.target.value)} placeholder="z. B. http://127.0.0.1:8080/api" className="h-8 text-xs font-mono font-sans!" />
                )}
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">Beschreibung</span>
                <Input value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Was erledigt diese Extension?" className="h-8 text-xs" />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">GitHub / Quell-URL (optional, für README-Anzeige)</span>
                <Input value={mRepo} onChange={(e) => setMRepo(e.target.value)} placeholder="https://github.com/..." className="h-8 text-xs" />
              </label>
              <div className="flex items-center justify-between pt-2 sm:col-span-2">
                <span className="flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Wird im Trust-Tier <code>sandboxed</code> gespeichert.
                </span>
                <Button variant="primary" size="sm" onClick={() => void handleManualCreate()} disabled={busy}>
                  ARCX-Plugin anlegen
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
