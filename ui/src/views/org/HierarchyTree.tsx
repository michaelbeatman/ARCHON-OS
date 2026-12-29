/**
 * 1:1 Interaktiver Flowchart-Baum (Organigramm-Canvas) in React.
 *
 * Exakte Originalmaße aus `static/js/operations_kanban.js` (`w-44` = 176px × 168px):
 * - Punktraster-Canvas mit geschwungenen SVG-Bézier-Verbindungslinien
 * - Runde Porträt-Avatare (`w-11 h-11`), Role-Badges, interaktive Ports oben/unten
 * - Port-zu-Port-Drag erstellt Berichtslinien; Klick auf eine Linie entfernt sie
 * - Pointer-Drag-&-Drop verschiebt Knoten (Klick ohne Drag > 4px öffnet das Miniprofil-Modal)
 * - „Öffnen“ öffnet das Detail-Modal inkl. Vorgesetzten-Verwaltung; „+ Aufgabe“ öffnet `opsnewtask`
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Eye, Network, Plus } from "lucide-react";
import { EmptyState } from "@/components/ui";
import type { OrgHierarchyData, OrgHierarchyNode } from "@/lib/api";
import { NodeDetailModal } from "./NodeDetailModal";
import {
  addHierarchyLink,
  removeHierarchyLink,
  resolvePortConnection,
  sanitizeLinks,
  superiorMap,
  type OrgHierarchyLink,
  type PortSide,
} from "./orgHierarchyLinks";
import type { TFn } from "./shared";

export { sanitizeLinks, superiorMap };
export type { OrgHierarchyLink };

export const CARD_W = 176;
export const CARD_H = 168;

/** Gruppiert Knoten nach `tier` (1–3), aufsteigend; fehlendes Tier → 3. */
export function groupNodesByTier(
  nodes: ReadonlyArray<OrgHierarchyNode>,
): Array<{ tier: number; nodes: OrgHierarchyNode[] }> {
  const buckets = new Map<number, OrgHierarchyNode[]>();
  for (const node of nodes) {
    const raw = Number(node.tier);
    const tier = Number.isFinite(raw) ? Math.min(3, Math.max(1, Math.round(raw))) : 3;
    const list = buckets.get(tier) ?? [];
    list.push(node);
    buckets.set(tier, list);
  }
  return [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([tier, list]) => ({
      tier,
      nodes: [...list].sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id)),
    }));
}

/** Auto-Layout-Fallback, falls Knoten keine gültigen x/y-Koordinaten haben. */
export function ensureNodePositions(nodes: ReadonlyArray<OrgHierarchyNode>): OrgHierarchyNode[] {
  const hasCoords = nodes.some((n) => Number.isFinite(n.x) && Number.isFinite(n.y) && (n.x > 0 || n.y > 0));
  if (hasCoords) return nodes.map((n) => ({ ...n, x: Number(n.x) || 40, y: Number(n.y) || 40 }));
  const tiers = groupNodesByTier(nodes);
  const out: OrgHierarchyNode[] = [];
  tiers.forEach((group, rowIdx) => {
    group.nodes.forEach((node, colIdx) => {
      out.push({ ...node, x: 40 + colIdx * (CARD_W + 24), y: 40 + rowIdx * (CARD_H + 72) });
    });
  });
  return out;
}

/** Richtet alle Knoten sauber am 20px-Raster aus. */
export function alignNodesToGrid(nodes: ReadonlyArray<OrgHierarchyNode>): OrgHierarchyNode[] {
  const snap = (v: number) => Math.max(20, Math.round(v / 20) * 20);
  return ensureNodePositions(nodes).map((n) => ({ ...n, x: snap(n.x), y: snap(n.y) }));
}

function initialsOf(label: string): string {
  const parts = label.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const last = parts[parts.length - 1] ?? "";
  if (!first) return "?";
  if (parts.length === 1) return first.slice(0, 2).toUpperCase();
  return `${first[0] ?? ""}${last[0] ?? ""}`.toUpperCase();
}

function roleBadgeMeta(node: OrgHierarchyNode): { label: string; cls: string } {
  const tier = Number(node.tier ?? 3);
  const roleLow = `${node.role ?? ""} ${node.name ?? ""}`.toLowerCase();
  if (tier === 1 || roleLow.includes("orchestrator") || roleLow.includes("apex")) {
    return roleLow.includes("ceo") || roleLow.includes("lead")
      ? { label: "★ Lead", cls: "bg-[var(--ds-bg-subtle)] text-[var(--ds-danger)] border-[var(--ds-border)]" }
      : { label: "Apex", cls: "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] border-[var(--ds-border)]" };
  }
  if (tier === 2 || roleLow.includes("lead") || roleLow.includes("chief") || roleLow.includes("head")) {
    return { label: "★ Lead", cls: "bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] border-[var(--ds-border)]" };
  }
  return { label: "Specialist", cls: "bg-[var(--ds-bg-subtle)] text-[var(--ds-warning)] border-[var(--ds-border)]" };
}

function bezierPath(x1: number, y1: number, x2: number, y2: number): string {
  const midY = y1 + (y2 - y1) * 0.5;
  return `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
}

export interface HierarchyTreeProps {
  t: TFn;
  lang: string;
  hierarchyData: OrgHierarchyData | null;
  nodesOverride?: OrgHierarchyNode[] | null;
  linksOverride?: OrgHierarchyLink[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNodesChange?: (next: OrgHierarchyNode[]) => void;
  onLinksChange?: (next: OrgHierarchyLink[]) => void;
}

interface ActiveConnection {
  sourceId: string;
  sourcePort: PortSide;
  startX: number;
  startY: number;
  curX: number;
  curY: number;
  hoverTargetId: string | null;
}

export function HierarchyTree({
  t,
  hierarchyData,
  nodesOverride,
  linksOverride,
  selectedId,
  onSelect,
  onNodesChange,
  onLinksChange,
}: HierarchyTreeProps) {
  const nodes = useMemo(
    () => ensureNodePositions(nodesOverride ?? hierarchyData?.nodes ?? []),
    [nodesOverride, hierarchyData?.nodes],
  );
  const links = useMemo(
    () => sanitizeLinks(linksOverride ?? hierarchyData?.links ?? []),
    [linksOverride, hierarchyData?.links],
  );
  const [brokenAvatars, setBrokenAvatars] = useState<Set<string>>(() => new Set());
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null);
  const [hoveredLinkKey, setHoveredLinkKey] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<ActiveConnection | null>(null);
  const [linkNotice, setLinkNotice] = useState<string | null>(null);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const linksRef = useRef(links);
  linksRef.current = links;
  const onLinksChangeRef = useRef(onLinksChange);
  onLinksChangeRef.current = onLinksChange;
  const connectingRef = useRef<ActiveConnection | null>(null);

  const dragRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);

  const nodeById = useMemo(() => {
    const m = new Map<string, OrgHierarchyNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const superiors = useMemo(() => superiorMap(links), [links]);
  const subordinates = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const l of links) {
      const list = m.get(l.from) ?? [];
      if (!list.includes(l.to)) list.push(l.to);
      m.set(l.from, list);
    }
    return m;
  }, [links]);

  const flashNotice = useCallback((msg: string) => {
    setLinkNotice(msg);
  }, []);

  useEffect(() => {
    if (!linkNotice) return;
    const timer = window.setTimeout(() => setLinkNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [linkNotice]);

  useEffect(() => {
    if (!detailNodeId) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDetailNodeId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailNodeId]);

  const applyAddLink = useCallback(
    (from: string, to: string) => {
      const cb = onLinksChangeRef.current;
      if (!cb) return;
      const res = addHierarchyLink(linksRef.current, from, to);
      if (res.error === "cycle") {
        flashNotice("Kreisverbindung nicht erlaubt — dieser Knoten liegt bereits in derselben Berichtslinie.");
        return;
      }
      if (res.error === "duplicate") {
        flashNotice("Diese Verbindung existiert bereits.");
        return;
      }
      if (res.error === "self") return;
      cb(res.links);
    },
    [flashNotice],
  );

  const applyRemoveLink = useCallback((from: string, to: string) => {
    const cb = onLinksChangeRef.current;
    if (!cb) return;
    cb(removeHierarchyLink(linksRef.current, from, to));
  }, []);

  /** Konvertiert Client-Koordinaten in Canvas-Koordinaten. */
  const toCanvasPoint = useCallback((clientX: number, clientY: number) => {
    const el = canvasRef.current;
    if (!el) return { x: clientX, y: clientY };
    const rect = el.getBoundingClientRect();
    return { x: clientX - rect.left, y: clientY - rect.top };
  }, []);

  /** Findet die Ziel-Knoten-ID unter dem Zeiger (Port oder Karte). */
  const findTargetNodeId = useCallback((clientX: number, clientY: number, excludeId: string): string | null => {
    const hits = document.elementsFromPoint(clientX, clientY);
    for (const hit of hits) {
      const targetEl = (hit as HTMLElement).closest?.("[data-node-id]") as HTMLElement | null;
      const id = targetEl?.dataset.nodeId;
      if (id && id !== excludeId) return id;
    }
    return null;
  }, []);

  // Globale Pointer-Listener während eines aktiven Port-Drags
  useEffect(() => {
    if (!connecting) return;

    const handleMove = (ev: PointerEvent) => {
      const active = connectingRef.current;
      if (!active) return;
      const pt = toCanvasPoint(ev.clientX, ev.clientY);
      const hoverTargetId = findTargetNodeId(ev.clientX, ev.clientY, active.sourceId);
      const next: ActiveConnection = { ...active, curX: pt.x, curY: pt.y, hoverTargetId };
      connectingRef.current = next;
      setConnecting(next);
    };

    const handleUp = (ev: PointerEvent) => {
      const active = connectingRef.current;
      connectingRef.current = null;
      setConnecting(null);
      if (!active) return;
      const targetId = findTargetNodeId(ev.clientX, ev.clientY, active.sourceId);
      if (!targetId) return;
      const resolved = resolvePortConnection(active.sourceId, active.sourcePort, targetId);
      if (resolved) applyAddLink(resolved.from, resolved.to);
    };

    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleUp);
    };
  }, [connecting !== null, toCanvasPoint, findTargetNodeId, applyAddLink]);

  const handlePortPointerDown = useCallback(
    (e: React.PointerEvent<HTMLButtonElement>, node: OrgHierarchyNode, port: PortSide) => {
      e.stopPropagation();
      e.preventDefault();
      if (!onLinksChange) return;
      const startX = node.x + CARD_W / 2;
      const startY = port === "out" ? node.y + CARD_H : node.y;
      const next: ActiveConnection = {
        sourceId: node.id,
        sourcePort: port,
        startX,
        startY,
        curX: startX,
        curY: startY,
        hoverTargetId: null,
      };
      connectingRef.current = next;
      setConnecting(next);
    },
    [onLinksChange],
  );

  const canvasSize = useMemo(() => {
    let maxX = 960;
    let maxY = 560;
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + CARD_W + 48);
      maxY = Math.max(maxY, n.y + CARD_H + 48);
    }
    return { w: maxX, h: maxY };
  }, [nodes]);

  const openNodeDetail = useCallback(
    (id: string) => {
      onSelect(id);
      setDetailNodeId(id);
    },
    [onSelect],
  );

  const openNewTaskForNode = useCallback((nodeId: string) => {
    window.dispatchEvent(
      new CustomEvent("archon:open-dialog", { detail: { name: "opsnewtask", args: ["todo", nodeId] } }),
    );
  }, []);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, node: OrgHierarchyNode) => {
      if ((e.target as HTMLElement).closest("button,[data-port]")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = {
        id: node.id,
        startX: e.clientX,
        startY: e.clientY,
        origX: node.x,
        origY: node.y,
        moved: false,
      };
      onSelect(node.id);
    },
    [onSelect],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d || !onNodesChange) return;
      const dx = e.clientX - d.startX;
      const dy = e.clientY - d.startY;
      if (!d.moved && Math.hypot(dx, dy) > 4) d.moved = true;
      if (!d.moved) return;
      const nx = Math.max(16, Math.round(d.origX + dx));
      const ny = Math.max(16, Math.round(d.origY + dy));
      onNodesChange(nodes.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)));
    },
    [nodes, onNodesChange],
  );

  const handlePointerUp = useCallback(
    (nodeId: string) => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d && !d.moved && d.id === nodeId) {
        openNodeDetail(nodeId);
      }
    },
    [openNodeDetail],
  );

  if (nodes.length === 0) {
    return (
      <EmptyState
        icon={<Network className="w-4 h-4" />}
        title={t("ui.org.tree_empty", "Hierarchie ist leer")}
        description={t(
          "ui.org.tree_empty_hint",
          "Der Endpunkt /api/operations/org-hierarchy hat keine Knoten geliefert.",
        )}
      />
    );
  }

  const detailNode = detailNodeId ? nodeById.get(detailNodeId) ?? null : null;

  return (
    <div className="relative w-full h-[calc(100vh-215px)] min-h-[580px] overflow-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-base)] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px]">
      {linkNotice && (
        <div
          role="status"
          className="sticky top-3 left-3 z-30 w-fit max-w-md ml-3 px-3 py-1.5 rounded-lg border border-[#d42a2b]/40 bg-[var(--surface-card)] text-xs font-medium text-[var(--text-primary)] shadow-md"
        >
          {linkNotice}
        </div>
      )}

      <div
        ref={canvasRef}
        className="relative min-w-full min-h-full"
        style={{ width: canvasSize.w, height: canvasSize.h }}
      >
        {/* SVG Bézier-Verbindungslinien */}
        <svg width={canvasSize.w} height={canvasSize.h} className="absolute inset-0 pointer-events-none">
          {links.map((lk) => {
            const p = nodeById.get(lk.from);
            const c = nodeById.get(lk.to);
            if (!p || !c) return null;
            const x1 = p.x + CARD_W / 2;
            const y1 = p.y + CARD_H;
            const x2 = c.x + CARD_W / 2;
            const y2 = c.y;
            const d = bezierPath(x1, y1, x2, y2);
            const key = `${lk.from}->${lk.to}`;
            const isHovered = hoveredLinkKey === key;
            const fromLabel = p.person_name || p.name || p.id;
            const toLabel = c.person_name || c.name || c.id;
            return (
              <g key={key}>
                <path
                  d={d}
                  fill="none"
                  stroke={isHovered ? "#d42a2b" : "currentColor"}
                  strokeWidth={isHovered ? 2.6 : 1.6}
                  className={isHovered ? "" : "text-zinc-500/75 dark:text-zinc-400/75"}
                />
                {onLinksChange && (
                  <path
                    d={d}
                    fill="none"
                    stroke="transparent"
                    strokeWidth={14}
                    className="pointer-events-stroke cursor-pointer"
                    onMouseEnter={() => setHoveredLinkKey(key)}
                    onMouseLeave={() => setHoveredLinkKey((cur) => (cur === key ? null : cur))}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      applyRemoveLink(lk.from, lk.to);
                    }}
                  >
                    <title>{`Verbindung entfernen: ${fromLabel} → ${toLabel}`}</title>
                  </path>
                )}
              </g>
            );
          })}

          {connecting && (
            <path
              d={
                connecting.sourcePort === "out"
                  ? bezierPath(connecting.startX, connecting.startY, connecting.curX, connecting.curY)
                  : bezierPath(connecting.curX, connecting.curY, connecting.startX, connecting.startY)
              }
              fill="none"
              stroke="#d42a2b"
              strokeWidth={2.2}
              strokeDasharray="6 4"
            />
          )}
        </svg>

        {/* Agenten-Kacheln (1:1 Originalmaß: w-44 = 176px × 168px) */}
        {nodes.map((node) => {
          const displayName = node.person_name || node.name || node.id;
          const subtitle = node.name && node.name !== displayName ? node.name : node.role || node.category || "";
          const badge = roleBadgeMeta(node);
          const avatarSrc = node.avatar || `/static/avatars/${encodeURIComponent(node.id)}.png`;
          const avatarOk = !brokenAvatars.has(node.id);
          const isSelected = selectedId === node.id || detailNodeId === node.id;
          const isConnectTarget = connecting?.hoverTargetId === node.id;
          const tasks = Number(node.active_tasks ?? 0);

          return (
            <div
              key={node.id}
              data-node-id={node.id}
              onPointerDown={(e) => handlePointerDown(e, node)}
              onPointerMove={handlePointerMove}
              onPointerUp={() => handlePointerUp(node.id)}
              style={{ left: node.x, top: node.y, width: CARD_W, height: CARD_H }}
              className={`absolute select-none rounded-2xl bg-[var(--ds-bg-surface)] border transition-shadow cursor-pointer flex flex-col justify-between shadow-sm hover:shadow-md hover:border-[var(--ds-accent)] ${
                isConnectTarget
                  ? "border-[#d42a2b] ring-2 ring-[#d42a2b]/40 shadow-md"
                  : isSelected
                    ? "border-[var(--ds-accent)] ring-2 ring-[var(--ds-accent)]/25"
                    : "border-[var(--ds-border)]"
              }`}
            >
              {/* Oberer Port (Eingang: berichtet an Vorgesetzten) */}
              <button
                type="button"
                data-port="in"
                data-node-id={node.id}
                onPointerDown={(e) => handlePortPointerDown(e, node, "in")}
                title="Eingang (zieht zu Vorgesetztem)"
                aria-label={`Eingangsport von ${displayName}`}
                className={`absolute -top-3 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--surface-card)] border-2 flex items-center justify-center shadow-xs transition-transform ${
                  onLinksChange
                    ? "cursor-crosshair border-slate-400 hover:border-[#d42a2b] hover:scale-125"
                    : "border-slate-400 pointer-events-none"
                } ${isConnectTarget ? "border-[#d42a2b] scale-125" : ""}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-slate-500 pointer-events-none" />
              </button>

              {/* Kopfzeile: Badge + Tasks */}
              <div className="px-2 py-1 border-b border-[var(--border-subtle)] flex items-center justify-between text-xs font-mono font-sans!">
                <span className={`px-1.5 py-0.5 rounded border font-bold leading-none ${badge.cls}`}>
                  {badge.label}
                </span>
                <span className="text-[var(--text-muted)] font-semibold">
                  {tasks} {tasks === 1 ? "Task" : "Tasks"}
                </span>
              </div>

              {/* Porträt-Avatar + Name */}
              <div className="px-2 py-1.5 flex flex-col items-center text-center gap-1">
                <div className="relative">
                  {avatarOk ? (
                    <img
                      src={avatarSrc}
                      alt={displayName}
                      onError={() => setBrokenAvatars((prev) => new Set(prev).add(node.id))}
                      className="w-11 h-11 rounded-full object-cover border-2 border-[var(--border-subtle)] shadow-xs bg-zinc-100 pointer-events-none"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] flex items-center justify-center text-xs font-bold border-2 border-[var(--border-subtle)]">
                      {initialsOf(displayName)}
                    </div>
                  )}
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[var(--surface-card)]" />
                </div>
                <p
                  className="text-xs font-bold text-[var(--text-primary)] leading-tight truncate w-full px-0.5"
                  title={displayName}
                >
                  {displayName}
                </p>
                <p
                  className="text-xs font-mono font-sans! text-[var(--text-muted)] leading-tight truncate w-full px-0.5"
                  title={subtitle}
                >
                  {subtitle || "Spezialist"}
                </p>
              </div>

              {/* Action-Buttons: Öffnen + Aufgabe */}
              <div className="px-2 pb-2 flex items-center justify-center gap-1.5">
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    openNodeDetail(node.id);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-0.5 px-1.5 rounded border border-[var(--border-subtle)] bg-[var(--surface-muted)] hover:bg-[var(--surface-card)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                >
                  <Eye className="w-2.5 h-2.5 text-[#d42a2b]" />
                  <span>Öffnen</span>
                </button>
                <button
                  type="button"
                  onClick={(ev) => {
                    ev.stopPropagation();
                    openNewTaskForNode(node.id);
                  }}
                  className="flex-1 inline-flex items-center justify-center gap-1 py-0.5 px-1.5 rounded bg-[#d42a2b] hover:bg-[#b82223] text-white text-xs font-medium cursor-pointer"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>Aufgabe</span>
                </button>
              </div>

              {/* Unterer Port (Ausgang: Vorgesetzter von Unterstelltem) */}
              <button
                type="button"
                data-port="out"
                data-node-id={node.id}
                onPointerDown={(e) => handlePortPointerDown(e, node, "out")}
                title="Ausgang (zieht zu Unterstelltem)"
                aria-label={`Ausgangsport von ${displayName}`}
                className={`absolute -bottom-3 left-1/2 -translate-x-1/2 w-6 h-6 rounded-full bg-[var(--surface-card)] border-2 flex items-center justify-center shadow-xs transition-transform ${
                  onLinksChange
                    ? "cursor-crosshair border-slate-400 hover:border-[#d42a2b] hover:scale-125"
                    : "border-slate-400 pointer-events-none"
                } ${isConnectTarget ? "border-[#d42a2b] scale-125" : ""}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-slate-500 pointer-events-none" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Agenten-Knoten Detail-Modal (öffnet bei Card-Klick oder „Öffnen“) */}
      {detailNode && (
        <NodeDetailModal
          detailNode={detailNode}
          nodes={nodes}
          links={links}
          nodeById={nodeById}
          superiors={superiors.get(detailNode.id) ?? []}
          subordinates={subordinates.get(detailNode.id) ?? []}
          avatarBroken={brokenAvatars.has(detailNode.id)}
          initials={initialsOf(detailNode.person_name || detailNode.name || detailNode.id)}
          onClose={() => setDetailNodeId(null)}
          onOpenNode={openNodeDetail}
          onOpenNewTask={openNewTaskForNode}
          onAddSuperior={onLinksChange ? applyAddLink : undefined}
          onRemoveLink={onLinksChange ? applyRemoveLink : undefined}
        />
      )}
    </div>
  );
}
