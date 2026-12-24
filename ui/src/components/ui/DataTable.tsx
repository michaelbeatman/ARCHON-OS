import React from "react";
import { cn } from "@/lib/cn";

export interface DataColumn<T> {
  key: string;
  header: React.ReactNode;
  className?: string;
  render: (row: T, index: number) => React.ReactNode;
}

export interface DataTableProps<T> {
  columns: ReadonlyArray<DataColumn<T>>;
  rows: ReadonlyArray<T>;
  rowKey: (row: T, index: number) => string;
  onRowClick?: (row: T) => void;
  emptyText?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  emptyText = "Keine Einträge vorhanden.",
  className,
}: DataTableProps<T>) {
  return (
    <div
      data-testid="ui.data-table"
      className={cn(
        "os-table-wrap os-list overflow-auto rounded-[var(--ds-list-radius,var(--ds-radius-lg))] border border-[var(--ds-list-border,var(--ds-border))] bg-[var(--ds-list-bg,var(--ds-bg-surface))]",
        className,
      )}
    >
      <table className="os-table w-full text-left border-collapse text-xs">
        <thead className="font-mono font-sans! bg-[var(--ds-bg-subtle)]/70 border-b border-[var(--ds-list-border,var(--ds-border))] text-xs uppercase tracking-wider text-[var(--ds-text-muted)]">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cn("py-2.5 px-3 font-semibold whitespace-nowrap", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--ds-list-border,var(--ds-border))]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="font-mono font-sans! py-10 text-center text-xs text-[var(--ds-text-muted)]">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr
                key={rowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "hover:bg-[var(--ds-list-hover,var(--ds-bg-subtle))]/60 transition-colors",
                  onRowClick && "cursor-pointer",
                )}
              >
                {columns.map((c) => (
                  <td key={c.key} className={cn("py-2.5 px-3 align-middle", c.className)}>
                    {c.render(row, idx)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
