/* Shared modal shell for the workflow dialogs.
 *
 * Extracted so the two dialog modules stay inside the per-file budget. Purely
 * presentational: the caller owns open/close state, the shell only lays out a
 * scrollable body between a fixed header and footer.
 */

import React from "react";
import { Button, Card } from "@/components/ui";

export function ModalShell({
  title,
  titleId,
  icon,
  children,
  footer,
  onClose,
  wide,
}: {
  title: string;
  titleId: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  footer: React.ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--surface-canvas)]/80 backdrop-blur-sm"
    >
      <Card
        className={
          wide
            ? "flex max-h-[90vh] w-full max-w-2xl flex-col shadow-[var(--shadow-lg)]"
            : "flex max-h-[90vh] w-full max-w-lg flex-col shadow-[var(--shadow-lg)]"
        }
      >
        <div className="flex items-center gap-2 border-b border-[var(--border-subtle)] px-4 py-3">
          {icon}
          <h2 id={titleId} className="text-sm font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
          <Button variant="ghost" size="sm" className="ml-auto" onClick={onClose}>
            Schließen
          </Button>
        </div>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-4 py-3">
          {footer}
        </div>
      </Card>
    </div>
  );
}
