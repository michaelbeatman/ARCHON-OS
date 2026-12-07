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
      className={cn(
        "os-table-wrap overflow-auto rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--surface-card)]",
        className,
      )}
    >
      <table className="os-table w-full text-left border-collapse text-xs">
        <thead className="bg-[var(--surface-muted)]/70 border-b border-[var(--border-subtle)] text-[10.5px] font-mono uppercase tracking-wider text-[var(--text-muted)]">
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={cn("py-2.5 px-3 font-semibold whitespace-nowrap", c.className)}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-subtle)]">
          {rows.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-10 text-center font-mono text-xs text-[var(--text-muted)]">
                {emptyText}
              </td>
            </tr>
          ) : (
            rows.map((row, idx) => (
              <tr
                key={rowKey(row, idx)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={cn(
                  "hover:bg-[var(--surface-muted)]/60 transition-colors",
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
