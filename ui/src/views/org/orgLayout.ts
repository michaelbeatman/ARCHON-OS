/** Reine Rechenfunktionen für das Organigramm: Plätze, Linien, eigene Hierarchien. */

import type { OrgHierarchyData, OrgHierarchyLink, OrgHierarchyNode } from "@/lib/api";

export const TILE = 156;
export const PITCH = 180;
const GAP = PITCH - TILE;
const GRID = 20;
const MARGIN = 20;

/** Gruppiert Knoten nach `tier` (1–3), aufsteigend; fehlendes Tier → 3. */
function nodesByTier(nodes: ReadonlyArray<OrgHierarchyNode>): OrgHierarchyNode[][] {
  const rows: OrgHierarchyNode[][] = [[], [], []];
  for (const node of nodes) {
    const raw = Number(node.tier);
    const tier = Number.isFinite(raw) ? Math.min(3, Math.max(1, Math.round(raw))) : 3;
    rows[tier - 1]!.push(node);
  }
  return rows
    .filter((row) => row.length > 0)
    .map((row) => row.sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id)));
}

/** Auto-Layout-Fallback, falls Knoten keine gültigen x/y-Koordinaten haben. */
export function ensurePositions(nodes: ReadonlyArray<OrgHierarchyNode>): OrgHierarchyNode[] {
  const hasCoords = nodes.some((n) => Number.isFinite(n.x) && Number.isFinite(n.y) && (n.x > 0 || n.y > 0));
  if (hasCoords) return nodes.map((n) => ({ ...n, x: Number(n.x) || 40, y: Number(n.y) || 40 }));
  return nodesByTier(nodes).flatMap((row, r) =>
    row.map((node, c) => ({ ...node, x: MARGIN + c * PITCH, y: MARGIN + r * (PITCH + 60) })),
  );
}

type Spot = { x: number; y: number };

function covers(a: Spot, b: Spot): boolean {
  return Math.abs(a.x - b.x) < TILE && Math.abs(a.y - b.y) < TILE;
}

/**
 * Kacheln, die eine andere verdecken, bekommen einen freien Platz: wer keine
 * Verbindung hat, in der obersten Reihe, alle anderen weiter unten in ihrer Spalte.
 */
export function separateOverlaps(
  nodes: ReadonlyArray<OrgHierarchyNode>,
  links: ReadonlyArray<OrgHierarchyLink>,
): OrgHierarchyNode[] {
  const linked = new Set(links.flatMap((l) => [l.from, l.to]));
  const top = Math.min(...nodes.map((n) => n.y));
  const placed: OrgHierarchyNode[] = [];
  const free = (spot: Spot) => placed.every((other) => !covers(spot, other));
  const order = [...nodes].sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)));
  for (const node of order) {
    let spot: Spot = { x: node.x, y: node.y };
    if (!free(spot)) {
      const alone = !linked.has(node.id);
      if (alone) spot = { x: Math.min(...nodes.map((n) => n.x)), y: top };
      while (!free(spot)) spot = alone ? { x: spot.x + PITCH, y: spot.y } : { x: spot.x, y: spot.y + PITCH };
    }
    placed.push({ ...node, ...spot });
  }
  const byId = new Map(placed.map((n) => [n.id, n]));
  return nodes.map((n) => byId.get(n.id) ?? n);
}

/** Richtet alle Kacheln am Raster aus, ohne die Anordnung zu verändern. */
export function alignToGrid(
  nodes: ReadonlyArray<OrgHierarchyNode>,
  links: ReadonlyArray<OrgHierarchyLink>,
): OrgHierarchyNode[] {
  const snap = (v: number) => Math.max(MARGIN, Math.round(v / GRID) * GRID);
  return separateOverlaps(
    ensurePositions(nodes).map((n) => ({ ...n, x: snap(n.x), y: snap(n.y) })),
    links,
  );
}

/** Rechtwinklige Linie vom unteren Punkt des Vorgesetzten zum oberen Punkt der Person. */
export function linkPath(from: Spot, to: Spot): string {
  const x1 = from.x + TILE / 2;
  const y1 = from.y + TILE;
  const x2 = to.x + TILE / 2;
  const y2 = to.y;
  const half = GAP / 2;
  const near = y2 > y1 && y2 - y1 <= GAP * 3;
  if (near) return `M ${x1} ${y1} V ${y2 - half} H ${x2} V ${y2}`;
  // Weiter unten in der Spalte läuft die Linie links an den Kacheln vorbei.
  const channel = to.x - half;
  return `M ${x1} ${y1} V ${y1 + half} H ${channel} V ${y2 - half} H ${x2} V ${y2}`;
}

/** Kürzt lange Namen auf Titel und Nachname, solange Platz ist mit Anfangsbuchstabe. */
export function shortName(name: string, max = 16): string {
  const clean = name.trim();
  if (clean.length <= max) return clean;
  const parts = clean.split(/\s+/);
  const isPrefix = (part: string) => part.endsWith(".") || part.startsWith("(") || part.endsWith(")");
  const start = parts.findIndex((part) => !isPrefix(part));
  const [first, ...rest] = start < 0 ? [] : parts.slice(start);
  if (!first || rest.length === 0) return clean;
  const title = parts.slice(0, start).find((part) => /^(dr|prof)\.$/i.test(part));
  const surname = [title, ...rest].filter(Boolean).join(" ");
  const withInitial = [title, `${first[0]}.`, ...rest].filter(Boolean).join(" ");
  return withInitial.length <= max ? withInitial : surname;
}

export interface SavedHierarchy {
  name: string;
  saved_at: string;
  data: Pick<OrgHierarchyData, "nodes" | "links">;
}

/** Derselbe Speicherplatz wie in der alten Oberfläche: dort Gespeichertes bleibt nutzbar. */
const SAVED_KEY = "archon_org_hierarchy_presets_v1";

export function savedHierarchies(): SavedHierarchy[] {
  try {
    const list: unknown = JSON.parse(window.localStorage.getItem(SAVED_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((s) => s?.name && Array.isArray(s?.data?.nodes)) : [];
  } catch {
    return [];
  }
}

export function storeHierarchies(list: ReadonlyArray<SavedHierarchy>): void {
  window.localStorage.setItem(SAVED_KEY, JSON.stringify(list));
}

/**
 * Übernimmt nur Plätze. Name, Bild und Modell bleiben vom heutigen Stand,
 * sonst schreibt eine alte Anordnung alte Avatare zurück in die Profile.
 */
export function withPositions(
  current: ReadonlyArray<OrgHierarchyNode>,
  layout: ReadonlyArray<OrgHierarchyNode>,
): OrgHierarchyNode[] {
  const spots = new Map(layout.map((n) => [n.id, n]));
  return current.map((n) => {
    const spot = spots.get(n.id);
    return spot ? { ...n, x: spot.x, y: spot.y } : n;
  });
}
