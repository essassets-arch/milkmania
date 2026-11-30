'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { P2pPaymentStatus } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { P2P_STATUS_LABELS } from '@/lib/copy';
import { p2pApi } from '@/lib/finance-api';
import { formatIstDateTime } from '@/lib/format';
import type { P2pPaymentDto } from '@/lib/types';
import { PaymentReviewDrawer } from '@/components/finance/PaymentReviewDrawer';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { StatusBadge, p2pTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const STATUS_TABS: Array<{ id: '' | P2pPaymentStatus; label: string }> = [
  { id: '', label: 'All payments' },
  { id: 'PENDING_REVIEW', label: 'Waiting for check' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Not approved' },
];

function FinancePaymentsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const statusFilter = (searchParams.get('status') ?? '') as '' | P2pPaymentStatus;
  const overriddenFilter = (searchParams.get('isOverridden') ?? '') as
    | ''
    | 'true'
    | 'false';
  const searchQuery = searchParams.get('search') ?? '';
  const fromDate = searchParams.get('fromDate') ?? '';
  const toDate = searchParams.get('toDate') ?? '';
  const reviewId = searchParams.get('review') ?? '';
  const sortBy = (searchParams.get('sortBy') ?? 'createdAt') as
    | 'createdAt'
    | 'amountMinor'
    | 'status';
  const sortOrder = (searchParams.get('sortOrder') ?? 'desc') as 'asc' | 'desc';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  const updateParams = useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === undefined || v === '' || (k === 'page' && v === 1)) {
          sp.delete(k);
        } else {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const [rows, setRows] = useState<P2pPaymentDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<P2pPaymentDto | null>(null);

  const loadPayments = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await p2pApi.list(
          {
            page,
            limit,
            search: searchQuery || undefined,
            status: statusFilter || undefined,
            isOverridden: overriddenFilter || undefined,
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
            : 'Could not load payment checks right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, searchQuery, statusFilter, overriddenFilter, fromDate, toDate, sortBy, sortOrder],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadPayments(c.signal);
    return () => c.abort();
  }, [loadPayments]);

  useEffect(() => {
    if (!reviewId) return;
    const found = rows.find((r) => r.id === reviewId);
    if (found) {
      setSelected(found);
      return;
    }
    const c = new AbortController();
    p2pApi
      .getById(reviewId, c.signal)
      .then((item) => setSelected(item))
      .catch(() => {});
    return () => c.abort();
  }, [reviewId, rows]);

  const chips: ActiveFilterChip[] = [];
  if (statusFilter) {
    chips.push({
      key: 'status',
      label: `Status: ${P2P_STATUS_LABELS[statusFilter]}`,
      onRemove: () => updateParams({ status: undefined, page: 1 }),
    });
  }
  if (overriddenFilter === 'true') {
    chips.push({
      key: 'overridden',
      label: 'Updated by Admin',
      onRemove: () => updateParams({ isOverridden: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<P2pPaymentDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.customer.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.customer.phone}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortKey: 'amountMinor',
      render: (r) => <span className="font-semibold">{r.amountFormatted}</span>,
    },
    {
      key: 'note',
      header: 'Reference Note',
      render: (r) => (
        <span className="text-sm text-hills-secondary">
          {r.referenceNote || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            label={P2P_STATUS_LABELS[r.status] ?? r.statusLabel}
            tone={p2pTone(r.status)}
          />
          {r.isOverridden ? (
            <StatusBadge label="Admin updated" tone="brown" />
          ) : null}
        </div>
      ),
    },
    {
      key: 'submitted',
      header: 'Uploaded',
      sortKey: 'createdAt',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'act',
      header: '',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelected(r);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
        >
          Check
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Payment Checks Queue
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Inspect customer payment screenshots, approve verified receipts, or mark mismatches as not approved
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((t) => (
          <button
            key={t.id || 'all'}
            type="button"
            onClick={() => updateParams({ status: t.id || undefined, page: 1 })}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === t.id
                ? 'border-hills-green bg-hills-green text-white'
                : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={(val) => updateParams({ search: val || undefined, page: 1 })}
        searchPlaceholder="Search by customer name, phone, or reference note..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <select
          aria-label="Filter by admin update"
          value={overriddenFilter}
          onChange={(e) =>
            updateParams({ isOverridden: e.target.value || undefined, page: 1 })
          }
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All payments</option>
          <option value="true">Updated by Admin</option>
        </select>
        <input
          aria-label="From date"
          type="date"
          value={fromDate}
          onChange={(e) => updateParams({ fromDate: e.target.value || undefined, page: 1 })}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        />
        <input
          aria-label="To date"
          type="date"
          value={toDate}
          onChange={(e) => updateParams({ toDate: e.target.value || undefined, page: 1 })}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        />
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadPayments()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No payment submissions match"
          description="Uploaded customer payment receipts will appear here."
          actionLabel={chips.length > 0 || searchQuery ? 'Clear filters' : undefined}
          onAction={
            chips.length > 0 || searchQuery ? () => router.replace(pathname) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setSelected}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) =>
            updateParams({
              sortBy: key,
              sortOrder: sortBy === key && sortOrder === 'desc' ? 'asc' : 'desc',
              page: 1,
            })
          }
          meta={meta}
          onPageChange={(p) => updateParams({ page: p })}
          onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
        />
      )}

      <PaymentReviewDrawer
        payment={selected}
        onClose={() => {
          setSelected(null);
          if (reviewId) updateParams({ review: undefined });
        }}
        onUpdated={(updated) => {
          setSelected(updated);
          void loadPayments();
        }}
      />
    </div>
  );
}

export default function FinancePaymentsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={6} />}>
      <FinancePaymentsInner />
    </Suspense>
  );
}
