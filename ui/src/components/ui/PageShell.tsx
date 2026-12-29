import React from "react";
import { cn } from "@/lib/cn";

export interface PageShellProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Fester Kopfbereich (typisch PageHeader) — wird nicht mitgescrollt. */
  header?: React.ReactNode;
  /** Standard-Seitenabstand var(--ds-page-px) um den Body. Default: true. */
  padded?: boolean;
  /** Body nicht scrollen (Split-Views verwalten ihre Scrollbereiche selbst). */
  noScroll?: boolean;
  /** Zusätzliche Klassen für den Body. */
  bodyClassName?: string;
}

/**
 * PageShell — einheitlicher Vollhöhen-Seitenrahmen: fester Header oben,
 * ein scrollbarer Body darunter. Ersetzt die bisher pro View handgesetzten
 * `h-full flex flex-col`-Container.
 */
export function PageShell({ header, padded = true, noScroll = false, className, bodyClassName, children, ...props }: PageShellProps) {
  return (
    <div
      className={cn("os-page-shell h-full min-h-0 flex flex-col bg-[var(--ds-bg-page)] light:bg-white! text-[var(--ds-text-primary)]", className)}
      style={{ fontFamily: "var(--ds-font-sans)" }}
      {...props}
    >
      {header ? <div className="shrink-0">{header}</div> : null}
      <div
        className={cn(
          "flex-1 min-h-0",
          noScroll ? "overflow-hidden flex flex-col" : "overflow-y-auto",
          padded && "p-[var(--ds-page-px)]",
          bodyClassName,
        )}
      >
        {children}
      </div>
    </div>
  );
}
