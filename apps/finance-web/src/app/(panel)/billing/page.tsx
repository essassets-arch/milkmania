'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ApiClientError } from '@/lib/api-client';
import { financeApi } from '@/lib/finance-api';
import {
  formatBalanceLabel,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
} from '@/lib/format';
import type { FinanceBillingResponseDto, FinanceBillingRowDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { CardGridSkeleton, EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function BillingCalculatorPage() {
  const todayParts = useMemo(() => {
    const [y, m] = getTodayIst().split('-');
    return { year: Number(y), month: Number(m) };
  }, []);
  const defaultBounds = useMemo(
    () => getIstMonthBounds(todayParts.year, todayParts.month),
    [todayParts],
  );

  const [mode, setMode] = useState<'month' | 'range'>('month');
  const [year, setYear] = useState(todayParts.year);
  const [yearInput, setYearInput] = useState(String(todayParts.year));
  const [month, setMonth] = useState(todayParts.month);
  const [fromDate, setFromDate] = useState(defaultBounds.startDate);
  const [toDate, setToDate] = useState(defaultBounds.endDate);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<
    | 'fullName'
    | 'milkAmountMinor'
    | 'addonAmountMinor'
    | 'totalBilledMinor'
    | 'currentBalanceMinor'
  >('fullName');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);

  const [data, setData] = useState<FinanceBillingResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBilling = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await financeApi.getBilling(
          {
            page,
            limit: 25,
            search: search || undefined,
            sortBy,
            sortOrder,
            ...(mode === 'month' ? { year, month } : { fromDate, toDate }),
          },
          signal,
        );
        setData(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not calculate billing totals right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [mode, year, month, fromDate, toDate, search, sortBy, sortOrder, page],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadBilling(c.signal);
    return () => c.abort();
  }, [loadBilling]);

  const columns: TableColumn<FinanceBillingRowDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortKey: 'fullName',
      render: (r) => (
        <div>
          <Link
            href={`/accounts/${r.customerId}`}
            className="font-semibold text-hills-text hover:text-hills-green hover:underline"
          >
            {r.fullName}
          </Link>
          <p className="text-xs text-hills-secondary">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'days',
      header: 'Delivery / Leave Days',
      render: (r) => (
        <div>
          <span className="font-medium text-hills-text">
            {r.activeDeliveryDays} active
          </span>
          <span className="ml-1.5 text-xs text-amber-800">
            · {r.leaveDaysExcluded} away (excluded)
          </span>
        </div>
      ),
    },
    {
      key: 'milk',
      header: 'Milk Billed',
      align: 'right',
      sortKey: 'milkAmountMinor',
      render: (r) => (
        <div>
          <p className="font-medium">{r.milkAmountFormatted}</p>
          <p className="text-xs text-hills-muted">
            {formatLitresFromMl(r.totalMilkLitresMl)}
          </p>
        </div>
      ),
    },
    {
      key: 'addons',
      header: 'Extra Orders',
      align: 'right',
      sortKey: 'addonAmountMinor',
      render: (r) => (
        <div>
          <p>{r.addonAmountFormatted}</p>
          <p className="text-xs text-hills-muted">{r.addonOrdersCount} orders</p>
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total Billed',
      align: 'right',
      sortKey: 'totalBilledMinor',
      render: (r) => (
        <span className="font-semibold text-hills-text">
          {r.totalBilledFormatted}
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Current Balance',
      align: 'right',
      sortKey: 'currentBalanceMinor',
      render: (r) => {
        const b = formatBalanceLabel(r.currentBalanceMinor);
        return (
          <span
            className={`text-xs font-semibold ${
              b.tone === 'due'
                ? 'text-hills-danger'
                : b.tone === 'credit'
                  ? 'text-hills-green'
                  : 'text-hills-secondary'
            }`}
          >
            {b.label}
          </span>
        );
      },
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Milk & Extra Order Billing Calculator
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Away/leave dates and zeroed days are automatically excluded from milk billing totals
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-hills-border bg-white p-1">
            <button
              type="button"
              onClick={() => setMode('month')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === 'month'
                  ? 'bg-hills-green text-white'
                  : 'text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              By Month
            </button>
            <button
              type="button"
              onClick={() => setMode('range')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
                mode === 'range'
                  ? 'bg-hills-green text-white'
                  : 'text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              Custom Dates
            </button>
          </div>

          {mode === 'month' ? (
            <div className="flex items-center gap-2">
              <select
                aria-label="Billing month"
                value={month}
                onChange={(e) => {
                  setMonth(Number(e.target.value));
                  setPage(1);
                }}
                className="rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-medium"
              >
                {Array.from({ length: 12 }).map((_, idx) => (
                  <option key={idx + 1} value={idx + 1}>
                    {new Date(Date.UTC(2026, idx, 1)).toLocaleString('en-IN', {
                      month: 'long',
                      timeZone: 'UTC',
                    })}
                  </option>
                ))}
              </select>
              <input
                aria-label="Billing year"
                type="number"
                min={1970}
                max={2100}
                value={yearInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setYearInput(val);
                  const trimmed = val.trim();
                  if (/^\d{4}$/.test(trimmed)) {
                    const parsed = Number(trimmed);
                    if (Number.isInteger(parsed) && parsed >= 1970 && parsed <= 2100) {
                      setYear(parsed);
                      setPage(1);
                    }
                  }
                }}
                onBlur={() => {
                  const trimmed = yearInput.trim();
                  const parsed = Number(trimmed);
                  if (
                    !/^\d{4}$/.test(trimmed) ||
                    !Number.isInteger(parsed) ||
                    parsed < 1970 ||
                    parsed > 2100
                  ) {
                    setYearInput(String(year));
                  }
                }}
                className="w-20 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-medium tabular-nums"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                aria-label="From date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs"
              />
              <input
                aria-label="To date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
                className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs"
              />
            </div>
          )}
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadBilling()} />
      ) : null}

      {loading && !data ? (
        <CardGridSkeleton count={4} />
      ) : data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Total Milk Billed</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {data.totals.totalMilkAmountFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {formatLitresFromMl(data.totals.totalMilkLitresMl)} across{' '}
              {data.totals.activeDeliveryDays} delivery days
            </p>
          </div>

          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-sm">
            <p className="text-xs font-medium text-amber-900">
              Leave Days Excluded
            </p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-amber-950">
              {data.totals.leaveDaysExcluded} days
            </p>
            <p className="mt-1 text-xs text-amber-900">
              Automatically skipped from milk totals
            </p>
          </div>

          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Extra Product Orders</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {data.totals.totalAddonAmountFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {data.totals.totalAddonOrdersCount} orders in period
            </p>
          </div>

          <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/60 p-4 shadow-sm">
            <p className="text-xs font-medium text-hills-green">
              Grand Total Billed
            </p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {data.totals.grandTotalFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {data.fromDate} to {data.toDate}
            </p>
          </div>
        </div>
      ) : null}

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search customer name or phone..."
        onClearAll={() => {
          setSearch('');
          setPage(1);
        }}
      />

      {loading && !data ? (
        <TableSkeleton rows={5} cols={6} />
      ) : data && data.items.length === 0 ? (
        <EmptyState
          title="No billing rows found"
          description="Approved customers and their milk/extra orders for the selected dates appear here."
        />
      ) : data ? (
        <DataTable
          columns={columns}
          rows={data.items}
          rowKey={(r) => r.customerId}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) => {
            const k = key as typeof sortBy;
            setSortOrder(sortBy === k && sortOrder === 'asc' ? 'desc' : 'asc');
            setSortBy(k);
          }}
          meta={data.meta}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  );
}
