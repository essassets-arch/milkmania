'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { CustomerApprovalStatus } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { APPROVAL_STATUS_LABELS } from '@/lib/copy';
import { financeApi } from '@/lib/finance-api';
import { formatBalanceLabel } from '@/lib/format';
import type { FinanceAccountDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { StatusBadge, approvalTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const BALANCE_TABS: Array<{
  id: 'ALL' | 'DUE' | 'CREDIT' | 'SETTLED';
  label: string;
}> = [
  { id: 'ALL', label: 'All accounts' },
  { id: 'DUE', label: 'Amount due' },
  { id: 'CREDIT', label: 'Advance credit' },
  { id: 'SETTLED', label: 'Settled' },
];

function AccountsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const balanceFilter = (searchParams.get('balanceFilter') ?? 'ALL') as
    | 'ALL'
    | 'DUE'
    | 'CREDIT'
    | 'SETTLED';
  const approvalFilter = (searchParams.get('approvalStatus') ?? '') as
    | ''
    | CustomerApprovalStatus;
  const searchQuery = searchParams.get('search') ?? '';
  const sortBy = (searchParams.get('sortBy') ?? 'balanceMinor') as
    | 'balanceMinor'
    | 'fullName'
    | 'createdAt';
  const sortOrder = (searchParams.get('sortOrder') ?? 'asc') as 'asc' | 'desc';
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

  const [rows, setRows] = useState<FinanceAccountDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAccounts = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await financeApi.getAccounts(
          {
            page,
            limit,
            search: searchQuery || undefined,
            balanceFilter,
            approvalStatus: approvalFilter || undefined,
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
            : 'Could not load customer accounts right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, searchQuery, balanceFilter, approvalFilter, sortBy, sortOrder],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadAccounts(c.signal);
    return () => c.abort();
  }, [loadAccounts]);

  const chips: ActiveFilterChip[] = [];
  if (balanceFilter !== 'ALL') {
    chips.push({
      key: 'balanceFilter',
      label: `Balance: ${BALANCE_TABS.find((t) => t.id === balanceFilter)?.label ?? balanceFilter}`,
      onRemove: () => updateParams({ balanceFilter: undefined, page: 1 }),
    });
  }
  if (approvalFilter) {
    chips.push({
      key: 'approval',
      label: `Status: ${APPROVAL_STATUS_LABELS[approvalFilter]}`,
      onRemove: () => updateParams({ approvalStatus: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<FinanceAccountDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortKey: 'fullName',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Account Status',
      render: (r) => (
        <StatusBadge
          label={APPROVAL_STATUS_LABELS[r.approvalStatus] ?? r.approvalStatusLabel}
          tone={approvalTone(r.approvalStatus)}
        />
      ),
    },
    {
      key: 'credits',
      header: 'Total Paid',
      align: 'right',
      render: (r) => <span className="text-hills-green">{r.totalCreditsFormatted}</span>,
    },
    {
      key: 'debits',
      header: 'Total Billed',
      align: 'right',
      render: (r) => <span>{r.totalDebitsFormatted}</span>,
    },
    {
      key: 'balance',
      header: 'Net Balance',
      align: 'right',
      sortKey: 'balanceMinor',
      render: (r) => {
        const bal = formatBalanceLabel(r.balanceMinor);
        return (
          <span
            className={`font-semibold ${
              bal.tone === 'due'
                ? 'text-hills-danger'
                : bal.tone === 'credit'
                  ? 'text-hills-green'
                  : 'text-hills-secondary'
            }`}
          >
            {bal.label}
          </span>
        );
      },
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
            router.push(`/accounts/${r.customerId}`);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
        >
          View Ledger →
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Customer Accounts
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Inspect balances, payment history, billing totals, and leave calendars for every customer
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {BALANCE_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() =>
              updateParams({
                balanceFilter: t.id === 'ALL' ? undefined : t.id,
                page: 1,
              })
            }
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              balanceFilter === t.id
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
        searchPlaceholder="Search by customer name or phone..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <select
          aria-label="Filter by customer approval"
          value={approvalFilter}
          onChange={(e) =>
            updateParams({ approvalStatus: e.target.value || undefined, page: 1 })
          }
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All statuses</option>
          <option value="APPROVED">Active</option>
          <option value="PENDING_APPROVAL">Waiting for approval</option>
          <option value="REJECTED">Not approved</option>
        </select>
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadAccounts()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No customer accounts found"
          description="Try clearing your search or balance filters."
          actionLabel={chips.length > 0 || searchQuery ? 'Clear filters' : undefined}
          onAction={
            chips.length > 0 || searchQuery ? () => router.replace(pathname) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.customerId}
          onRowClick={(r) => router.push(`/accounts/${r.customerId}`)}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) =>
            updateParams({
              sortBy: key,
              sortOrder: sortBy === key && sortOrder === 'asc' ? 'desc' : 'asc',
              page: 1,
            })
          }
          meta={meta}
          onPageChange={(p) => updateParams({ page: p })}
          onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
        />
      )}
    </div>
  );
}

export default function AccountsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={6} />}>
      <AccountsInner />
    </Suspense>
  );
}
