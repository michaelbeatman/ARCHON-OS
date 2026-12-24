/**
 * 1:1 Interaktiver Flowchart-Baum (Organigramm-Canvas) in React.
 *
 * Exakte Originalmaße aus `static/js/operations_kanban.js` (`w-44` = 176px × 168px):
 * - Punktraster-Canvas mit geschwungenen SVG-Bézier-Verbindungslinien
 * - Runde Porträt-Avatare (`w-11 h-11`), Role-Badges, 6×6-Ports oben/unten
 * - Pointer-Drag-&-Drop (Klick ohne Drag > 4px öffnet direkt das Agenten-Detail-Modal)
 * - „Öffnen“ öffnet das Detail-Modal; „+ Aufgabe“ öffnet das Neue-Aufgabe-Modal (`opsnewtask`)
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Eye, Network, Plus, UserCheck, X } from "lucide-react";
import { EmptyState } from "@/components/ui";
import type { OrgHierarchyData, OrgHierarchyNode } from "@/lib/api";
import type { TFn } from "./shared";

export const CARD_W = 176;
export const CARD_H = 168;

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
  const [detailNodeId, setDetailNodeId] = useState<string | null>(null);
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

  useEffect(() => {
    if (!detailNodeId) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === "Escape") setDetailNodeId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailNodeId]);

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
      if ((e.target as HTMLElement).closest("button")) return;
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
      <div className="relative min-w-full min-h-full" style={{ width: canvasSize.w, height: canvasSize.h }}>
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

        {/* Agenten-Kacheln (1:1 Originalmaß: w-44 = 176px × 168px) */}
        {nodes.map((node) => {
          const displayName = node.person_name || node.name || node.id;
          const subtitle = node.name && node.name !== displayName ? node.name : node.role || node.category || "";
          const badge = roleBadgeMeta(node);
          const avatarSrc = node.avatar || `/static/avatars/${encodeURIComponent(node.id)}.png`;
          const avatarOk = !brokenAvatars.has(node.id);
          const isSelected = selectedId === node.id || detailNodeId === node.id;
          const tasks = Number(node.active_tasks ?? 0);

          return (
            <div
              key={node.id}
              onPointerDown={(e) => handlePointerDown(e, node)}
              onPointerMove={handlePointerMove}
              onPointerUp={() => handlePointerUp(node.id)}
              style={{ left: node.x, top: node.y, width: CARD_W, height: CARD_H }}
              className={`absolute select-none rounded-2xl bg-[var(--ds-bg-surface)] border transition-shadow cursor-pointer flex flex-col justify-between shadow-sm hover:shadow-md hover:border-[var(--ds-accent)] ${
                isSelected ? "border-[var(--ds-accent)] ring-2 ring-[var(--ds-accent)]/25" : "border-[var(--ds-border)]"
              }`}
            >
              {/* Oberer Port */}
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[var(--surface-card)] border-2 border-slate-400 flex items-center justify-center shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              </span>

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
                    <div className="w-11 h-11 rounded-full bg-[var(--ds-bg-subtle)] dark:bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] dark:text-[var(--ds-accent)] flex items-center justify-center text-xs font-bold border-2 border-[var(--border-subtle)]">
                      {initialsOf(displayName)}
                    </div>
                  )}
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-[var(--surface-card)]" />
                </div>
                <p className="text-xs font-bold text-[var(--text-primary)] leading-tight truncate w-full px-0.5" title={displayName}>
                  {displayName}
                </p>
                <p className="text-xs font-mono font-sans! text-[var(--text-muted)] leading-tight truncate w-full px-0.5" title={subtitle}>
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

              {/* Unterer Port */}
              <span className="absolute -bottom-3 left-1/2 -translate-x-1/2 w-5 h-5 rounded-full bg-[var(--surface-card)] border-2 border-slate-400 flex items-center justify-center shadow-xs">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-500" />
              </span>
            </div>
          );
        })}
      </div>

      {/* Agenten-Knoten Detail-Modal (öffnet bei Card-Klick oder „Öffnen“) */}
      {detailNode && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDetailNodeId(null)}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-card)] shadow-2xl p-5 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {!brokenAvatars.has(detailNode.id) ? (
                  <img
                    src={detailNode.avatar || `/static/avatars/${encodeURIComponent(detailNode.id)}.png`}
                    alt={detailNode.person_name || detailNode.name || detailNode.id}
                    className="w-14 h-14 rounded-full object-cover border-2 border-[var(--border-subtle)] shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-[var(--ds-bg-subtle)] text-[var(--ds-accent)] flex items-center justify-center text-sm font-bold shrink-0">
                    {initialsOf(detailNode.person_name || detailNode.name || detailNode.id)}
                  </div>
                )}
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--text-primary)] truncate">
                    {detailNode.person_name || detailNode.name || detailNode.id}
                  </h3>
                  <p className="text-xs font-mono font-sans! text-[var(--text-muted)] truncate">
                    {detailNode.name || detailNode.role || detailNode.id}
                  </p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs font-mono font-sans!">
                      ID: {detailNode.id}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--surface-muted)] text-xs font-mono font-sans!">
                      Tier {detailNode.tier ?? 3}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[var(--ds-bg-subtle)] text-[var(--ds-success)] text-xs font-mono font-sans!">
                      {detailNode.active_tasks ?? 0} aktive Tasks
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailNodeId(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--surface-muted)] text-[var(--text-muted)] cursor-pointer"
                title="Schließen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs bg-[var(--surface-base)] rounded-xl p-3 border border-[var(--border-subtle)]">
              <div>
                <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] block">Domäne / Kategorie</span>
                <span className="font-medium text-[var(--text-primary)]">{detailNode.category || "—"}</span>
              </div>
              <div>
                <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] block">Modell / Provider</span>
                <span className="font-mono font-sans! text-xs text-[var(--text-primary)]">
                  {detailNode.model || "Standard"} {detailNode.provider ? `(${detailNode.provider})` : ""}
                </span>
              </div>
            </div>

            {/* Berichtslinien */}
            <div className="space-y-2 text-xs">
              <div>
                <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] flex items-center gap-1 mb-1">
                  <ArrowUpRight className="w-3 h-3" /> Berichtet an (Vorgesetzte)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(superiors.get(detailNode.id) ?? []).length === 0 ? (
                    <span className="text-xs text-[var(--text-muted)]">Oberste Führungsebene (Apex)</span>
                  ) : (
                    (superiors.get(detailNode.id) ?? []).map((pid) => {
                      const pn = nodeById.get(pid);
                      return (
                        <button
                          key={pid}
                          type="button"
                          onClick={() => openNodeDetail(pid)}
                          className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:border-[#d42a2b] text-xs font-medium cursor-pointer"
                        >
                          {pn?.person_name || pn?.name || pid}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              <div>
                <span className="text-xs font-mono font-sans! uppercase text-[var(--text-muted)] flex items-center gap-1 mb-1">
                  <ArrowDownRight className="w-3 h-3" /> Direktberichte (Unterstellte)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(subordinates.get(detailNode.id) ?? []).length === 0 ? (
                    <span className="text-xs text-[var(--text-muted)]">Keine direkt unterstellten Agenten</span>
                  ) : (
                    (subordinates.get(detailNode.id) ?? []).map((cid) => {
                      const cn = nodeById.get(cid);
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() => openNodeDetail(cid)}
                          className="px-2 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-base)] hover:border-[#d42a2b] text-xs font-medium cursor-pointer"
                        >
                          {cn?.person_name || cn?.name || cid}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <a
                href="/app/agenten-kader"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] text-xs font-medium text-[var(--text-primary)]"
              >
                <UserCheck className="w-3.5 h-3.5" />
                Im Agenten-Kader öffnen
              </a>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setDetailNodeId(null)}
                  className="px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] hover:bg-[var(--surface-muted)] text-xs font-medium cursor-pointer"
                >
                  Schließen
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const id = detailNode.id;
                    setDetailNodeId(null);
                    openNewTaskForNode(id);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#d42a2b] hover:bg-[#b82223] text-white text-xs font-semibold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Neue Aufgabe
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
