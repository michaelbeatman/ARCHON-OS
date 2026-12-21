import { useState } from "react";
import { CheckCircle2, Github, Plus, ShieldAlert, X } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Badge, Button, Input, Select } from "@/components/ui";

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

export function AexCreateImportModal({ open, onClose, onCreated }: AexCreateImportModalProps) {
  const [tab, setTab] = useState<"github" | "manual">("github");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // GitHub Inspect -> Approve
  const [repoUrl, setRepoUrl] = useState("");
  const [inspected, setInspected] = useState<InspectResult | null>(null);

  // Manuelles Plugin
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

  if (!open) return null;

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
        adapter.command = mCommand
          .trim()
          .split(/\s+/)
          .filter(Boolean);
      } else if (mAdapter === "python_module") {
        adapter.module_path = mEndpoint.trim();
      } else if (mAdapter === "wasm") {
        adapter.wasm_path = mEndpoint.trim();
      }

      const manifest = {
        aex_version: "1.1",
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
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-[var(--ds-radius-lg)] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--ds-border)] px-4 py-3">
          <div className="flex items-center gap-2">
            <Plus className="h-4 w-4 text-[var(--ds-accent)]" />
            <h2 className="text-sm font-bold text-[var(--ds-text-primary)]">AEX v1.1 Extension hinzufügen</h2>
          </div>
          <button type="button" onClick={onClose} className="cursor-pointer rounded p-1 text-[var(--ds-text-muted)] hover:text-[var(--ds-text-primary)]">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-2 border-b border-[var(--ds-border)] bg-[var(--ds-bg-subtle)] px-4 py-2">
          <Button variant={tab === "github" ? "primary" : "ghost"} size="xs" onClick={() => setTab("github")}>
            <Github className="h-3.5 w-3.5" />
            GitHub Import (Inspect → Approve)
          </Button>
          <Button variant={tab === "manual" ? "primary" : "ghost"} size="xs" onClick={() => setTab("manual")}>
            <Plus className="h-3.5 w-3.5" />
            Manuelles AEX-Plugin
          </Button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          {error && (
            <div className="rounded border border-rose-400/50 bg-rose-500/10 px-3 py-2 text-rose-600 dark:text-rose-400">
              {error}
            </div>
          )}

          {tab === "github" ? (
            <>
              <p className="text-[var(--ds-text-muted)]">
                Stufe 1 liest das Repository rein passiv (0 Code-Ausführung), prüft Lizenz & Adapter und erstellt einen sicheren <code>sandboxed</code>-Entwurf zur Freigabe.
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
                    <ul className="list-disc space-y-0.5 pl-4 text-[11px] text-amber-700 dark:text-amber-300">
                      {inspected.risk_notes.map((n) => (
                        <li key={n}>{n}</li>
                      ))}
                    </ul>
                  )}
                  <pre className="max-h-56 overflow-auto rounded bg-black/5 p-2 font-mono text-[10px] dark:bg-black/30">
                    {JSON.stringify(inspected.draft_manifest, null, 2)}
                  </pre>
                  <div className="flex items-center justify-between pt-1">
                    <span className="font-mono text-[10px] text-[var(--ds-text-muted)]">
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
          ) : (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">AEX-ID (Slug)</span>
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
                <span className="font-semibold">Adapter-Typ (AEX v1.1)</span>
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
                  <Input value={mCommand} onChange={(e) => setMCommand(e.target.value)} placeholder="z. B. python script.py {{inputs.input}}" className="h-8 text-xs font-mono" />
                ) : (
                  <Input value={mEndpoint} onChange={(e) => setMEndpoint(e.target.value)} placeholder="z. B. http://127.0.0.1:8080/api" className="h-8 text-xs font-mono" />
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
                <span className="flex items-center gap-1 text-[10.5px] text-[var(--ds-text-muted)]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Wird im Trust-Tier <code>sandboxed</code> gespeichert.
                </span>
                <Button variant="primary" size="sm" onClick={() => void handleManualCreate()} disabled={busy}>
                  AEX-Plugin anlegen
                </Button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
