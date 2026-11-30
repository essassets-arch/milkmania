'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import type { LedgerDirection, LedgerEntryType } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { LEDGER_DIRECTION_LABELS, LEDGER_TYPE_LABELS } from '@/lib/copy';
import { financeApi } from '@/lib/finance-api';
import { formatIstDateTime } from '@/lib/format';
import type { LedgerEntryDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function FullLedgerPage() {
  const [rows, setRows] = useState<LedgerEntryDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [entryType, setEntryType] = useState<'' | LedgerEntryType>('');
  const [direction, setDirection] = useState<'' | LedgerDirection>('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'amountMinor'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadLedger = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await financeApi.getLedger(
          {
            page,
            limit,
            search: search || undefined,
            entryType: entryType || undefined,
            direction: direction || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            sortBy,
            sortOrder,
          },
          signal,
        );
        setRows(res.items);
        setMeta(res.meta);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load ledger entries right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, search, entryType, direction, fromDate, toDate, sortBy, sortOrder],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadLedger(c.signal);
    return () => c.abort();
  }, [loadLedger]);

  const chips: ActiveFilterChip[] = [];
  if (entryType) {
    chips.push({
      key: 'entryType',
      label: `Type: ${LEDGER_TYPE_LABELS[entryType]}`,
      onRemove: () => {
        setEntryType('');
        setPage(1);
      },
    });
  }
  if (direction) {
    chips.push({
      key: 'direction',
      label: LEDGER_DIRECTION_LABELS[direction],
      onRemove: () => {
        setDirection('');
        setPage(1);
      },
    });
  }

  const columns: TableColumn<LedgerEntryDto>[] = [
    {
      key: 'date',
      header: 'Date',
      sortKey: 'createdAt',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'cust',
      header: 'Customer',
      render: (r) => (
        <div>
          <Link
            href={`/accounts/${r.customerId}`}
            className="font-semibold text-hills-text hover:text-hills-green hover:underline"
          >
            {r.customerName}
          </Link>
          <p className="text-xs text-hills-secondary">{r.customerPhone}</p>
        </div>
      ),
    },
    {
      key: 'entry',
      header: 'Entry',
      render: (r) => (
        <div className="space-y-1">
          <StatusBadge
            label={LEDGER_TYPE_LABELS[r.entryType] ?? r.entryTypeLabel}
            tone={r.direction === 'CREDIT' ? 'green' : 'brown'}
          />
          <p className="text-xs text-hills-secondary">{r.description}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortKey: 'amountMinor',
      render: (r) => (
        <span
          className={`font-semibold ${
            r.direction === 'CREDIT' ? 'text-hills-green' : 'text-hills-text'
          }`}
        >
          {r.direction === 'CREDIT' ? '+' : '-'}
          {r.amountFormatted}
        </span>
      ),
    },
    {
      key: 'after',
      header: 'Balance After',
      align: 'right',
      render: (r) => (
        <span className="text-xs font-medium text-hills-secondary">
          {r.balanceAfterFormatted}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Full Ledger
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Complete double-entry log across customer credits, payment updates, and charges
        </p>
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by description, customer name, or phone..."
        chips={chips}
        onClearAll={() => {
          setSearch('');
          setEntryType('');
          setDirection('');
          setFromDate('');
          setToDate('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by entry type"
          value={entryType}
          onChange={(e) => {
            setEntryType(e.target.value as '' | LedgerEntryType);
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All entry types</option>
          {Object.entries(LEDGER_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by direction"
          value={direction}
          onChange={(e) => {
            setDirection(e.target.value as '' | LedgerDirection);
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">Credits & Charges</option>
          <option value="CREDIT">Credits (+)</option>
          <option value="DEBIT">Charges (-)</option>
        </select>

        <input
          aria-label="From date"
          type="date"
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        />
        <input
          aria-label="To date"
          type="date"
          value={toDate}
          onChange={(e) => {
            setToDate(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        />
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadLedger()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No ledger entries yet"
          description="Customer payment approvals, overrides, and order charges appear here."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) => {
            const k = key as typeof sortBy;
            setSortOrder(sortBy === k && sortOrder === 'desc' ? 'asc' : 'desc');
            setSortBy(k);
          }}
          meta={meta}
          onPageChange={setPage}
          onLimitChange={(l) => {
            setLimit(l);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
