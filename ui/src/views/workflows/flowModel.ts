/** Rechenfunktionen des Ablauf-Editors: Vorlage lesen, ordnen, unverändert zurückschreiben. */

import type { TemplateNode, WorkflowTemplate } from "./contracts";

export const TILE = 156;
export const PITCH_X = 260;
export const PITCH_Y = 210;
const MARGIN = 40;
const GRID = 20;
/** Oben links stehen Name und Beschreibung des Ablaufs. */
const HEAD = 80;

/** Alle Angaben einer Station bleiben in `data`, auch solche, die der Editor nicht zeigt. */
export interface FlowNode {
  id: string;
  x: number;
  y: number;
  data: TemplateNode;
}

export type EdgeCondition = "on_success" | "always" | "on_failure";

export interface FlowEdge {
  from: string;
  to: string;
  condition: string;
  data_mode?: string;
  label?: string;
}

export interface Flow {
  id: string;
  title: string;
  description: string;
  nodes: FlowNode[];
  edges: FlowEdge[];
  /** Vorlage, aus der dieser Ablauf stammt; ihre übrigen Angaben gehen beim Speichern mit. */
  base: WorkflowTemplate | null;
  dirty: boolean;
}

export function emptyFlow(): Flow {
  return { id: `wf_${Date.now().toString(36)}`, title: "Neuer Ablauf", description: "", nodes: [], edges: [], base: null, dirty: false };
}

export const snap = (value: number): number => Math.max(GRID, Math.round(value / GRID) * GRID);

const text = (value: unknown): string => (value === undefined || value === null ? "" : String(value));

export function isGate(node: TemplateNode): boolean {
  return node.type === "gate" || node.require_hitl === true;
}

function placeOf(node: TemplateNode): { x: number; y: number } | null {
  const pos = node.position;
  const [x, y] = Array.isArray(pos) ? pos : pos ? [pos.x, pos.y] : [node.x, node.y];
  const point = { x: Number(x), y: Number(y) };
  return x !== undefined && y !== undefined && Number.isFinite(point.x) && Number.isFinite(point.y) ? point : null;
}

function edgesOf(tpl: WorkflowTemplate): FlowEdge[] {
  const edges: FlowEdge[] = [];
  const add = (edge: FlowEdge) => {
    if (edge.from && edge.to && !edges.some((e) => e.from === edge.from && e.to === edge.to)) edges.push(edge);
  };
  for (const raw of tpl.edges ?? []) {
    add({
      from: text(raw.from),
      to: text(raw.to),
      condition: text(raw.condition) || "on_success",
      data_mode: text(raw.data_mode) || undefined,
      label: text(raw.label) || undefined,
    });
  }
  for (const node of tpl.nodes ?? []) {
    for (const from of node.depends_on ?? []) add({ from, to: text(node.id), condition: "on_success" });
  }
  return edges;
}

export function flowFromTemplate(tpl: WorkflowTemplate): Flow {
  const edges = edgesOf(tpl);
  const raw = (tpl.nodes ?? []).map((node, index) => ({ node, id: text(node.id) || `step_${index + 1}`, place: placeOf(node) }));
  const nodes = raw.map(({ node, id, place }) => ({ id, x: place?.x ?? 0, y: place?.y ?? 0, data: { ...node, id } }));
  const placed = raw.every((entry) => entry.place) && isReadable(nodes, edges);
  return {
    id: tpl.id,
    title: tpl.title || tpl.id,
    description: tpl.description ?? "",
    nodes: placed ? nodes : arrange(nodes, edges),
    edges,
    base: tpl,
    dirty: false,
  };
}

/** Lesbar heißt: keine Kachel verdeckt eine andere und jede Linie führt nach unten. */
export function isReadable(nodes: ReadonlyArray<FlowNode>, edges: ReadonlyArray<FlowEdge>): boolean {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const down = edges.every(({ from, to }) => {
    const a = byId.get(from);
    const b = byId.get(to);
    return !a || !b || b.y >= a.y + TILE;
  });
  return down && nodes.every((a, i) => nodes.slice(i + 1).every((b) => Math.abs(a.x - b.x) >= TILE || Math.abs(a.y - b.y) >= TILE));
}

/** Ordnet von oben nach unten: jede Station steht unter allen, auf die sie wartet. */
export function arrange(nodes: ReadonlyArray<FlowNode>, edges: ReadonlyArray<FlowEdge>): FlowNode[] {
  const depth = new Map(nodes.map((n) => [n.id, 0]));
  for (let round = 0; round < nodes.length; round += 1) {
    let changed = false;
    for (const { from, to } of edges) {
      const above = depth.get(from);
      const own = depth.get(to);
      if (above === undefined || own === undefined || own > above) continue;
      depth.set(to, above + 1);
      changed = true;
    }
    if (!changed) break;
  }
  const rows: FlowNode[][] = [];
  for (const node of nodes) (rows[depth.get(node.id) ?? 0] ??= []).push(node);
  const filled = rows.filter(Boolean);
  const widest = Math.max(1, ...filled.map((row) => row.length));
  const spot = new Map<string, { x: number; y: number }>();
  filled.forEach((row, level) => {
    const left = MARGIN + ((widest - row.length) * PITCH_X) / 2;
    const middle = (node: FlowNode) => {
      const above = edges.filter((e) => e.to === node.id).flatMap((e) => spot.get(e.from)?.x ?? []);
      return above.length ? above.reduce((sum, x) => sum + x, 0) / above.length : 0;
    };
    [...row]
      .sort((a, b) => middle(a) - middle(b))
      .forEach((node, column) => spot.set(node.id, { x: snap(left + column * PITCH_X), y: snap(MARGIN + HEAD + level * PITCH_Y) }));
  });
  return nodes.map((node) => ({ ...node, ...spot.get(node.id)! }));
}

/** Freier Platz: unter der angegebenen Station, sonst unter allen anderen. */
export function freeSpot(nodes: ReadonlyArray<FlowNode>, below?: FlowNode | null): { x: number; y: number } {
  const lowest = nodes.reduce<FlowNode | null>((low, n) => (!low || n.y > low.y ? n : low), null);
  const anchor = below ?? lowest;
  if (!anchor) return { x: MARGIN, y: MARGIN + HEAD };
  const spot = { x: anchor.x, y: anchor.y + PITCH_Y };
  while (nodes.some((n) => Math.abs(n.x - spot.x) < TILE && Math.abs(n.y - spot.y) < TILE)) spot.x += PITCH_X;
  return spot;
}

/** Verhindert Kreise: `from` darf nicht schon hinter `to` stehen. */
export function linkProblem(edges: ReadonlyArray<FlowEdge>, from: string, to: string): "" | "same" | "double" | "circle" {
  if (from === to) return "same";
  if (edges.some((e) => e.from === from && e.to === to)) return "double";
  const seen = new Set([to]);
  const queue = [to];
  while (queue.length) {
    const current = queue.shift();
    for (const edge of edges) {
      if (edge.from !== current || seen.has(edge.to)) continue;
      if (edge.to === from) return "circle";
      seen.add(edge.to);
      queue.push(edge.to);
    }
  }
  return "";
}

/** Rechtwinklige Linie von unten nach oben, bei Umwegen am Rand der Kachel vorbei. */
export function flowPath(from: { x: number; y: number }, to: { x: number; y: number }): string {
  const x1 = from.x + TILE / 2;
  const y1 = from.y + TILE;
  const x2 = to.x + TILE / 2;
  const half = 24;
  if (to.y >= y1 + half && to.y - y1 <= PITCH_Y) return `M ${x1} ${y1} V ${to.y - half} H ${x2} V ${to.y}`;
  const channel = Math.max(from.x, to.x) + TILE + half;
  return `M ${x1} ${y1} V ${y1 + half} H ${channel} V ${to.y - half} H ${x2} V ${to.y}`;
}

/** Was der Server speichert: die Vorlage samt aller Angaben, die der Editor nicht zeigt. */
export function flowToPayload(flow: Flow): Record<string, unknown> {
  const base = flow.base ?? {};
  return {
    ...base,
    id: flow.id,
    title: flow.title.trim() || "Neuer Ablauf",
    description: flow.description.trim(),
    category: flow.base?.category || "Eigene Workflows",
    nodes: flow.nodes.map(({ id, x, y, data }) => {
      const { position: _position, ...rest } = data;
      return { ...rest, id, x, y, depends_on: flow.edges.filter((e) => e.to === id).map((e) => e.from) };
    }),
    edges: flow.edges,
  };
}

/** Kurzfassung als Mermaid-Diagramm, zum Einfügen in Notizen. */
export function flowToMermaid(flow: Flow): string {
  const safe = (id: string) => id.replace(/[^a-zA-Z0-9_]/g, "_");
  const lines = flow.nodes.map((n) => `  ${safe(n.id)}["${(n.data.title || n.id).replace(/"/g, "'")} (${n.data.type ?? "agent"})"]`);
  const links = flow.edges.map((e) => {
    const label = e.condition && e.condition !== "on_success" ? `|${e.condition}|` : "";
    return `  ${safe(e.from)} -->${label} ${safe(e.to)}`;
  });
  return ["flowchart TD", ...lines, ...links].join("\n");
}

/** Freie Kennung wie „agent_3“. */
export function nextId(nodes: ReadonlyArray<FlowNode>, type: string): string {
  const stem = type.replace(/[^a-z0-9_]/gi, "_");
  let count = nodes.length + 1;
  while (nodes.some((n) => n.id === `${stem}_${count}`)) count += 1;
  return `${stem}_${count}`;
}

const DRAFT_KEY = "archon_wf_flow_draft_v2";

export function saveDraft(flow: Flow): void {
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(flow));
  } catch {
    /* Ohne Speicherplatz geht nur der Entwurf beim Neuladen verloren. */
  }
}

export function loadDraft(): Flow | null {
  try {
    const flow = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY) ?? "null") as Flow | null;
    return flow && Array.isArray(flow.nodes) && Array.isArray(flow.edges) && flow.id ? flow : null;
  } catch {
    return null;
  }
}
