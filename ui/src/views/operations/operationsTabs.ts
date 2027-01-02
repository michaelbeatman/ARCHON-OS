/**
 * Reine Logik für das Lazy-Mounten der Operations-Tabs (ohne React, node-testbar).
 *
 * Beim Öffnen der Operations-Shell wird nur der aktive Tab gemountet. Jeder
 * weitere Tab kommt beim ersten Anklicken dazu und bleibt danach gemountet
 * (per CSS ausgeblendet), damit Chat- und Kanban-Zustand Tab-Wechsel überleben.
 */

/** Startet mit genau dem Tab, der beim Öffnen sichtbar ist. */
export function initialMountedTabs<T extends string>(active: T): Set<T> {
  return new Set<T>([active]);
}

/** Merkt einen Tab als besucht – die Identität bleibt, wenn er schon drin ist. */
export function withMountedTab<T extends string>(mounted: ReadonlySet<T>, tab: T): ReadonlySet<T> {
  return mounted.has(tab) ? mounted : new Set(mounted).add(tab);
}

/** Ein Tab wird gerendert, sobald er besucht wurde oder gerade aktiv ist. */
export function isTabMounted<T extends string>(mounted: ReadonlySet<T>, active: T, id: T): boolean {
  return mounted.has(id) || active === id;
}
