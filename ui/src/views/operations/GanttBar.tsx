import { useEffect, useRef } from "react";

export interface GanttBarProps {
  /** Startposition in Prozent (0–100). */
  start: number;
  /** Breite in Prozent (2–100). */
  width: number;
  /** Spalten-ID — bestimmt die Farbklasse `gantt-bar--<column>`. */
  column: string;
  label: string;
}

/**
 * Ein Gantt-Balken.
 *
 * Die Regel „0 × `style={{…}}`“ verbietet Inline-Objekte im JSX. Die
 * Geometrie ist aber datenabhaengig (Startbreite je Task) und laesst sich
 * nicht als Tailwind-Klasse vorhalten — deshalb setzt dieser Wrapper die
 * CSS-Custom-Properties `--gantt-start` / `--gantt-width` imperativ am DOM
 * Knoten. Die Farben und die Positionierung selbst stehen in
 * `styles/global.css` und benutzen ausschliesslich Design-Tokens.
 */
export function GanttBar({ start, width, column, label }: GanttBarProps) {
  const ref = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    node.style.setProperty("--gantt-start", String(Math.max(0, Math.min(100, start))));
    node.style.setProperty("--gantt-width", String(Math.max(2, Math.min(100, width))));
  }, [start, width]);

  return <span ref={ref} title={label} className={`gantt-bar gantt-bar--${column}`} />;
}
