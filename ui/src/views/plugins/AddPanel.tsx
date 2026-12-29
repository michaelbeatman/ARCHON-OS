import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Circle, Download, RefreshCw, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { Button, Chip, Fold, Hint, Input, Pane, Select, Tabs } from "@/components/ui";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/cn";
import { ADAPTER_LABELS, themeForCategory, type AexManifestData } from "./arcxTypes";
import { safetyLines } from "./pluginText";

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

const RISK = { green: ["ok", "Geringes Risiko"], yellow: ["warn", "Bitte ansehen"], red: ["bad", "Hohes Risiko"] } as const;

/** Katalog, GitHub-Import und eigenes Plugin. Neu Geholtes startet ausgeschaltet. */
export function AddPanel({ onCreated, onCount }: { onCreated: (newId: string) => void; onCount: (n: number) => void }) {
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
    if (tab === "nexus") {
      void loadNexus(false);
    }
  }, [tab, loadNexus]);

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

  useEffect(() => {
    if (nexusItems.length) onCount(nexusItems.length);
  }, [nexusItems.length, onCount]);

  /** Der Katalog liefert eingeschaltete Manifeste; neu Geholtes bleibt trotzdem aus. */
  const switchOff = async (id: string) => {
    await apiFetch(`/api/aex/${encodeURIComponent(id)}/toggle`, { method: "POST", body: JSON.stringify({ enabled: false }) });
    window.dispatchEvent(new CustomEvent("archon:aex-updated"));
  };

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
      await switchOff(res.id);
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
        body: JSON.stringify({ manifest: { ...inspected.draft_manifest, enabled: false } }),
      });
      setInspected(null);
      setRepoUrl("");
      onCreated(res.id);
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
        enabled: false,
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
    } catch (e) {
      setError(e instanceof Error ? e.message : "Anlegen fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  };

  const draft = inspected?.draft_manifest as unknown as AexManifestData | undefined;
  const steps: ReadonlyArray<[string, string]> = [
    ["Adresse gelesen", "Es wurde nichts ausgeführt"],
    ["Lizenz geprüft", String(inspected?.draft_manifest.license || "unbekannt")],
    ["Rechte erkannt", draft?.adapter ? safetyLines(draft).map((l) => l.text).join(", ") : "Was das Plugin darf"],
    ["Deine Freigabe", "Danach liegt es ausgeschaltet und abgeschottet bereit"],
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Tabs<"nexus" | "github" | "manual">
          items={[
            { id: "nexus", label: "Katalog" },
            { id: "github", label: "Von GitHub" },
            { id: "manual", label: "Selbst anlegen" },
          ]}
          value={tab}
          onChange={(id) => {
            setTab(id);
            setError(null);
          }}
          aria-label="Quelle"
        />
        <span className="ml-auto">
          <Button variant="secondary" onClick={() => void loadNexus(true)} disabled={nexusLoading} title={nexusSource ? `Quelle: ${nexusSource}` : undefined}>
            <RefreshCw className={cn("h-4 w-4", nexusLoading && "animate-spin")} />
            Katalog aktualisieren
          </Button>
        </span>
      </div>
      {error ? <Hint tone="bad">{error}</Hint> : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "nexus" && (
          <div className="space-y-3">
            <Input
              value={nexusQuery}
              onChange={(e) => setNexusQuery(e.target.value)}
              placeholder="Katalog durchsuchen"
              aria-label="Katalog durchsuchen"
              leadingIcon={<Search className="h-3.5 w-3.5" />}
            />
            <p className="text-xs text-[var(--ds-text-muted)]">Freier Katalog: nur Beschreibungen mit Prüfsumme, keine fremden Programme.</p>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
              {filteredNexus.map((ext) => (
                <Pane key={ext.id} className="flex flex-col gap-2 p-3">
                  <div className="flex items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">{ext.name}</span>
                    <span className="text-xs text-[var(--ds-text-muted)]">{ADAPTER_LABELS[ext.adapter_type] ?? ext.adapter_type}</span>
                  </div>
                  <p className="line-clamp-2 text-xs text-[var(--ds-text-muted)]">{ext.description}</p>
                  <div className="flex flex-wrap gap-1">
                    <Chip>{ext.license}</Chip>
                    {ext.safety?.side_effects === "physical_actuation" ? <Chip tone="bad">Bewegt Geräte</Chip> : null}
                    {ext.has_ui_surface ? <Chip tone="warn">Eigene Ansicht</Chip> : null}
                    {ext.community_adapter ? <Chip>Aus der Community</Chip> : null}
                  </div>
                  {ext.has_ui_surface && !ext.installed ? (
                    <label className="flex cursor-pointer items-center gap-2 text-xs">
                      <input type="checkbox" checked={Boolean(surfaceOptIn[ext.id])} onChange={(e) => setSurfaceOptIn((prev) => ({ ...prev, [ext.id]: e.target.checked }))} />
                      Menüpunkt „{ext.ui_surface_label || ext.name}“ einblenden
                    </label>
                  ) : null}
                  <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11.5px] text-[var(--ds-text-muted)]" title={ext.sha256}>
                      Prüfsumme {ext.sha256.slice(0, 10)}…
                    </span>
                    {ext.installed ? (
                      <Chip tone="ok">Installiert</Chip>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => void handleInstallNexus(ext)} disabled={busy}>
                        <Download className="h-3.5 w-3.5" />
                        Installieren
                      </Button>
                    )}
                  </div>
                </Pane>
              ))}
            </div>
          </div>
        )}

        {tab === "github" && (
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
            <Pane className="space-y-4 self-start p-4">
              <h2 className="text-[16px] font-semibold">Plugin von GitHub holen</h2>
              <div className="flex gap-2">
                <span className="min-w-0 flex-1">
                  <Input value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} placeholder="https://github.com/owner/repo" aria-label="GitHub-Adresse" />
                </span>
                <Button variant="primary" onClick={() => void handleInspect()} disabled={busy || !repoUrl.trim()}>
                  <Search className="h-4 w-4" />
                  Prüfen
                </Button>
              </div>
              <ol className="space-y-3">
                {steps.map(([title, sub], i) => {
                  const done = Boolean(inspected) && i < 3;
                  return (
                    <li key={title} className="flex gap-3">
                      {done ? <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" /> : <Circle className="h-5 w-5 shrink-0 text-[var(--ds-border)]" />}
                      <span>
                        <span className="block text-[13px] font-semibold">{title}</span>
                        <span className="block text-xs text-[var(--ds-text-muted)]">{done || i === 3 ? sub : ""}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>
            </Pane>
            {inspected && draft ? (
              <Pane className="space-y-3 self-start p-4">
                <h2 className="text-[16px] font-semibold">{draft.name || inspected.repo}</h2>
                <p className="text-[13px]">{draft.description}</p>
                <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-1 text-[13px]">
                  <dt className="text-[var(--ds-text-muted)]">Bereich</dt>
                  <dd>{themeForCategory(draft.category).label}</dd>
                  <dt className="text-[var(--ds-text-muted)]">Risiko</dt>
                  <dd>
                    <Chip tone={RISK[inspected.risk_level][0]}>{RISK[inspected.risk_level][1]}</Chip>
                  </dd>
                  <dt className="text-[var(--ds-text-muted)]">Prüfsumme</dt>
                  <dd className="truncate" title={inspected.draft_sha256}>
                    {inspected.draft_sha256?.slice(0, 16)}…
                  </dd>
                </dl>
                {inspected.risk_notes?.length ? (
                  <Hint tone="warn" icon={<ShieldAlert className="h-4 w-4" />}>
                    {inspected.risk_notes.map((n) => (
                      <span key={n} className="block">
                        {n}
                      </span>
                    ))}
                  </Hint>
                ) : null}
                <Fold label="Entwurf ansehen">
                  <pre className="max-h-64 overflow-auto rounded-[10px] bg-[var(--ds-bg-subtle)] p-3 text-xs">{JSON.stringify(inspected.draft_manifest, null, 2)}</pre>
                </Fold>
                <Hint icon={<ShieldCheck className="h-4 w-4" />}>Neue Plugins starten ausgeschaltet.</Hint>
                <div className="flex items-center justify-between">
                  <Button variant="ghost" onClick={() => setInspected(null)}>
                    Verwerfen
                  </Button>
                  <Button variant="primary" onClick={() => void handleApproveDraft()} disabled={busy}>
                    <Download className="h-4 w-4" />
                    Installieren
                  </Button>
                </div>
              </Pane>
            ) : null}
          </div>
        )}

          {tab === "manual" && (
            <Pane className="grid grid-cols-1 gap-3 self-start p-4 text-[13px] sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Kurzname (Kennung)</span>
                <Input value={mId} onChange={(e) => setMId(e.target.value)} placeholder="z. B. mein-erp-sync" className="h-8" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Anzeigename</span>
                <Input value={mName} onChange={(e) => setMName(e.target.value)} placeholder="Mein ERP Sync" className="h-8" />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Bereich</span>
                <Select value={mCat} onChange={(e) => setMCat(e.target.value)} className="h-8">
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
                <span className="font-semibold">Art der Verbindung</span>
                <Select value={mAdapter} onChange={(e) => setMAdapter(e.target.value)} className="h-8">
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
                  <Select value={mProtocol} onChange={(e) => setMProtocol(e.target.value)} className="h-8">
                    <option value="rest">REST JSON</option>
                    <option value="jsonrpc">JSON-RPC 2.0 (z. B. Odoo)</option>
                    <option value="graphql">GraphQL</option>
                    <option value="openapi">OpenAPI</option>
                    <option value="webhook">Webhook</option>
                  </Select>
                </label>
              )}
              <label className="flex flex-col gap-1">
                <span className="font-semibold">Was darf es?</span>
                <Select value={mSideEffects} onChange={(e) => setMSideEffects(e.target.value)} className="h-8">
                  <option value="read_only">Nur lesen</option>
                  <option value="write_reversible">Schreiben, umkehrbar</option>
                  <option value="write_irreversible">Unwiderruflich ändern (mit Freigabe)</option>
                  <option value="physical_actuation">Geräte bewegen (Freigabe, Passkey, Simulation)</option>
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
                <Input value={mDesc} onChange={(e) => setMDesc(e.target.value)} placeholder="Was erledigt das Plugin?" className="h-8" />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-semibold">Quell-Adresse (optional, für README-Anzeige)</span>
                <Input value={mRepo} onChange={(e) => setMRepo(e.target.value)} placeholder="https://github.com/..." className="h-8" />
              </label>
              <div className="flex items-center justify-between pt-2 sm:col-span-2">
                <span className="flex items-center gap-1 text-xs text-[var(--ds-text-muted)]">
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Startet ausgeschaltet und läuft abgeschottet.
                </span>
                <Button variant="primary" size="sm" onClick={() => void handleManualCreate()} disabled={busy}>
                  Plugin anlegen
                </Button>
              </div>
            </Pane>
          )}
      </div>
    </div>
  );
}
