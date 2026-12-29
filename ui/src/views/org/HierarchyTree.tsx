/**
 * Organigramm als Zeichenfläche: quadratische Kacheln mit je einem Punkt oben
 * (berichtet an) und unten (führt). Kacheln lassen sich verschieben, Linien an
 * den Punkten ziehen, ein Klick auf eine Linie entfernt sie.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LayoutGrid, Maximize, Minus, Network, Plus } from "lucide-react";
import { Avatar, Button, Dot, EmptyState } from "@/components/ui";
import type { OrgHierarchyLink, OrgHierarchyNode } from "@/lib/api";
import { cn } from "@/lib/cn";
import { addHierarchyLink, removeHierarchyLink, resolvePortConnection, type PortSide } from "./orgHierarchyLinks";
import { linkPath, shortName, TILE } from "./orgLayout";
import { avatarOf, nameOf, roleOf } from "./people";

const ZOOM_MIN = 0.3;
const ZOOM_MAX = 1.4;
const ZOOM_STEP = 0.1;
const DRAG_THRESHOLD = 4;
const EDGE = 24;

export interface HierarchyTreeProps {
  nodes: OrgHierarchyNode[];
  links: OrgHierarchyLink[];
  selectedId: string | null;
  /** Suchtext; alle anderen Personen treten zurück. */
  query: string;
  /** Wechselt der Zähler, springt die Fläche zur gewählten Person. */
  revealTick: number;
  pausedIds: ReadonlySet<string>;
  /** Wartet auf einen Klick, der diese Person jemandem voranstellt. */
  linkFrom: string | null;
  onLinkFromDone: () => void;
  onSelect: (id: string) => void;
  /** Vor jeder Änderung, damit „Rückgängig“ den alten Stand kennt. */
  onBeforeChange: () => void;
  onNodesChange: (next: OrgHierarchyNode[]) => void;
  onLinksChange: (next: OrgHierarchyLink[]) => void;
  onArrange: () => void;
}

interface Connecting {
  id: string;
  side: PortSide;
  x: number;
  y: number;
  target: string | null;
}

export function matchesPerson(node: OrgHierarchyNode, query: string): boolean {
  const needle = query.trim().toLowerCase();
  return !needle || `${nameOf(node)} ${roleOf(node)} ${node.id}`.toLowerCase().includes(needle);
}

function targetUnder(clientX: number, clientY: number, exclude: string): string | null {
  for (const hit of document.elementsFromPoint(clientX, clientY)) {
    const id = hit.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
    if (id && id !== exclude) return id;
  }
  return null;
}

export function HierarchyTree({
  nodes,
  links,
  selectedId,
  query,
  revealTick,
  pausedIds,
  linkFrom,
  onLinkFromDone,
  onSelect,
  onBeforeChange,
  onNodesChange,
  onLinksChange,
  onArrange,
}: HierarchyTreeProps) {
  const [zoom, setZoom] = useState(0.7);
  const [hoverLink, setHoverLink] = useState<string | null>(null);
  const [connecting, setConnecting] = useState<Connecting | null>(null);
  const [notice, setNotice] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const size = useMemo(
    () => ({
      w: Math.max(...nodes.map((n) => n.x + TILE)) + EDGE,
      h: Math.max(...nodes.map((n) => n.y + TILE)) + EDGE,
    }),
    [nodes],
  );
  const hasNodes = nodes.length > 0;

  // Beim ersten Sichtbarwerden so groß zeigen, dass die Breite passt.
  const fitted = useRef(false);
  useEffect(() => {
    const box = scrollRef.current;
    if (!box || fitted.current) return;
    const watch = new ResizeObserver(() => {
      if (fitted.current || !box.clientWidth) return;
      fitted.current = true;
      setZoom(Math.min(1, Math.max(0.6, box.clientWidth / size.w)));
      watch.disconnect();
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [hasNodes, size.w]);

  const showAll = () => {
    const box = scrollRef.current;
    if (!box) return;
    setZoom(Math.max(ZOOM_MIN, Math.min(1, box.clientWidth / size.w, box.clientHeight / size.h)));
    box.scrollTo({ left: 0, top: 0 });
  };

  useEffect(() => {
    const box = scrollRef.current;
    const node = selectedId ? byId.get(selectedId) : null;
    if (!revealTick || !box || !node) return;
    box.scrollTo({
      left: (node.x + TILE / 2) * zoom - box.clientWidth / 2,
      top: (node.y + TILE / 2) * zoom - box.clientHeight / 2,
      behavior: "smooth",
    });
    // Nur auf ausdrücklichen Sprung reagieren, nicht auf jedes Verschieben.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealTick]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const addLink = useCallback(
    (from: string, to: string) => {
      const result = addHierarchyLink(links, from, to);
      if (result.error === "cycle") setNotice("Das geht nicht: Beide würden sich dann gegenseitig führen.");
      else if (result.error === "duplicate") setNotice("Diese Verbindung gibt es schon.");
      else if (!result.error) {
        onBeforeChange();
        onLinksChange(result.links);
      }
    },
    [links, onBeforeChange, onLinksChange],
  );

  const removeLink = (from: string, to: string) => {
    onBeforeChange();
    onLinksChange(removeHierarchyLink(links, from, to));
    setHoverLink(null);
  };

  const toCanvas = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect ? { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom } : { x: 0, y: 0 };
  };

  const startConnect = (e: React.PointerEvent<HTMLButtonElement>, node: OrgHierarchyNode, side: PortSide) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setConnecting({ id: node.id, side, ...toCanvas(e.clientX, e.clientY), target: null });
  };
  const moveConnect = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!connecting) return;
    setConnecting({ ...connecting, ...toCanvas(e.clientX, e.clientY), target: targetUnder(e.clientX, e.clientY, connecting.id) });
  };
  const endConnect = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!connecting) return;
    const target = targetUnder(e.clientX, e.clientY, connecting.id);
    const link = target ? resolvePortConnection(connecting.id, connecting.side, target) : null;
    setConnecting(null);
    if (link) addLink(link.from, link.to);
  };

  const startDrag = (e: React.PointerEvent<HTMLDivElement>, node: OrgHierarchyNode) => {
    if ((e.target as HTMLElement).closest("[data-port]")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: node.id, x: e.clientX, y: e.clientY, left: node.x, top: node.y, moved: false };
  };
  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
    if (!d.moved) onBeforeChange();
    d.moved = true;
    const x = Math.max(16, Math.round(d.left + dx / zoom));
    const y = Math.max(16, Math.round(d.top + dy / zoom));
    onNodesChange(nodes.map((n) => (n.id === d.id ? { ...n, x, y } : n)));
  };
  const pick = (id: string) => {
    if (linkFrom && linkFrom !== id) {
      addLink(linkFrom, id);
      onLinkFromDone();
      return;
    }
    onSelect(id);
  };
  const endDrag = (id: string) => {
    const moved = drag.current?.moved;
    drag.current = null;
    if (!moved) pick(id);
  };

  if (!hasNodes) {
    return (
      <EmptyState
        icon={<Network className="w-4 h-4" />}
        title="Noch keine Personen im Organigramm"
        description="Über das Auswahlfeld oben kannst du mit den sechs Standard-Teams beginnen."
      />
    );
  }

  const source = connecting ? byId.get(connecting.id) : null;
  const waiting = linkFrom ? byId.get(linkFrom) : null;

  return (
    <div className="relative h-full min-h-[420px] overflow-hidden rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-page)]">
      <div
        ref={scrollRef}
        className="h-full overflow-auto bg-[radial-gradient(var(--ds-border)_1px,transparent_1px)] [background-size:20px_20px]"
      >
        <div style={{ width: size.w * zoom, height: size.h * zoom + 56 }}>
          <div
            ref={canvasRef}
            className="relative origin-top-left"
            style={{ width: size.w, height: size.h, transform: `scale(${zoom})` }}
          >
            <svg width={size.w} height={size.h} className="absolute inset-0 overflow-visible">
              {links.map((link) => {
                const from = byId.get(link.from);
                const to = byId.get(link.to);
                if (!from || !to) return null;
                const key = `${link.from}>${link.to}`;
                const d = linkPath(from, to);
                return (
                  <g key={key}>
                    <path
                      d={d}
                      fill="none"
                      strokeWidth={hoverLink === key ? 3 : 1.6}
                      className={hoverLink === key ? "stroke-red-600" : "stroke-[var(--ds-border-strong,#b8bcc4)]"}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      pointerEvents="stroke"
                      className="cursor-pointer"
                      onMouseEnter={() => setHoverLink(key)}
                      onMouseLeave={() => setHoverLink(null)}
                      onClick={() => removeLink(link.from, link.to)}
                    >
                      <title>{`Verbindung entfernen: ${nameOf(from)} führt ${nameOf(to)}`}</title>
                    </path>
                  </g>
                );
              })}
              {source && connecting ? (
                <line
                  x1={source.x + TILE / 2}
                  y1={connecting.side === "out" ? source.y + TILE : source.y}
                  x2={connecting.x}
                  y2={connecting.y}
                  strokeWidth={2.4}
                  strokeDasharray="6 5"
                  className="stroke-[var(--ds-text-primary)]"
                />
              ) : null}
            </svg>

            {nodes.map((node) => {
              const name = nameOf(node);
              const marked = connecting?.target === node.id || selectedId === node.id;
              const port = (side: PortSide) => (
                <button
                  type="button"
                  data-port={side}
                  data-node-id={node.id}
                  onPointerDown={(e) => startConnect(e, node, side)}
                  onPointerMove={moveConnect}
                  onPointerUp={endConnect}
                  onPointerCancel={() => setConnecting(null)}
                  title={side === "in" ? "Zum Vorgesetzten ziehen" : "Zu einer unterstellten Person ziehen"}
                  aria-label={side === "in" ? `${name}: Vorgesetzten verbinden` : `${name}: unterstellte Person verbinden`}
                  className={cn(
                    "absolute left-1/2 grid h-[18px] w-[18px] -translate-x-1/2 cursor-crosshair touch-none place-items-center rounded-full border-[1.5px] border-[var(--ds-text-muted)] bg-[var(--ds-bg-surface)] transition-transform hover:scale-125 hover:border-[var(--ds-text-primary)]",
                    side === "in" ? "-top-[9px]" : "-bottom-[9px]",
                  )}
                >
                  <span className="pointer-events-none h-[6px] w-[6px] rounded-full bg-[var(--ds-text-primary)]" />
                </button>
              );
              return (
                <div
                  key={node.id}
                  data-node-id={node.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={selectedId === node.id}
                  title={`${name}\n${roleOf(node)}`}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    pick(node.id);
                  }}
                  onPointerDown={(e) => startDrag(e, node)}
                  onPointerMove={moveDrag}
                  onPointerUp={() => endDrag(node.id)}
                  onPointerCancel={() => {
                    drag.current = null;
                  }}
                  style={{ left: node.x, top: node.y, width: TILE, height: TILE }}
                  className={cn(
                    "absolute flex cursor-pointer touch-none select-none flex-col items-center justify-center rounded-[14px] border-2 bg-[var(--ds-bg-surface)] px-2 text-center transition-[border-color,opacity] hover:border-[var(--ds-text-muted)]",
                    marked ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                    !matchesPerson(node, query) && "opacity-25",
                  )}
                >
                  {port("in")}
                  <span className="pointer-events-none relative">
                    <Avatar src={avatarOf(node)} name={name} size={58} />
                    <Dot
                      tone={pausedIds.has(node.id) ? "bad" : "ok"}
                      className="absolute right-0 bottom-0 h-3.5! w-3.5! border-2 border-[var(--ds-bg-surface)]"
                    />
                  </span>
                  <span className="pointer-events-none mt-2 w-full truncate text-[16.5px] font-semibold text-[var(--ds-text-primary)]">
                    {shortName(name)}
                  </span>
                  <span className="pointer-events-none w-full truncate text-[14px] text-[var(--ds-text-muted)]">{roleOf(node)}</span>
                  {port("out")}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {notice || waiting ? (
        <div
          role="status"
          className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-[13px] shadow-[var(--ds-shadow-md)]"
        >
          {notice || `Klick auf die Person, die an ${nameOf(waiting!)} berichten soll.`}
          {!notice && (
            <button type="button" onClick={onLinkFromDone} className="cursor-pointer font-semibold hover:underline">
              Abbrechen
            </button>
          )}
        </div>
      ) : null}

      <div className="absolute bottom-3 left-3 flex items-center gap-2">
        <Button size="sm" variant="secondary" aria-label="Verkleinern" onClick={() => setZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}>
          <Minus className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="secondary" aria-label="Vergrößern" onClick={() => setZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}>
          <Plus className="h-3.5 w-3.5" />
        </Button>
        <Button size="sm" variant="secondary" onClick={showAll}>
          <Maximize className="h-3.5 w-3.5" />
          Alles zeigen
        </Button>
        <Button size="sm" variant="secondary" onClick={onArrange} title="Alle Kacheln sauber am Raster ausrichten">
          <LayoutGrid className="h-3.5 w-3.5" />
          Ordnen
        </Button>
      </div>
    </div>
  );
}
