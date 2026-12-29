import React from "react";
import { cn } from "@/lib/cn";

export interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      data-testid="ui.empty-state"
      className={cn(
        "os-empty-state flex flex-col items-center justify-center text-center py-10 px-6 gap-2 text-[var(--ds-text-muted)]",
        className,
      )}
    >
      {icon && (
        <div className="w-10 h-10 rounded-[var(--ds-radius-md)] bg-[var(--ds-bg-subtle)] border border-[var(--ds-border)] flex items-center justify-center text-[var(--ds-text-muted)] mb-1">
          {icon}
        </div>
      )}
      <p className="text-base font-medium text-[var(--ds-text-primary)]">{title}</p>
      {description && <p className="text-sm text-[var(--ds-text-muted)] max-w-md">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
