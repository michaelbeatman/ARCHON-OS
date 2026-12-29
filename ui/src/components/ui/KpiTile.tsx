import React from "react";
import { cn } from "@/lib/cn";

export interface KpiTileProps {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  className?: string;
}

export function KpiTile({ label, value, hint, icon, className }: KpiTileProps) {
  return (
    <div
      data-testid="ui.kpi-tile"
      className={cn(
        "os-kpi-tile os-card bg-[var(--ds-card-bg,var(--ds-bg-surface))] border border-[var(--ds-card-border,var(--ds-border))] rounded-[var(--ds-card-radius,var(--ds-radius-lg))] p-3.5 shadow-[var(--ds-card-shadow,var(--ds-shadow-xs))] flex flex-col justify-between gap-1",
        className,
      )}
    >
      <div className="font-mono font-sans! flex items-center justify-between gap-2 text-xs uppercase tracking-wider text-[var(--ds-text-muted)]">
        <span className="truncate">{label}</span>
        {icon ? <span className="shrink-0 opacity-75">{icon}</span> : null}
      </div>
      <div className="font-mono font-sans! text-xl font-extrabold text-[var(--ds-text-primary)] leading-tight truncate">
        {value}
      </div>
      {hint ? <div className="font-mono font-sans! text-xs text-[var(--ds-text-muted)] truncate">{hint}</div> : null}
    </div>
  );
}
