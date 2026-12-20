import React from "react";
import { cn } from "@/lib/cn";

export type CardPadding = "none" | "sm" | "md";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Innenabstand der Card selbst. Default "none" = bisheriges Verhalten
   *  (Inhalt wird über CardContent gepolstert). */
  padding?: CardPadding;
}

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: "",
  sm: "p-3",
  md: "p-4",
};

export function Card({ className, padding = "none", ...props }: CardProps) {
  return (
    <div
      data-testid="ui.card"
      className={cn(
        "os-card bg-[var(--ds-card-bg,var(--ds-bg-surface))] border border-[var(--ds-card-border,var(--ds-border))] rounded-[var(--ds-card-radius,var(--ds-radius-lg))] shadow-[var(--ds-card-shadow,var(--ds-shadow-xs))]",
        PADDING_CLASSES[padding],
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "os-card-header px-4 py-3 border-b border-[var(--ds-border)] flex items-center justify-between gap-3",
        className,
      )}
      {...props}
    />
  );
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return (
    <h3
      className={cn("os-card-title text-sm font-semibold tracking-tight text-[var(--ds-text-primary)]", className)}
      {...props}
    />
  );
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn("os-card-description text-xs text-[var(--ds-text-muted)]", className)}
      {...props}
    />
  );
}

export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("os-card-content p-4", className)} {...props} />;
}

export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "os-card-footer px-4 py-3 border-t border-[var(--ds-border)] flex items-center justify-end gap-2",
        className,
      )}
      {...props}
    />
  );
}
