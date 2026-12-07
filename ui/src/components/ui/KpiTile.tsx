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
      className={cn(
        "os-kpi-tile bg-[var(--surface-card)] border border-[var(--border-subtle)] rounded-[var(--radius-lg)] p-3.5 shadow-[var(--shadow-xs)] flex flex-col justify-between gap-1",
        className,
      )}
    >
      <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
        <span className="truncate">{label}</span>
        {icon ? <span className="shrink-0 opacity-75">{icon}</span> : null}
      </div>
      <div className="text-xl font-extrabold font-mono text-[var(--text-primary)] leading-tight truncate">
        {value}
      </div>
      {hint ? <div className="text-[10.5px] font-mono text-[var(--text-muted)] truncate">{hint}</div> : null}
    </div>
  );
}
