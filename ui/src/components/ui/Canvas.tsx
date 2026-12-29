/** Gemeinsame Teile der Zeichenflächen (Organigramm, Ablauf-Editor): Punkt an der Kachel und Zoom-Leiste. */

import React from "react";
import { LayoutGrid, Maximize, Minus, Plus } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "./Button";

export const ZOOM_MIN = 0.3;
export const ZOOM_MAX = 1.4;
const ZOOM_STEP = 0.1;

export type PortSide = "in" | "out";

/** Punkt oben („in“) oder unten („out“) an einer Kachel, zum Ziehen einer Verbindung. */
export function CanvasPort({ side, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { side: PortSide }) {
  return (
    <button
      type="button"
      data-port={side}
      className={cn(
        "absolute left-1/2 grid h-[18px] w-[18px] -translate-x-1/2 cursor-crosshair touch-none place-items-center rounded-full border-[1.5px] border-[var(--ds-text-muted)] bg-[var(--ds-bg-surface)] transition-transform hover:scale-125 hover:border-[var(--ds-text-primary)]",
        side === "in" ? "-top-[9px]" : "-bottom-[9px]",
        className,
      )}
      {...props}
    >
      <span className="pointer-events-none h-[6px] w-[6px] rounded-full bg-[var(--ds-text-primary)]" />
    </button>
  );
}

export function ZoomBar({
  onZoom,
  onShowAll,
  onArrange,
}: {
  onZoom: (change: (zoom: number) => number) => void;
  onShowAll: () => void;
  onArrange?: () => void;
}) {
  return (
    <div className="absolute bottom-3 left-3 flex items-center gap-2">
      <Button size="sm" variant="secondary" aria-label="Verkleinern" onClick={() => onZoom((z) => Math.max(ZOOM_MIN, z - ZOOM_STEP))}>
        <Minus className="h-3.5 w-3.5" />
      </Button>
      <Button size="sm" variant="secondary" aria-label="Vergrößern" onClick={() => onZoom((z) => Math.min(ZOOM_MAX, z + ZOOM_STEP))}>
        <Plus className="h-3.5 w-3.5" />
      </Button>
      <Button size="sm" variant="secondary" onClick={onShowAll}>
        <Maximize className="h-3.5 w-3.5" />
        Alles zeigen
      </Button>
      {onArrange ? (
        <Button size="sm" variant="secondary" onClick={onArrange} title="Alle Kacheln sauber am Raster ausrichten">
          <LayoutGrid className="h-3.5 w-3.5" />
          Ordnen
        </Button>
      ) : null}
    </div>
  );
}

/** Kennung der Kachel unter dem Zeiger, ohne die eigene. */
export function tileUnder(clientX: number, clientY: number, exclude: string): string | null {
  for (const hit of document.elementsFromPoint(clientX, clientY)) {
    const id = hit.closest<HTMLElement>("[data-node-id]")?.dataset.nodeId;
    if (id && id !== exclude) return id;
  }
  return null;
}
