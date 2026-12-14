import React from "react";
import { cn } from "@/lib/cn";

export interface KpiStripProps extends React.HTMLAttributes<HTMLDivElement> {}

/**
 * KpiStrip — responsiver Grid-Container für 2–5 KpiTiles.
 * @example <KpiStrip><KpiTile ... /><KpiTile ... /></KpiStrip>
 */
export function KpiStrip({ className, children, ...props }: KpiStripProps) {
  return (
    <div
      className={cn(
        "os-kpi-strip grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  );
}
