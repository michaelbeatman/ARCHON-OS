/**
 * 1:1 Visueller Workflow-Matrix-Canvas-Editor in React.
 *
 * Entspricht dem Classic Workflow Studio (`static/js/workflow_templates_studio.js`):
 * - Top-Toolbar: Verknüpfen, Auto-Layout, + Neu, Öffnen (Vorlagen-Picker), Speichern,
 *   Name/Kurzbeschreibung und lila Play-Button zum direkten Starten.
 * - Zentraler 20px-Punktraster-Canvas mit Drag-&-Drop aus der unteren 7-Kategorien-Palette,
 *   Pointer-Drag-&-Drop der Stationen (`216 × 88 px`) und geschwungenen SVG-Bézier-Edges.
 * - Rechtes Ablaufplan-/Stations-Inspektor-Panel.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, FolderOpen, GitBranch, LayoutGrid, Play, Plus, Save, Settings } from "lucide-react";
import type { WorkflowTemplate } from "./contracts";
import {
  WorkflowCanvasPalette,
  type NodePluginEntry,
  type PaletteItem,
} from "./WorkflowCanvasPalette";
import {
  WorkflowInspectorPanel,
  type MatrixEdge,
  type MatrixNode,
} from "./WorkflowInspectorPanel";
import { WorkflowPresetBrowserModal } from "./WorkflowPresetBrowserModal";
import { WorkflowStationConfigModal } from "./WorkflowStationConfigModal";

const GRID = 20;
const NODE_W = 216;
const NODE_H = 88;
const DRAFT_STORAGE_KEY = "archon_wf_matrix_draft_v1";
const snap = (v: number) => Math.max(20, Math.round(v / GRID) * GRID);

function loadSavedDraft(): {
  id: string;
  title: string;
  description: string;
  nodes: MatrixNode[];
  edges: MatrixEdge[];
  dirty: boolean;
} | null {
  try {
    const raw = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.edges)) {
      return {
        id: String(parsed.id || `wf_${Date.now().toString(36)}`),
        title: String(parsed.title || "Neuer Workflow"),
        description: String(parsed.description || ""),
        nodes: parsed.nodes as MatrixNode[],
        edges: parsed.edges as MatrixEdge[],
        dirty: Boolean(parsed.dirty),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function templateToMatrix(tpl: WorkflowTemplate | null): {
  id: string;
  title: string;
  description: string;
  nodes: MatrixNode[];
  edges: MatrixEdge[];
  builtin: boolean;
} {
  if (!tpl) {
    return {
      id: `wf_${Date.now().toString(36)}`,
      title: "Neuer Workflow",
      description: "",
      nodes: [],
      edges: [],
      builtin: false,
    };
  }
  const rawNodes = Array.isArray(tpl.nodes) ? tpl.nodes : [];
  const nodes: MatrixNode[] = rawNodes.map((n, idx) => {
    const pos = n.position;
    let x = 60 + (idx % 4) * (NODE_W + 44);
    let y = 60 + Math.floor(idx / 4) * (NODE_H + 52);
    if (Array.isArray(pos) && pos.length >= 2) {
      x = Number(pos[0]) || x;
      y = Number(pos[1]) || y;
    } else if (pos && typeof pos === "object") {
      x = Number((pos as { x?: number }).x) || x;
      y = Number((pos as { y?: number }).y) || y;
    } else if (typeof (n as { x?: number }).x === "number") {
      x = Number((n as { x?: number }).x);
      y = Number((n as { y?: number }).y) || y;
    }
    return {
      id: String(n.id || `node_${idx + 1}`),
      title: String(n.title || n.id || `Station ${idx + 1}`),
      type: String(n.type || "agent"),
      agent_id: String(n.agent_id || "default"),
      prompt: String(n.prompt || ""),
      tool_preset: String(n.tool_preset || "research"),
      require_hitl: Boolean(n.require_hitl || n.type === "gate"),
      model_override: n.model ? String(n.model) : undefined,
      timeout_sec: n.timeout_sec ? Number(n.timeout_sec) : undefined,
      retries: n.max_retries ? Number(n.max_retries) : undefined,
      params: n.plugin_params as MatrixNode["params"],
      x: snap(x),
      y: snap(y),
    };
  });

  const edges: MatrixEdge[] = [];
  const rawEdges = Array.isArray(tpl.edges) ? tpl.edges : [];
  for (const e of rawEdges) {
    const from = String((e as { from?: string }).from || "");
    const to = String((e as { to?: string }).to || "");
    if (from && to && !edges.some((x) => x.from === from && x.to === to)) {
      edges.push({
        from,
        to,
        condition: ((e as { condition?: string }).condition as MatrixEdge["condition"]) || "on_success",
      });
    }
  }
  for (const n of rawNodes) {
    const to = String(n.id || "");
    for (const dep of n.depends_on || []) {
      if (dep && to && !edges.some((x) => x.from === dep && x.to === to)) {
        edges.push({ from: dep, to, condition: "on_success" });
      }
    }
  }

  return {
    id: tpl.id,
    title: tpl.title || tpl.id,
    description: tpl.description || "",
    nodes,
    edges,
    builtin: Boolean(tpl.builtin),
  };
}

export interface WorkflowMatrixEditorProps {
  templates: ReadonlyArray<WorkflowTemplate>;
  initialTemplate?: WorkflowTemplate | null;
  scheduleCount: number;
  onReloadTemplates: () => Promise<void> | void;
  onRunTemplate: (tpl: WorkflowTemplate) => void;
  onOpenImport: () => void;
  onOpenSchedules: () => void;
  onOpenTemplatesTab: () => void;
}

export function WorkflowMatrixEditor({
  templates,
  initialTemplate,
  scheduleCount,
  onReloadTemplates,
  onRunTemplate,
  onOpenImport,
  onOpenSchedules,
  onOpenTemplatesTab,
}: WorkflowMatrixEditorProps) {
  const init = useMemo(() => {
    if (initialTemplate) return { ...templateToMatrix(initialTemplate), dirty: false };
    const draft = loadSavedDraft();
    if (draft) return { ...draft, builtin: false };
    return { ...templateToMatrix(null), dirty: false };
  }, [initialTemplate]);
  const [wfId, setWfId] = useState(init.id);
  const [title, setTitle] = useState(init.title);
  const [description, setDescription] = useState(init.description);
  const [nodes, setNodes] = useState<MatrixNode[]>(init.nodes);
  const [edges, setEdges] = useState<MatrixEdge[]>(init.edges);
  const [dirty, setDirty] = useState(init.dirty);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [configNodeId, setConfigNodeId] = useState<string | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<{ from: string; to: string } | null>(null);
  const [openMenu, setOpenMenu] = useState(false);
  const [plugins, setPlugins] = useState<NodePluginEntry[]>([]);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ id: wfId, title, description, nodes, edges, dirty }),
      );
    } catch {
      /* ignore */
    }
  }, [wfId, title, description, nodes, edges, dirty]);

  useEffect(() => {
    if (!initialTemplate) return;
    const next = templateToMatrix(initialTemplate);
    setWfId(next.id);
    setTitle(next.title);
    setDescription(next.description);
    setNodes(next.nodes);
    setEdges(next.edges);
    setDirty(false);
    setSelectedNodeId(null);
    setSelectedEdge(null);
  }, [initialTemplate]);

  useEffect(() => {
    fetch("/api/v2/workflows/node-plugins", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.plugins)) setPlugins(d.plugins as NodePluginEntry[]);
      })
      .catch(() => {
        /* optional */
      });
  }, []);

  const nodeById = useMemo(() => {
    const m = new Map<string, MatrixNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const addStation = useCallback(
    (item: PaletteItem, dropX?: number, dropY?: number) => {
      const idx = nodes.length + 1;
      const id = `${item.type.replace(/[^a-z0-9_]/gi, "_")}_${idx}`;
      const x = snap(dropX ?? 60 + ((idx - 1) % 4) * (NODE_W + 44));
      const y = snap(dropY ?? 60 + Math.floor((idx - 1) / 4) * (NODE_H + 52));
      const newNode: MatrixNode = {
        id,
        title: `${item.label} ${idx}`,
        type: item.type,
        agent_id: item.type === "research" ? "research" : "default",
        prompt: "",
        tool_preset: item.type === "research" ? "research" : "minimal",
        require_hitl: item.type === "gate",
        x,
        y,
      };
      setNodes((prev) => [...prev, newNode]);
      setSelectedNodeId(id);
      setSelectedEdge(null);
      setDirty(true);
    },
    [nodes.length],
  );

  const handleAutoLayout = useCallback(() => {
    setNodes((prev) =>
      prev.map((n, idx) => ({
        ...n,
        x: snap(60 + (idx % 4) * (NODE_W + 52)),
        y: snap(60 + Math.floor(idx / 4) * (NODE_H + 64)),
      })),
    );
    setDirty(true);
  }, []);

  const handleNew = useCallback(() => {
    setWfId(`wf_${Date.now().toString(36)}`);
    setTitle("Neuer Workflow");
    setDescription("");
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setSelectedEdge(null);
    setDirty(false);
    setNotice(null);
  }, []);

  const handleLoadTemplate = useCallback((tpl: WorkflowTemplate) => {
    const next = templateToMatrix(tpl);
    setWfId(next.id);
    setTitle(next.title);
    setDescription(next.description);
    setNodes(next.nodes);
    setEdges(next.edges);
    setSelectedNodeId(null);
    setSelectedEdge(null);
    setDirty(false);
    setOpenMenu(false);
    setNotice(`Vorlage „${next.title}“ geladen`);
  }, []);

  const handleSave = useCallback(async (): Promise<WorkflowTemplate | null> => {
    setSaving(true);
    setNotice(null);
    try {
      const payload = {
        id: wfId,
        title: title.trim() || "Neuer Workflow",
        description: description.trim(),
        category: "Eigene Workflows",
        nodes: nodes.map((n) => ({
          id: n.id,
          title: n.title,
          type: n.type,
          agent_id: n.agent_id,
          prompt: n.prompt,
          tool_preset: n.tool_preset,
          require_hitl: n.require_hitl,
          model_override: n.model_override,
          forbidden_tools: n.forbidden_tools,
          timeout_sec: n.timeout_sec,
          retries: n.retries,
          on_error: n.on_error,
          output_var: n.output_var,
          params: n.params,
          position: { x: n.x, y: n.y },
          depends_on: edges.filter((e) => e.to === n.id).map((e) => e.from),
        })),
        edges,
      };
      const r = await fetch("/api/v2/workflows/templates", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.detail || `HTTP ${r.status}`);
      const saved = (d.template ?? payload) as WorkflowTemplate;
      setWfId(saved.id);
      setDirty(false);
      setNotice(`Workflow „${saved.title}“ gespeichert`);
      void onReloadTemplates();
      return saved;
    } catch (e) {
      setNotice(`Speichern fehlgeschlagen: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    } finally {
      setSaving(false);
    }
  }, [wfId, title, description, nodes, edges, onReloadTemplates]);

  const handleExportMermaid = useCallback(async () => {
    const lines = ["flowchart LR"];
    for (const n of nodes) {
      const safeId = n.id.replace(/[^a-zA-Z0-9_]/g, "_");
      const safeLabel = (n.title || n.id).replace(/"/g, "'");
      lines.push(`  ${safeId}["${safeLabel} (${n.type})"]`);
    }
    for (const e of edges) {
      const fromId = e.from.replace(/[^a-zA-Z0-9_]/g, "_");
      const toId = e.to.replace(/[^a-zA-Z0-9_]/g, "_");
      const lbl = e.condition && e.condition !== "on_success" ? `|${e.condition}|` : "";
      lines.push(`  ${fromId} -->${lbl} ${toId}`);
    }
    const mermaid = lines.join("\n");
    try {
      await navigator.clipboard.writeText(mermaid);
      setNotice("Mermaid-Diagramm in Zwischenablage kopiert");
    } catch {
      setNotice("Mermaid erzeugt (Clipboard nicht verfügbar)");
    }
  }, [nodes, edges]);

  const handlePlay = useCallback(async () => {
    let tpl = templates.find((x) => x.id === wfId) ?? null;
    if (!tpl || dirty) {
      tpl = await handleSave();
    }
    if (tpl) onRunTemplate(tpl);
  }, [templates, wfId, dirty, handleSave, onRunTemplate]);

  const handleConnectClick = useCallback(
    (nodeId: string) => {
      if (!connectFrom) {
        setConnectFrom(nodeId);
        return;
      }
      if (connectFrom !== nodeId && !edges.some((e) => e.from === connectFrom && e.to === nodeId)) {
        setEdges((prev) => [...prev, { from: connectFrom, to: nodeId, condition: "on_success" }]);
        setDirty(true);
      }
      setConnectFrom(null);
      setConnectMode(false);
    },
    [connectFrom, edges],
  );

  const activeNode = selectedNodeId ? nodeById.get(selectedNodeId) ?? null : null;
  const activeEdge = selectedEdge
    ? edges.find((e) => e.from === selectedEdge.from && e.to === selectedEdge.to) ?? null
    : null;

  return (
    <div className="flex flex-col h-[calc(100vh-195px)] min-h-[560px] rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] overflow-hidden">
      {/* Top Toolbar (1:1 Classic Studio) */}
      <div className="px-3 py-2 border-b border-[var(--border-subtle)] bg-[var(--surface-card)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => {
              setConnectMode((v) => !v);
              setConnectFrom(null);
            }}
            className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition ${
              connectMode
                ? "border-[var(--ds-accent)] bg-[var(--ds-accent)]/15 text-[var(--ds-accent)] font-semibold"
                : "border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-[var(--text-primary)]"
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span>{connectFrom ? `Ziel für ${connectFrom}…` : "Verknüpfen"}</span>
          </button>

          <button
            type="button"
            onClick={handleAutoLayout}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Auto-Layout</span>
          </button>

          <button
            type="button"
            onClick={handleNew}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Neu</span>
          </button>

          <button
            type="button"
            onClick={() => setOpenMenu(true)}
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1.5 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5 text-[var(--ds-warning)]" />
            <span>Öffnen</span>
          </button>

          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              dirty
                ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                : "bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] dark:text-[var(--ds-success)] border border-[var(--ds-border)]"
            }`}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? "Speichert…" : "Speichern"}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportMermaid()}
            disabled={nodes.length === 0}
            title="Aktuellen Ablaufplan als Mermaid-Diagramm kopieren (M121)"
            className="px-2.5 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-xs font-medium flex items-center gap-1.5 cursor-pointer disabled:opacity-40"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Mermaid</span>
          </button>

          {notice && (
            <span className="text-xs font-mono font-sans! text-[var(--ds-accent)] dark:text-[var(--ds-accent)] px-2">{notice}</span>
          )}
        </div>

        {/* Name + Kurzbeschreibung + Play-Button */}
        <div className="flex items-center gap-2">
          <div className="flex flex-col gap-1">
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              placeholder="Neuer Workflow"
              className="w-48 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs font-semibold text-[var(--text-primary)]"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                setDirty(true);
              }}
              placeholder="Kurzbeschreibung"
              className="w-48 px-2.5 py-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] text-xs text-[var(--text-muted)]"
            />
          </div>
          <button
            type="button"
            onClick={() => void handlePlay()}
            title="Workflow starten"
            className="w-10 h-10 rounded-xl bg-[var(--ds-accent)] hover:opacity-90 text-white flex items-center justify-center shadow-sm cursor-pointer transition"
          >
            <Play className="w-4 h-4 fill-current" />
          </button>
        </div>
      </div>

      {/* Mittelteil: Matrix-Canvas + Rechtes Panel */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        <div
          ref={canvasRef}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const raw = e.dataTransfer.getData("application/x-archon-wf-node");
            if (!raw || !canvasRef.current) return;
            try {
              const item = JSON.parse(raw) as PaletteItem;
              const rect = canvasRef.current.getBoundingClientRect();
              const x = e.clientX - rect.left + canvasRef.current.scrollLeft - NODE_W / 2;
              const y = e.clientY - rect.top + canvasRef.current.scrollTop - NODE_H / 2;
              addStation(item, x, y);
            } catch {
              /* ignore invalid drop */
            }
          }}
          onClick={() => {
            setSelectedNodeId(null);
            setSelectedEdge(null);
            setOpenMenu(false);
          }}
          className="relative flex-1 overflow-auto bg-[var(--surface-base)] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px]"
        >
          {nodes.length === 0 && (
            <div className="p-4 text-xs font-mono font-sans! text-[var(--text-muted)] pointer-events-none">
              Baustein auf Matrix ziehen · + Port verknüpft
            </div>
          )}

          <div className="relative min-w-full min-h-full">
            {/* SVG Edges */}
            <svg width="100%" height="100%" className="absolute inset-0 pointer-events-none min-w-[900px] min-h-[520px]">
              {edges.map((e) => {
                const src = nodeById.get(e.from);
                const dst = nodeById.get(e.to);
                if (!src || !dst) return null;
                const x1 = src.x + NODE_W;
                const y1 = src.y + NODE_H / 2;
                const x2 = dst.x;
                const y2 = dst.y + NODE_H / 2;
                const dx = Math.max(40, Math.abs(x2 - x1) * 0.45);
                const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
                const isSel = selectedEdge?.from === e.from && selectedEdge?.to === e.to;
                return (
                  <path
                    key={`${e.from}->${e.to}`}
                    d={d}
                    fill="none"
                    stroke={isSel ? "#ef233c" : "#64748b"}
                    strokeWidth={isSel ? 2.6 : 1.8}
                    className="pointer-events-auto cursor-pointer"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setSelectedEdge({ from: e.from, to: e.to });
                      setSelectedNodeId(null);
                    }}
                  />
                );
              })}
            </svg>

            {/* Matrix Station Cards */}
            {nodes.map((node) => {
              const isSel = selectedNodeId === node.id;
              return (
                <div
                  key={node.id}
                  onPointerDown={(ev) => {
                    if ((ev.target as HTMLElement).closest("button")) return;
                    ev.stopPropagation();
                    if (connectMode) {
                      handleConnectClick(node.id);
                      return;
                    }
                    ev.currentTarget.setPointerCapture(ev.pointerId);
                    dragRef.current = { id: node.id, startX: ev.clientX, startY: ev.clientY, origX: node.x, origY: node.y };
                    setSelectedNodeId(node.id);
                    setSelectedEdge(null);
                  }}
                  onPointerMove={(ev) => {
                    const d = dragRef.current;
                    if (!d || d.id !== node.id) return;
                    const nx = snap(d.origX + (ev.clientX - d.startX));
                    const ny = snap(d.origY + (ev.clientY - d.startY));
                    setNodes((prev) => prev.map((x) => (x.id === node.id ? { ...x, x: nx, y: ny } : x)));
                    setDirty(true);
                  }}
                  onPointerUp={() => {
                    dragRef.current = null;
                  }}
                  onClick={(ev) => ev.stopPropagation()}
                  onDoubleClick={(ev) => {
                    ev.stopPropagation();
                    setSelectedNodeId(node.id);
                    setConfigNodeId(node.id);
                  }}
                  style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
                  className={`absolute select-none rounded-xl border bg-[var(--surface-card)] p-2.5 shadow-sm hover:shadow-md cursor-grab active:cursor-grabbing flex flex-col justify-between ${
                    isSel
                      ? "border-[var(--ds-accent)] ring-2 ring-[var(--ds-accent)]/40"
                      : connectFrom === node.id
                        ? "border-[var(--ds-border)] border-2"
                        : "border-[var(--border-subtle)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-mono font-sans! font-bold uppercase text-[var(--ds-accent)] truncate">
                      {node.type}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="text-xs font-mono font-sans! text-[var(--text-muted)] max-w-[68px] truncate">
                        {node.agent_id}
                      </span>
                      <button
                        type="button"
                        title="Station, Prompt & Parameter konfigurieren"
                        aria-label={`Station ${node.title} konfigurieren`}
                        data-testid={`wf-node-gear-${node.id}`}
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSelectedNodeId(node.id);
                          setConfigNodeId(node.id);
                        }}
                        className="p-0.5 rounded-md text-[var(--text-muted)] hover:text-[var(--ds-accent)] hover:bg-[var(--ds-bg-subtle)] cursor-pointer transition"
                      >
                        <Settings className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-xs font-bold text-[var(--text-primary)] truncate" title={node.title}>
                    {node.title}
                  </div>
                  <div className="flex items-center justify-between text-xs font-mono font-sans! text-[var(--text-muted)]">
                    <span>{node.tool_preset}</span>
                    {node.require_hitl && <span className="text-[var(--ds-warning)] font-semibold">HITL</span>}
                  </div>

                  {/* Ausgangs-Port (+) rechts zum schnellen Verknüpfen */}
                  <button
                    type="button"
                    title="Mit nächster Station verknüpfen"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setConnectMode(true);
                      handleConnectClick(node.id);
                    }}
                    className="absolute -right-2.5 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-[var(--ds-text-primary)] hover:bg-[var(--ds-accent)] text-[var(--ds-bg-page)] text-xs font-bold flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    +
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <WorkflowInspectorPanel
          selectedNode={activeNode}
          selectedEdge={activeEdge}
          scheduleCount={scheduleCount}
          onUpdateNode={(id, patch) => {
            setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
            setDirty(true);
          }}
          onDeleteNode={(id) => {
            setNodes((prev) => prev.filter((n) => n.id !== id));
            setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
            setSelectedNodeId(null);
            setDirty(true);
          }}
          onUpdateEdge={(from, to, patch) => {
            setEdges((prev) => prev.map((e) => (e.from === from && e.to === to ? { ...e, ...patch } : e)));
            setDirty(true);
          }}
          onDeleteEdge={(from, to) => {
            setEdges((prev) => prev.filter((e) => !(e.from === from && e.to === to)));
            setSelectedEdge(null);
            setDirty(true);
          }}
          onClearWorkflow={handleNew}
          onOpenSchedules={onOpenSchedules}
          onOpenTemplates={onOpenTemplatesTab}
          onOpenStationConfig={(id) => setConfigNodeId(id)}
        />
      </div>

      {/* Untere 8-Kategorien Baustein-Palette */}
      <WorkflowCanvasPalette
        plugins={plugins}
        onAddStation={(it) => addStation(it)}
        onOpenImport={onOpenImport}
      />

      {openMenu && (
        <WorkflowPresetBrowserModal
          templates={templates}
          activeId={wfId}
          onSelect={handleLoadTemplate}
          onOpenImport={onOpenImport}
          onClose={() => setOpenMenu(false)}
        />
      )}

      <WorkflowStationConfigModal
        node={configNodeId ? nodeById.get(configNodeId) ?? null : null}
        pluginSpec={
          configNodeId
            ? plugins.find((p) => p.plugin_id === nodeById.get(configNodeId)?.type) ?? null
            : null
        }
        onClose={() => setConfigNodeId(null)}
        onSave={(id, patch) => {
          setNodes((prev) => prev.map((n) => (n.id === id ? { ...n, ...patch } : n)));
          setDirty(true);
        }}
        onDelete={(id) => {
          setNodes((prev) => prev.filter((n) => n.id !== id));
          setEdges((prev) => prev.filter((e) => e.from !== id && e.to !== id));
          setSelectedNodeId(null);
          setConfigNodeId(null);
          setDirty(true);
        }}
      />
    </div>
  );
}
