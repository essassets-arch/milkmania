'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type SortComparable = string | number | boolean | Date | null | undefined;

export interface TableColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  sortKey?: string;
  sortValue?: (row: T) => SortComparable;
  render: (row: T) => React.ReactNode;
}

export function normalizeSortValue(val: SortComparable): string | number | null {
  if (val === null || val === undefined) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (typeof val === 'number') return Number.isNaN(val) ? null : val;
  const trimmed = String(val).trim();
  return trimmed.length === 0 ? null : trimmed;
}

export function compareSortValues(
  a: SortComparable,
  b: SortComparable,
  order: 'asc' | 'desc',
): number {
  const na = normalizeSortValue(a);
  const nb = normalizeSortValue(b);
  if (na === null && nb === null) return 0;
  if (na === null) return 1;
  if (nb === null) return -1;

  let cmp = 0;
  if (typeof na === 'number' && typeof nb === 'number') {
    cmp = na - nb;
  } else {
    cmp = String(na).localeCompare(String(nb), undefined, {
      numeric: true,
      sensitivity: 'base',
    });
  }
  return order === 'asc' ? cmp : -cmp;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  renderMobileCard,
  sortBy,
  sortOrder,
  onSort,
  defaultSort,
  meta,
  onPageChange,
  onLimitChange,
  clientPagination = false,
  defaultPageSize = 25,
}: {
  columns: TableColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  renderMobileCard?: (row: T) => React.ReactNode;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  onSort?: (sortKey: string) => void;
  defaultSort?: { key: string; order: 'asc' | 'desc' };
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  onLimitChange?: (limit: number) => void;
  clientPagination?: boolean;
  defaultPageSize?: number;
}) {
  const [localSort, setLocalSort] = useState<{ key: string; order: 'asc' | 'desc' } | null>(
    defaultSort ?? null,
  );
  const [clientPage, setClientPage] = useState(1);
  const [clientLimit, setClientLimit] = useState(defaultPageSize);

  const sortableColumns = useMemo(
    () => columns.filter((col) => Boolean((col.sortKey && onSort) || col.sortValue)),
    [columns, onSort],
  );

  const sortedRows = useMemo(() => {
    if (!localSort) return rows;
    const col = columns.find((c) => c.key === localSort.key);
    if (!col?.sortValue) return rows;
    const extractor = col.sortValue;
    return [...rows].sort((a, b) =>
      compareSortValues(extractor(a), extractor(b), localSort.order),
    );
  }, [rows, columns, localSort]);

  const useClientPagination = !meta && clientPagination;
  const totalClientPages = useClientPagination
    ? Math.max(1, Math.ceil(sortedRows.length / clientLimit))
    : 1;

  useEffect(() => {
    if (useClientPagination && clientPage > totalClientPages) {
      setClientPage(1);
    }
  }, [useClientPagination, clientPage, totalClientPages]);

  const visibleRows = useMemo(() => {
    if (!useClientPagination) return sortedRows;
    const start = (clientPage - 1) * clientLimit;
    return sortedRows.slice(start, start + clientLimit);
  }, [useClientPagination, sortedRows, clientPage, clientLimit]);

  const effectiveMeta: PaginationMeta | undefined = meta
    ? meta
    : useClientPagination
      ? {
          page: clientPage,
          limit: clientLimit,
          total: sortedRows.length,
          totalPages:
            sortedRows.length === 0 ? 0 : Math.ceil(sortedRows.length / clientLimit),
        }
      : undefined;

  const effectiveOnPageChange = meta
    ? onPageChange
    : useClientPagination
      ? (p: number) => setClientPage(p)
      : undefined;

  const effectiveOnLimitChange = meta
    ? onLimitChange
    : useClientPagination
      ? (l: number) => {
          setClientLimit(l);
          setClientPage(1);
        }
      : undefined;

  const startIdx =
    effectiveMeta && effectiveMeta.total > 0
      ? (effectiveMeta.page - 1) * effectiveMeta.limit + 1
      : 0;
  const endIdx = effectiveMeta
    ? Math.min(effectiveMeta.page * effectiveMeta.limit, effectiveMeta.total)
    : visibleRows.length;

  const handleHeaderSort = (col: TableColumn<T>) => {
    if (col.sortKey && onSort) {
      setLocalSort(null);
      onSort(col.sortKey);
      return;
    }
    if (col.sortValue) {
      setLocalSort((prev) => {
        if (prev && prev.key === col.key) {
          return { key: col.key, order: prev.order === 'asc' ? 'desc' : 'asc' };
        }
        return { key: col.key, order: 'asc' };
      });
      if (useClientPagination) {
        setClientPage(1);
      }
    }
  };

  const activeMobileSortKey = localSort
    ? localSort.key
    : sortableColumns.find((c) => c.sortKey && c.sortKey === sortBy)?.key ?? '';
  const activeMobileSortOrder: 'asc' | 'desc' = localSort
    ? localSort.order
    : (sortOrder ?? 'desc');

  const handleMobileSortColumnChange = (nextColKey: string) => {
    if (!nextColKey) {
      setLocalSort(null);
      return;
    }
    const col = sortableColumns.find((c) => c.key === nextColKey);
    if (!col) return;
    if (col.sortKey && onSort) {
      setLocalSort(null);
      onSort(col.sortKey);
    } else if (col.sortValue) {
      setLocalSort({ key: col.key, order: 'asc' });
      if (useClientPagination) setClientPage(1);
    }
  };

  const handleMobileToggleDirection = () => {
    const col = sortableColumns.find((c) => c.key === activeMobileSortKey) ?? sortableColumns[0];
    if (!col) return;
    handleHeaderSort(col);
  };

  const paginationFooter = effectiveMeta ? (
    <div className="flex flex-col items-center justify-between gap-2.5 border-t border-hills-border bg-hills-canvas/60 px-3.5 py-3 text-xs text-hills-secondary sm:flex-row sm:px-4">
      <div className="flex w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
        <span className="tabular-nums">
          {effectiveMeta.total > 0
            ? `Showing ${startIdx}–${endIdx} of ${effectiveMeta.total}`
            : 'No records found'}
        </span>
        {effectiveOnLimitChange ? (
          <label className="inline-flex items-center gap-1.5">
            <span>Rows:</span>
            <select
              aria-label="Rows per page"
              value={effectiveMeta.limit}
              onChange={(e) => effectiveOnLimitChange(Number(e.target.value))}
              className="rounded-lg border border-hills-border bg-white px-2 py-1 text-xs text-hills-text focus:border-hills-green focus:outline-none"
            >
              <option value={10}>10</option>
              <option value={25}>25</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </label>
        ) : null}
      </div>

      {effectiveOnPageChange && effectiveMeta.totalPages > 1 ? (
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
          <button
            type="button"
            disabled={effectiveMeta.page <= 1}
            onClick={() => effectiveOnPageChange(effectiveMeta.page - 1)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-45"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          <span className="px-1.5 font-semibold tabular-nums text-hills-text">
            Page {effectiveMeta.page} of {Math.max(effectiveMeta.totalPages, 1)}
          </span>
          <button
            type="button"
            disabled={effectiveMeta.page >= effectiveMeta.totalPages}
            onClick={() => effectiveOnPageChange(effectiveMeta.page + 1)}
            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:cursor-not-allowed disabled:opacity-45"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div className="space-y-3 md:space-y-0">
      {/* Native Mobile-App Card List (< 768px) */}
      {renderMobileCard ? (
        <div className="space-y-3 md:hidden">
          {sortableColumns.length > 0 && visibleRows.length > 1 ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-hills-border bg-white px-3 py-2 shadow-sm">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-xs font-medium text-hills-secondary">
                <span className="shrink-0">Sort:</span>
                <select
                  aria-label="Sort records"
                  value={activeMobileSortKey}
                  onChange={(e) => handleMobileSortColumnChange(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg border border-hills-border bg-hills-canvas/60 px-2.5 py-1.5 text-xs font-semibold text-hills-text focus:border-hills-green focus:outline-none"
                >
                  <option value="">Default order</option>
                  {sortableColumns.map((col) => (
                    <option key={col.key} value={col.key}>
                      {col.header}
                    </option>
                  ))}
                </select>
              </label>
              {activeMobileSortKey ? (
                <button
                  type="button"
                  onClick={handleMobileToggleDirection}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-hills-border bg-hills-green-soft px-2.5 py-1.5 text-xs font-bold text-hills-green active:scale-95"
                >
                  {activeMobileSortOrder === 'asc' ? (
                    <>
                      <ArrowUp className="h-3.5 w-3.5" />
                      Asc
                    </>
                  ) : (
                    <>
                      <ArrowDown className="h-3.5 w-3.5" />
                      Desc
                    </>
                  )}
                </button>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-2.5">
            {visibleRows.map((row) => (
              <div
                key={rowKey(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={onRowClick ? 'cursor-pointer' : undefined}
              >
                {renderMobileCard(row)}
              </div>
            ))}
          </div>

          {paginationFooter ? (
            <div className="overflow-hidden rounded-xl border border-hills-border bg-white shadow-sm">
              {paginationFooter}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Desktop Full-Width Sortable Table (>= 768px, or always if no mobile card renderer) */}
      <div
        className={`overflow-hidden rounded-xl border border-hills-border bg-hills-surface shadow-sm ${
          renderMobileCard ? 'hidden md:block' : ''
        }`}
      >
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-hills-border text-left text-sm">
            <thead className="bg-hills-subtle/70 text-xs font-semibold uppercase tracking-wide text-hills-secondary">
              <tr>
                {columns.map((col) => {
                  const isServerSortable = Boolean(col.sortKey && onSort);
                  const isClientSortable = Boolean(col.sortValue);
                  const isSortable = isServerSortable || isClientSortable;

                  const isLocalActive = Boolean(localSort && localSort.key === col.key);
                  const isServerActive = Boolean(
                    !localSort && isServerSortable && col.sortKey && sortBy === col.sortKey,
                  );
                  const isActive = isLocalActive || isServerActive;
                  const activeOrder: 'asc' | 'desc' | undefined = isLocalActive
                    ? localSort!.order
                    : isServerActive
                      ? (sortOrder ?? 'desc')
                      : undefined;

                  return (
                    <th
                      key={col.key}
                      scope="col"
                      aria-sort={
                        isSortable
                          ? isActive
                            ? activeOrder === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                          : undefined
                      }
                      className={`whitespace-nowrap px-4 py-3 ${
                        col.align === 'right' ? 'text-right' : 'text-left'
                      }`}
                    >
                      {isSortable ? (
                        <button
                          type="button"
                          onClick={() => handleHeaderSort(col)}
                          title={
                            isActive
                              ? activeOrder === 'asc'
                                ? `Sorted ascending — click to sort ${col.header} descending`
                                : `Sorted descending — click to sort ${col.header} ascending`
                              : `Sort by ${col.header} (ascending / descending)`
                          }
                          className={`group inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide transition hover:text-hills-text focus-visible:text-hills-green focus-visible:outline-none ${
                            col.align === 'right' ? 'flex-row-reverse' : ''
                          } ${isActive ? 'text-hills-green' : 'text-hills-secondary'}`}
                        >
                          <span>{col.header}</span>
                          {isActive ? (
                            activeOrder === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                            )
                          ) : (
                            <ArrowUpDown className="h-3.5 w-3.5 shrink-0 text-hills-muted/60 transition group-hover:text-hills-text" />
                          )}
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
              {visibleRows.map((row) => (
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

        {paginationFooter}
      </div>
    </div>
  );
}
