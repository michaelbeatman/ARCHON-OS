/**
 * Sichtbarkeits-Bremse für setInterval-Poller.
 *
 * Ticks werden übersprungen, solange `document.hidden` wahr ist. Beim
 * Zurückkehren (visibilitychange auf sichtbar) folgt sofort ein Lauf,
 * damit die Ansicht nicht mit veralteten Daten stehen bleibt.
 */

export interface VisiblePollingOptions {
  /** Dokument-Ersatz für Tests. */
  doc?: Pick<Document, "hidden" | "addEventListener" | "removeEventListener"> | null;
  /** Sofort nachladen, wenn der Tab wieder sichtbar wird. Standard: true. */
  refreshOnVisible?: boolean;
}

export function startVisiblePolling(tick: () => void, ms: number, options: VisiblePollingOptions = {}): () => void {
  const doc = options.doc === undefined ? (typeof document !== "undefined" ? document : null) : options.doc;
  const refreshOnVisible = options.refreshOnVisible ?? true;
  const timer = globalThis.setInterval(() => {
    if (doc?.hidden) return;
    tick();
  }, ms);
  const onVisibility = () => {
    if (!doc || doc.hidden) return;
    tick();
  };
  if (doc && refreshOnVisible) doc.addEventListener("visibilitychange", onVisibility);
  return () => {
    globalThis.clearInterval(timer);
    if (doc && refreshOnVisible) doc.removeEventListener("visibilitychange", onVisibility);
  };
}
