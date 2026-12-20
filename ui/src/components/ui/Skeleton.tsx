import React from "react";
import { cn } from "@/lib/cn";

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      data-testid="ui.skeleton"
      className={cn(
        "os-skeleton animate-pulse rounded-[var(--ds-radius-sm)] bg-[var(--ds-bg-subtle)]",
        className,
      )}
      {...props}
    />
  );
}
