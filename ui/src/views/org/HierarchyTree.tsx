/**
 * 1:1 Interaktiver Flowchart-Baum (Organigramm-Canvas) in React.
 *
 * Rendert `OrgHierarchyNode[]` + `OrgHierarchyLink[]` auf einem scrollbaren
 * Punktraster-Canvas mit geschwungenen SVG-Bézier-Verbindungslinien,
 * runden Porträt-Avataren, Role-Badges (Lead / Apex / Specialist),
 * „Öffnen“- & „+ Aufgabe“-Buttons sowie Pointer-Drag-&-Drop.
 */

import React, { useCallback, useMemo, useRef, useState } from "react";
import { Eye, Network, Plus } from "lucide-react";
import { EmptyState } from "@/components/ui";
import type { OrgHierarchyData, OrgHierarchyNode } from "@/lib/api";
import type { TFn } from "./shared";

export const CARD_W = 216;
export const CARD_H = 178;

/** Entfernt doppelte Links und Selbstverweise — der Server filtert genauso. */
export function sanitizeLinks(
  links: ReadonlyArray<{ from: string; to: string }>,
): Array<{ from: string; to: string }> {
  const seen = new Set<string>();
  const out: Array<{ from: string; to: string }> = [];
  for (const link of links) {
    const from = String(link?.from ?? "").trim();
    const to = String(link?.to ?? "").trim();
    if (!from || !to || from === to) continue;
    const key = `${from}→${to}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ from, to });
  }
  return out;
}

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

/** Vorgesetzte je Knoten-ID aus den Links (`to` berichtet an `from`). */
export function superiorMap(
  links: ReadonlyArray<{ from: string; to: string }>,
): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    const list = map.get(link.to) ?? [];
    if (!list.includes(link.from)) list.push(link.from);
    map.set(link.to, list);
  }
  return map;
}

/** Auto-Layout-Fallback, falls Knoten keine gültigen x/y-Koordinaten haben. */
export function ensureNodePositions(nodes: ReadonlyArray<OrgHierarchyNode>): OrgHierarchyNode[] {
  const hasCoords = nodes.some((n) => Number.isFinite(n.x) && Number.isFinite(n.y) && (n.x > 0 || n.y > 0));
  if (hasCoords) return nodes.map((n) => ({ ...n, x: Number(n.x) || 40, y: Number(n.y) || 40 }));
  const tiers = groupNodesByTier(nodes);
  const out: OrgHierarchyNode[] = [];
  tiers.forEach((group, rowIdx) => {
    group.nodes.forEach((node, colIdx) => {
      out.push({ ...node, x: 40 + colIdx * (CARD_W + 28), y: 40 + rowIdx * (CARD_H + 80) });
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
      ? { label: "★ Lead", cls: "bg-rose-50 text-rose-600 border-rose-200" }
      : { label: "Apex", cls: "bg-amber-50 text-amber-700 border-amber-200" };
  }
  if (tier === 2 || roleLow.includes("lead") || roleLow.includes("chief") || roleLow.includes("head")) {
    return { label: "★ Lead", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" };
  }
  return { label: "Specialist", cls: "bg-orange-50 text-orange-700 border-orange-200" };
}

export interface HierarchyTreeProps {
  t: TFn;
  lang: string;
  hierarchyData: OrgHierarchyData | null;
  nodesOverride?: OrgHierarchyNode[] | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onNodesChange?: (next: OrgHierarchyNode[]) => void;
}

export function HierarchyTree({
  t,
  hierarchyData,
  nodesOverride,
  selectedId,
  onSelect,
  onNodesChange,
}: HierarchyTreeProps) {
  const nodes = useMemo(
    () => ensureNodePositions(nodesOverride ?? hierarchyData?.nodes ?? []),
    [nodesOverride, hierarchyData?.nodes],
  );
  const links = useMemo(() => sanitizeLinks(hierarchyData?.links ?? []), [hierarchyData?.links]);
  const [brokenAvatars, setBrokenAvatars] = useState<Set<string>>(() => new Set());
  const dragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  const nodeById = useMemo(() => {
    const m = new Map<string, OrgHierarchyNode>();
    for (const n of nodes) m.set(n.id, n);
    return m;
  }, [nodes]);

  const canvasSize = useMemo(() => {
    let maxX = Number(hierarchyData?.canvas_width || 1280);
    let maxY = Number(hierarchyData?.canvas_height || 760);
    for (const n of nodes) {
      maxX = Math.max(maxX, n.x + CARD_W + 80);
      maxY = Math.max(maxY, n.y + CARD_H + 80);
    }
    return { w: maxX, h: maxY };
  }, [nodes, hierarchyData?.canvas_width, hierarchyData?.canvas_height]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>, node: OrgHierarchyNode) => {
      if ((e.target as HTMLElement).closest("button")) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { id: node.id, startX: e.clientX, startY: e.clientY, origX: node.x, origY: node.y };
      onSelect(node.id);
    },
    [onSelect],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const d = dragRef.current;
      if (!d || !onNodesChange) return;
      const nx = Math.max(16, Math.round(d.origX + (e.clientX - d.startX)));
      const ny = Math.max(16, Math.round(d.origY + (e.clientY - d.startY)));
      onNodesChange(nodes.map((n) => (n.id === d.id ? { ...n, x: nx, y: ny } : n)));
    },
    [nodes, onNodesChange],
  );

  const handlePointerUp = useCallback(() => {
    dragRef.current = null;
  }, []);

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

  return (
    <div className="relative w-full h-[68vh] min-h-[520px] overflow-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-base)] bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px]">
      <div className="relative" style={{ width: canvasSize.w, height: canvasSize.h }}>
        {/* SVG Bézier-Verbindungslinien */}
        <svg
          width={canvasSize.w}
          height={canvasSize.h}
          className="absolute inset-0 pointer-events-none"
          aria-hidden="true"
        >
          {links.map((lk) => {
            const p = nodeById.get(lk.from);
            const c = nodeById.get(lk.to);
            if (!p || !c) return null;
            const x1 = p.x + CARD_W / 2;
            const y1 = p.y + CARD_H;
            const x2 = c.x + CARD_W / 2;
            const y2 = c.y;
            const midY = y1 + (y2 - y1) * 0.5;
            const d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
            return (
              <path
                key={`${lk.from}->${lk.to}`}
                d={d}
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                className="text-zinc-500/75 dark:text-zinc-400/75"
              />
            );
          })}
        </svg>

        {/* Agenten-Kacheln */}
        {nodes.map((node) => {
          const displayName = node.person_name || node.name || node.id;
          const subtitle = node.name && node.name !== displayName ? node.name : node.role || node.category || "";
          const badge = roleBadgeMeta(node);
          const avatarSrc = node.avatar || `/static/avatars/${encodeURIComponent(node.id)}.png`;
          const avatarOk = !brokenAvatars.has(node.id);
          const isSelected = selectedId === node.id;
          const tasks = Number(node.active_tasks ?? 0);

          return (
            <div
              key={node.id}
              onPointerDown={(e) => handlePointerDown(e, node)}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              style={{ left: node.x, top: node.y, width: CARD_W, height: CARD_H }}
              className={`absolute select-none rounded-2xl bg-[var(--surface-card)] border transition-shadow cursor-grab active:cursor-grabbing flex flex-col justify-between p-2.5 shadow-sm hover:shadow-md ${
                isSelected ? "border-indigo-500 ring-2 ring-indigo-500/25" : "border-zinc-200 dark:border-zinc-700"
              }`}
            >
              {/* Oberer Port */}
              <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white dark:bg-zinc-900 border-2 border-zinc-400" />

              {/* Kopfzeile: Badge + Tasks */}
              <div className="flex items-center justify-between gap-1">
                <span className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold leading-none ${badge.cls}`}>
                  {badge.label}
                </span>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {tasks} {tasks === 1 ? "Task" : "Tasks"}
                </span>
              </div>

              {/* Porträt-Avatar + Name */}
              <div className="flex flex-col items-center text-center gap-1 my-1">
                <div className="relative">
                  {avatarOk ? (
                    <img
                      src={avatarSrc}
                      alt={displayName}
                      onError={() => setBrokenAvatars((prev) => new Set(prev).add(node.id))}
                      className="w-12 h-12 rounded-full object-cover border-2 border-white dark:border-zinc-800 shadow-xs bg-zinc-100"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-200 flex items-center justify-center text-xs font-bold border-2 border-white dark:border-zinc-800">
                      {initialsOf(displayName)}
                    </div>
                  )}
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-zinc-900" />
                </div>
                <p className="text-[12px] font-bold text-[var(--text-primary)] leading-tight truncate w-full px-1" title={displayName}>
                  {displayName}
                </p>
                <p className="text-[10px] text-[var(--text-muted)] leading-tight truncate w-full px-1" title={subtitle}>
                  {subtitle || "—"}
                </p>
              </div>

              {/* Action-Buttons: Öffnen + Aufgabe */}
              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    onSelect(node.id);
                    window.dispatchEvent(
                      new CustomEvent("archon:open-dialog", { detail: { name: "openOrgNodeDetailModal", args: [node.id] } }),
                    );
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-[var(--surface-base)] hover:bg-[var(--surface-muted)] text-[10.5px] font-semibold text-[var(--text-primary)] cursor-pointer"
                >
                  <Eye className="w-3 h-3 text-rose-500" />
                  <span>Öffnen</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    window.dispatchEvent(
                      new CustomEvent("archon:open-dialog", { detail: { name: "openNewTaskModal", args: [node.id] } }),
                    );
                  }}
                  className="inline-flex items-center justify-center gap-1 py-1 px-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-semibold cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Aufgabe</span>
                </button>
              </div>

              {/* Unterer Port */}
              <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-white dark:bg-zinc-900 border-2 border-zinc-400" />
            </div>
          );
        })}
      </div>
    </div>
  );
}
