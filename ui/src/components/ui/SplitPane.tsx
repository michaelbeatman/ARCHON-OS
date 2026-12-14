import React from "react";
import { cn } from "@/lib/cn";

export interface SplitPaneProps extends React.HTMLAttributes<HTMLDivElement> {
  left: React.ReactNode;
  right: React.ReactNode;
  /** Breite der linken Spalte (Zahl = px). Default 320. */
  leftWidth?: number | string;
  leftClassName?: string;
  rightClassName?: string;
}

/**
 * SplitPane — konsistenter Links/Rechts-Split mit unabhängigem Scrollen
 * beider Spalten und responsivem Umbruch (unter lg gestapelt).
 */
export function SplitPane({
  left,
  right,
  leftWidth = 320,
  className,
  leftClassName,
  rightClassName,
  style,
  ...props
}: SplitPaneProps) {
  const leftVar = typeof leftWidth === "number" ? `${leftWidth}px` : leftWidth;
  return (
    <div
      className={cn("os-split-pane flex h-full min-h-0 flex-col lg:flex-row", className)}
      style={{ ...style, "--ds-split-left": leftVar } as React.CSSProperties}
      {...props}
    >
      <aside
        className={cn(
          "os-split-pane-left w-full shrink-0 overflow-y-auto border-b border-[var(--ds-border)] lg:w-[var(--ds-split-left)] lg:border-b-0 lg:border-r",
          leftClassName,
        )}
      >
        {left}
      </aside>
      <section className={cn("os-split-pane-right min-w-0 flex-1 overflow-y-auto", rightClassName)}>{right}</section>
    </div>
  );
}
