/**
 * Zeichenfläche des Ablauf-Editors: quadratische Stationen wie im Organigramm,
 * mit einem Punkt oben (Eingang) und unten (Ausgang). Ablauf von oben nach unten.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pencil } from "lucide-react";
import { Avatar } from "@/components/ui";
import { CanvasPort, tileUnder, ZOOM_MIN, ZoomBar, type PortSide } from "@/components/ui/Canvas";
import { cn } from "@/lib/cn";
import type { ChatProfile } from "@/views/chatProfiles";
import { shortName } from "@/views/org/orgLayout";
import { blockName, iconOf, type Block, type BlockChoice } from "./blocks";
import { flowPath, isGate, linkProblem, snap, TILE, type Flow, type FlowEdge, type FlowNode } from "./flowModel";

export const DRAG_TYPE = "application/x-archon-wf-node";
const DRAG_THRESHOLD = 4;
const EDGE = 40;

const PROBLEMS = {
  same: "",
  double: "Diese Verbindung gibt es schon.",
  circle: "Das geht nicht: Der Ablauf würde sich im Kreis drehen.",
};

export type Selection = { node: string } | { from: string; to: string } | null;

export interface FlowCanvasProps {
  flow: Flow;
  selection: Selection;
  people: ReadonlyMap<string, ChatProfile>;
  blocks: ReadonlyArray<Block>;
  /** Wechselt der Wert, passt sich die Ansicht an den Ablauf an. */
  fitKey: string;
  onSelect: (next: Selection) => void;
  onChange: (patch: Partial<Flow>) => void;
  onDropBlock: (choice: BlockChoice["label"] | string, x: number, y: number) => void;
}

interface Connecting {
  id: string;
  side: PortSide;
  x: number;
  y: number;
  target: string | null;
}

function subline(node: FlowNode, people: ReadonlyMap<string, ChatProfile>, blocks: ReadonlyArray<Block>): string {
  const type = node.data.type ?? "agent";
  if (type === "gate") return "wartet auf dich";
  if (type === "fanout") {
    const count = Array.isArray(node.data.branches) ? node.data.branches.length : 0;
    return count ? `${count} Personen gleichzeitig` : "noch niemand gewählt";
  }
  if (type !== "agent") return blockName(type, blocks);
  const person = people.get(String(node.data.agent_id ?? ""));
  return person?.person_name || person?.name || "Archon";
}

function StationFace({ node, people }: { node: FlowNode; people: ReadonlyMap<string, ChatProfile> }) {
  const person = node.data.type === "agent" || !node.data.type ? people.get(String(node.data.agent_id ?? "")) : undefined;
  if (person && (person.avatar_url || person.avatar)) {
    return <Avatar src={person.avatar_url || person.avatar} name={person.person_name || person.name || person.id} size={58} />;
  }
  const Icon = iconOf(node.data);
  return (
    <span className="grid h-[58px] w-[58px] place-items-center rounded-full bg-[var(--ds-bg-subtle)]">
      <Icon className={cn("h-6 w-6", node.data.type === "gate" ? "text-amber-700 dark:text-amber-300" : "text-[var(--ds-text-secondary)]")} />
    </span>
  );
}

export function FlowCanvas({ flow, selection, people, blocks, fitKey, onSelect, onChange, onDropBlock }: FlowCanvasProps) {
  const { nodes, edges } = flow;
  const [zoom, setZoom] = useState(0.8);
  const [connecting, setConnecting] = useState<Connecting | null>(null);
  const [notice, setNotice] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ id: string; x: number; y: number; left: number; top: number; moved: boolean } | null>(null);

  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const size = {
    w: Math.max(0, ...nodes.map((n) => n.x + TILE)) + EDGE,
    h: Math.max(0, ...nodes.map((n) => n.y + TILE)) + EDGE,
  };
  const latest = useRef(size);
  latest.current = size;

  // Beim Öffnen eines Ablaufs so groß zeigen, dass die Breite passt.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    const watch = new ResizeObserver(() => {
      if (!box.clientWidth) return;
      setZoom(Math.min(0.9, Math.max(0.55, box.clientWidth / latest.current.w)));
      box.scrollTo({ left: 0, top: 0 });
      watch.disconnect();
    });
    watch.observe(box);
    return () => watch.disconnect();
  }, [fitKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const showAll = () => {
    const box = scrollRef.current;
    if (!box) return;
    setZoom(Math.max(ZOOM_MIN, Math.min(1, box.clientWidth / size.w, box.clientHeight / size.h)));
    box.scrollTo({ left: 0, top: 0 });
  };

  const toCanvas = (clientX: number, clientY: number) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return rect ? { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom } : { x: 0, y: 0 };
  };

  const endConnect = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!connecting) return;
    const target = tileUnder(e.clientX, e.clientY, connecting.id);
    setConnecting(null);
    if (!target) return;
    const [from, to] = connecting.side === "out" ? [connecting.id, target] : [target, connecting.id];
    const problem = linkProblem(edges, from, to);
    if (problem) setNotice(PROBLEMS[problem]);
    else onChange({ edges: [...edges, { from, to, condition: "on_success" }] });
  };

  const moveDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) <= DRAG_THRESHOLD) return;
    d.moved = true;
    const spot = { x: snap(d.left + dx / zoom), y: snap(d.top + dy / zoom) };
    onChange({ nodes: nodes.map((n) => (n.id === d.id ? { ...n, ...spot } : n)) });
  };

  const isEdge = (edge: FlowEdge) => Boolean(selection && "from" in selection && selection.from === edge.from && selection.to === edge.to);
  const source = connecting ? byId.get(connecting.id) : null;

  return (
    <div className="relative h-full min-h-[420px] overflow-hidden rounded-[12px] border border-[var(--ds-border)] bg-[var(--ds-bg-page)]">
      <div
        ref={scrollRef}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const label = e.dataTransfer.getData(DRAG_TYPE);
          const spot = toCanvas(e.clientX, e.clientY);
          if (label) onDropBlock(label, snap(spot.x - TILE / 2), snap(spot.y - TILE / 2));
        }}
        onClick={() => onSelect(null)}
        className="h-full overflow-auto bg-[radial-gradient(var(--ds-border)_1px,transparent_1px)] [background-size:20px_20px]"
      >
        <div className="min-h-full min-w-full" style={{ width: size.w * zoom, height: size.h * zoom + 56 }}>
          <div ref={canvasRef} className="relative origin-top-left" style={{ width: size.w, height: size.h, transform: `scale(${zoom})` }}>
            <svg width={size.w} height={size.h} className="absolute inset-0 overflow-visible">
              {edges.map((edge) => {
                const from = byId.get(edge.from);
                const to = byId.get(edge.to);
                if (!from || !to) return null;
                const d = flowPath(from, to);
                const chosen = isEdge(edge);
                return (
                  <g key={`${edge.from}>${edge.to}`} className="group">
                    <path
                      d={d}
                      fill="none"
                      strokeWidth={chosen ? 3 : 2}
                      strokeDasharray={edge.condition === "on_failure" ? "6 5" : undefined}
                      className={cn(
                        chosen ? "stroke-[var(--ds-text-primary)]" : "stroke-[var(--ds-border-strong,#b8bcc4)] group-hover:stroke-[var(--ds-text-muted)]",
                      )}
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={14}
                      pointerEvents="stroke"
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ from: edge.from, to: edge.to });
                      }}
                    >
                      <title>Verbindung bearbeiten oder entfernen</title>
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
              const name = node.data.title || node.id;
              const chosen = connecting?.target === node.id || Boolean(selection && "node" in selection && selection.node === node.id);
              const port = (side: PortSide) => (
                <CanvasPort
                  side={side}
                  data-node-id={node.id}
                  title={side === "in" ? "Zur Station davor ziehen" : "Zur nächsten Station ziehen"}
                  aria-label={`${name}: ${side === "in" ? "mit der Station davor" : "mit der nächsten Station"} verbinden`}
                  onPointerDown={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setConnecting({ id: node.id, side, ...toCanvas(e.clientX, e.clientY), target: null });
                  }}
                  onPointerMove={(e) => {
                    if (connecting) setConnecting({ ...connecting, ...toCanvas(e.clientX, e.clientY), target: tileUnder(e.clientX, e.clientY, node.id) });
                  }}
                  onPointerUp={endConnect}
                  onPointerCancel={() => setConnecting(null)}
                />
              );
              return (
                <div
                  key={node.id}
                  data-node-id={node.id}
                  role="button"
                  tabIndex={0}
                  aria-pressed={chosen}
                  title={name}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    onSelect({ node: node.id });
                  }}
                  onPointerDown={(e) => {
                    if ((e.target as HTMLElement).closest("[data-port]")) return;
                    e.currentTarget.setPointerCapture(e.pointerId);
                    drag.current = { id: node.id, x: e.clientX, y: e.clientY, left: node.x, top: node.y, moved: false };
                  }}
                  onPointerMove={moveDrag}
                  onPointerUp={() => {
                    const moved = drag.current?.moved;
                    if (drag.current && !moved) onSelect({ node: node.id });
                    drag.current = null;
                  }}
                  onPointerCancel={() => {
                    drag.current = null;
                  }}
                  style={{ left: node.x, top: node.y, width: TILE, height: TILE }}
                  className={cn(
                    "absolute flex cursor-pointer touch-none select-none flex-col items-center justify-center rounded-[14px] border-2 bg-[var(--ds-bg-surface)] px-2 text-center transition-[border-color] hover:border-[var(--ds-text-muted)]",
                    chosen ? "border-[var(--ds-text-primary)]" : "border-[var(--ds-border)]",
                  )}
                >
                  {port("in")}
                  <span className="pointer-events-none relative">
                    <StationFace node={node} people={people} />
                    {isGate(node.data) && node.data.type !== "gate" ? (
                      <span title="Wartet vorher auf deine Freigabe" className="absolute -right-0.5 -bottom-0.5 h-4 w-4 rounded-full border-2 border-[var(--ds-bg-surface)] bg-amber-500" />
                    ) : null}
                  </span>
                  <span className="pointer-events-none mt-1.5 line-clamp-2 w-full text-[15px] leading-tight font-semibold text-[var(--ds-text-primary)]">{name}</span>
                  <span className="pointer-events-none mt-0.5 w-full truncate text-[13px] text-[var(--ds-text-muted)]">{shortName(subline(node, people, blocks), 22)}</span>
                  {port("out")}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="absolute top-3 left-4 max-w-[min(480px,70%)] rounded-[8px] bg-[var(--ds-bg-page)]/85">
        <span className="flex items-center gap-1.5">
          <input
            value={flow.title}
            onChange={(e) => onChange({ title: e.target.value })}
            aria-label="Name des Ablaufs"
            placeholder="Name des Ablaufs"
            size={Math.min(44, Math.max(8, flow.title.length + 1))}
            className="min-w-0 rounded-[6px] bg-transparent px-1 text-[16px] font-semibold text-[var(--ds-text-primary)] outline-none hover:bg-[var(--ds-bg-subtle)] focus:bg-[var(--ds-bg-subtle)]"
          />
          <Pencil aria-hidden className="h-3.5 w-3.5 shrink-0 text-[var(--ds-text-muted)]" />
        </span>
        <input
          value={flow.description}
          onChange={(e) => onChange({ description: e.target.value })}
          aria-label="Kurzbeschreibung"
          placeholder="Kurz beschreiben, was der Ablauf tut"
          title={flow.description}
          className="w-[min(440px,60vw)] max-w-full truncate rounded-[6px] bg-transparent px-1 text-[13px] text-[var(--ds-text-muted)] outline-none hover:bg-[var(--ds-bg-subtle)] focus:bg-[var(--ds-bg-subtle)]"
        />
      </div>

      {nodes.length === 0 ? (
        <p className="pointer-events-none absolute inset-0 grid place-items-center px-8 text-center text-[13px] text-[var(--ds-text-muted)]">
          Klicke links auf einen Baustein oder ziehe ihn hierher.
        </p>
      ) : null}

      {notice ? (
        <div role="status" className="absolute top-3 left-1/2 -translate-x-1/2 rounded-[10px] border border-[var(--ds-border)] bg-[var(--ds-bg-surface)] px-3 py-2 text-[13px] shadow-[var(--ds-shadow-md)]">
          {notice}
        </div>
      ) : null}

      <ZoomBar onZoom={setZoom} onShowAll={showAll} />
    </div>
  );
}
