'use client';

import React from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from 'lucide-react';
import type { PaginationMeta } from '@/lib/types';

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortKey?: string;
  render: (row: T) => React.ReactNode;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  sortBy,
  sortOrder,
  onSort,
  meta,
  onPageChange,
  onLimitChange,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort?: (sortKey: string) => void;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  onLimitChange?: (limit: number) => void;
}) {
  const startIdx = meta && meta.total > 0 ? (meta.page - 1) * meta.limit + 1 : 0;
  const endIdx = meta ? Math.min(meta.page * meta.limit, meta.total) : rows.length;

  return (
    <div className="overflow-hidden rounded-xl border border-hills-border bg-hills-surface shadow-sm">
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-hills-border text-left text-sm">
          <thead className="bg-hills-subtle/70 text-xs font-semibold uppercase tracking-wide text-hills-secondary">
            <tr>
              {columns.map((col) => {
                const isSortable = Boolean(col.sortKey && onSort);
                const isActive = Boolean(col.sortKey && sortBy === col.sortKey);
                return (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-4 py-3 whitespace-nowrap ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {isSortable && col.sortKey ? (
                      <button
                        type="button"
                        onClick={() => onSort!(col.sortKey!)}
                        className={`inline-flex items-center gap-1 font-semibold hover:text-hills-text ${
                          col.align === 'right' ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{col.header}</span>
                        {isActive ? (
                          sortOrder === 'asc' ? (
                            <ArrowUp className="h-3.5 w-3.5 text-hills-green" />
                          ) : (
                            <ArrowDown className="h-3.5 w-3.5 text-hills-green" />
                          )
                        ) : null}
                      </button>
                    ) : (
                      col.header
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="divide-y divide-hills-border bg-hills-surface">
            {rows.map((row) => (
              <tr
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={
                  onRowClick
                    ? 'cursor-pointer transition hover:bg-hills-canvas/90'
                    : 'transition hover:bg-hills-canvas/50'
                }
              >
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`px-4 py-3 align-middle ${
                      col.align === 'right' ? 'text-right tabular-nums' : 'text-left'
                    }`}
                  >
                    {col.render(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {meta ? (
        <div className="flex flex-col items-center justify-between gap-3 border-t border-hills-border bg-hills-canvas/50 px-4 py-3 text-xs text-hills-secondary sm:flex-row">
          <div className="flex items-center gap-3">
            <span className="tabular-nums">
              {meta.total > 0
                ? `Showing ${startIdx}–${endIdx} of ${meta.total}`
                : 'No records found'}
            </span>
            {onLimitChange ? (
              <label className="inline-flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  aria-label="Rows per page"
                  value={meta.limit}
                  onChange={(e) => onLimitChange(Number(e.target.value))}
                  className="rounded-md border border-hills-border bg-white px-2 py-1 text-xs text-hills-text focus:border-hills-green focus:outline-none"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </label>
            ) : null}
          </div>

          {onPageChange ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => onPageChange(meta.page - 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                Previous
              </button>
              <span className="px-1.5 font-medium tabular-nums text-hills-text">
                Page {meta.page} of {Math.max(meta.totalPages, 1)}
              </span>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => onPageChange(meta.page + 1)}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-45"
              >
                Next
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
