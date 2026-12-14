import React from "react";
import { cn } from "@/lib/cn";

export interface ToolbarProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Linker Bereich (Suche, Filter, Titel). */
  left?: React.ReactNode;
  /** Rechter Bereich (Aktionen). */
  right?: React.ReactNode;
  /** 1px-Trennlinie unten. Default: true. */
  bordered?: boolean;
  /** Kompakter (weniger Padding). */
  compact?: boolean;
}

/** Toolbar — einheitliche Aktions-/Suchleiste unter dem Seitenkopf. */
export function Toolbar({ left, right, bordered = true, compact = false, className, children, ...props }: ToolbarProps) {
  return (
    <div
      className={cn(
        "os-toolbar flex shrink-0 flex-wrap items-center justify-between gap-2 bg-[var(--ds-bg-surface)]",
        compact ? "px-3 py-1.5" : "px-4 py-2.5",
        bordered && "border-b border-[var(--ds-border)]",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{left ?? children}</div>
      {right ? <div className="flex shrink-0 flex-wrap items-center gap-2">{right}</div> : null}
    </div>
  );
}
