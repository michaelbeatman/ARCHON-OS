/**
 * Pure Hilfsfunktionen für Berichtslinien (Links) im Organigramm.
 *
 * Semantik: `{ from, to }` bedeutet: `to` berichtet an `from`
 * (`from` = Vorgesetzter / oberer Knoten, `to` = Unterstellter / unterer Knoten).
 */

export interface OrgHierarchyLink {
  from: string;
  to: string;
}

export type PortSide = "in" | "out";

export type AddLinkError = "self" | "duplicate" | "cycle" | null;

export interface AddLinkResult {
  links: OrgHierarchyLink[];
  error: AddLinkError;
}

/** Entfernt doppelte Links, leere IDs und Selbstverweise — der Server filtert genauso. */
export function sanitizeLinks(links: ReadonlyArray<OrgHierarchyLink>): OrgHierarchyLink[] {
  const seen = new Set<string>();
  const out: OrgHierarchyLink[] = [];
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

/** Vorgesetzte je Knoten-ID aus den Links (`to` berichtet an `from`). */
export function superiorMap(links: ReadonlyArray<OrgHierarchyLink>): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const link of links) {
    const list = map.get(link.to) ?? [];
    if (!list.includes(link.from)) list.push(link.from);
    map.set(link.to, list);
  }
  return map;
}

/** Prüft per BFS, ob das Hinzufügen von `from -> to` einen Zyklus erzeugen würde. */
export function wouldCreateCycle(
  links: ReadonlyArray<OrgHierarchyLink>,
  from: string,
  to: string,
): boolean {
  const src = from.trim();
  const dst = to.trim();
  if (!src || !dst) return false;
  if (src === dst) return true;

  const adj = new Map<string, string[]>();
  for (const lk of links) {
    const list = adj.get(lk.from) ?? [];
    list.push(lk.to);
    adj.set(lk.from, list);
  }

  // Zyklus entsteht genau dann, wenn `src` bereits von `dst` aus erreichbar ist.
  const visited = new Set<string>([dst]);
  const queue: string[] = [dst];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) {
      if (next === src) return true;
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return false;
}

/** Fügt eine neue Berichtslinie hinzu und verhindert Selbstverweise, Duplikate und Zyklen. */
export function addHierarchyLink(
  links: ReadonlyArray<OrgHierarchyLink>,
  from: string,
  to: string,
): AddLinkResult {
  const clean = sanitizeLinks(links);
  const src = from.trim();
  const dst = to.trim();
  if (!src || !dst || src === dst) {
    return { links: clean, error: "self" };
  }
  if (clean.some((lk) => lk.from === src && lk.to === dst)) {
    return { links: clean, error: "duplicate" };
  }
  if (wouldCreateCycle(clean, src, dst)) {
    return { links: clean, error: "cycle" };
  }
  return { links: [...clean, { from: src, to: dst }], error: null };
}

/** Entfernt genau eine Berichtslinie `{ from, to }`. */
export function removeHierarchyLink(
  links: ReadonlyArray<OrgHierarchyLink>,
  from: string,
  to: string,
): OrgHierarchyLink[] {
  const src = from.trim();
  const dst = to.trim();
  return sanitizeLinks(links).filter((lk) => !(lk.from === src && lk.to === dst));
}

/**
 * Übersetzt einen Port-Drag in eine gerichtete Relation `{ from, to }`:
 * - Ausgangsport (`out`, unten) von A → Ziel B: A ist Vorgesetzter von B (`from: A, to: B`)
 * - Eingangsport (`in`, oben) von A → Ziel B: B ist Vorgesetzter von A (`from: B, to: A`)
 */
export function resolvePortConnection(
  sourceId: string,
  sourcePort: PortSide,
  targetId: string,
): OrgHierarchyLink | null {
  const src = sourceId.trim();
  const dst = targetId.trim();
  if (!src || !dst || src === dst) return null;
  return sourcePort === "out" ? { from: src, to: dst } : { from: dst, to: src };
}

/** Liefert alle wählbaren neuen Vorgesetzten für `nodeId` (ohne Selbst, bestehende und Zyklen). */
export function availableSuperiors<T extends { id: string }>(
  nodeId: string,
  nodes: ReadonlyArray<T>,
  links: ReadonlyArray<OrgHierarchyLink>,
): T[] {
  const clean = sanitizeLinks(links);
  const existing = new Set(clean.filter((lk) => lk.to === nodeId).map((lk) => lk.from));
  return nodes.filter(
    (candidate) =>
      candidate.id !== nodeId &&
      !existing.has(candidate.id) &&
      !wouldCreateCycle(clean, candidate.id, nodeId),
  );
}
