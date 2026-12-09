'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { CustomerApprovalStatus } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { deliveryApi, type SubmittedCustomer } from '@/lib/delivery-api';
import { DataTable, type PaginationMeta, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge, approvalTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function formatIstDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

const STATUS_TABS: Array<{ value: '' | CustomerApprovalStatus; label: string }> = [
  { value: '', label: 'All' },
  { value: 'PENDING_APPROVAL', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Not approved' },
];

export default function MySubmissionsPage() {
  const [items, setItems] = useState<SubmittedCustomer[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
  });
  const [search, setSearch] = useState('');
  const [approvalStatus, setApprovalStatus] = useState<'' | CustomerApprovalStatus>('');
  const [sortBy, setSortBy] = useState<'createdAt' | 'fullName' | 'approvalStatus'>('createdAt');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await deliveryApi.listMySubmissions({
        page,
        limit,
        search: search.trim() || undefined,
        approvalStatus: approvalStatus || undefined,
        sortBy,
        sortOrder,
      });
      setItems(res.items);
      setMeta(res.meta);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load your submitted customer requests.',
      );
    } finally {
      setLoading(false);
    }
  }, [page, limit, search, approvalStatus, sortBy, sortOrder]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSort = (key: string) => {
    const typedKey = key as 'createdAt' | 'fullName' | 'approvalStatus';
    if (sortBy === typedKey) {
      setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(typedKey);
      setSortOrder('asc');
    }
    setPage(1);
  };

  const columns: TableColumn<SubmittedCustomer>[] = [
    {
      key: 'fullName',
      header: 'Customer',
      sortKey: 'fullName',
      render: (c) => <span className="font-bold text-hills-text">{c.fullName}</span>,
    },
    {
      key: 'address',
      header: 'Delivery Address',
      sortValue: (c) => c.addressLine,
      render: (c) => (
        <div className="max-w-md space-y-0.5 text-xs">
          <p className="text-hills-text">{c.addressLine}</p>
          {c.landmark || c.pincode ? (
            <p className="text-hills-muted">
              {[c.landmark ? `Near ${c.landmark}` : null, c.pincode].filter(Boolean).join(' · ')}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'zone',
      header: 'Assigned Area',
      sortValue: (c) => c.zone?.name ?? null,
      render: (c) =>
        c.zone ? (
          <span className="rounded-full bg-hills-green-soft px-2.5 py-0.5 text-xs font-semibold text-hills-green">
            {c.zone.name}
          </span>
        ) : (
          <span className="text-xs text-hills-muted">Pending assignment</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'approvalStatus',
      render: (c) => (
        <div className="space-y-1">
          <StatusBadge label={c.approvalStatusLabel} tone={approvalTone(c.approvalStatus)} />
          {c.rejectionReason ? (
            <p className="text-[11px] text-hills-danger">Reason: {c.rejectionReason}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'createdAt',
      header: 'Submitted On',
      align: 'right',
      sortKey: 'createdAt',
      render: (c) => (
        <span className="text-xs tabular-nums text-hills-secondary">
          {formatIstDateTime(c.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            My Customer Requests
          </h1>
          <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
            Track approval status for new households you submitted (customer phone numbers remain hidden for privacy)
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`}
          />
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.value || 'ALL'}
              type="button"
              onClick={() => {
                setApprovalStatus(tab.value);
                setPage(1);
              }}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                approvalStatus === tab.value
                  ? 'border-hills-green bg-hills-green text-white'
                  : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-hills-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search by customer name or address..."
            aria-label="Search requests by customer name or address"
            className="w-full rounded-xl border border-hills-border bg-white py-1.5 pl-8 pr-3 text-xs text-hills-text focus:border-hills-green focus:outline-none sm:w-64"
          />
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void load()} /> : null}

      {loading && items.length === 0 ? (
        <TableSkeleton rows={5} cols={5} />
      ) : items.length === 0 ? (
        <EmptyState
          title={
            search || approvalStatus
              ? 'No matching customer requests'
              : 'No customer requests submitted yet'
          }
          description={
            search || approvalStatus
              ? 'Try clearing your search or status filter.'
              : 'Submit a new household from the Add Customer tab to track its approval here.'
          }
          actionLabel={search || approvalStatus ? 'Reset Filters' : undefined}
          onAction={
            search || approvalStatus
              ? () => {
                  setSearch('');
                  setApprovalStatus('');
                  setPage(1);
                }
              : undefined
          }
        />
      ) : (
        <DataTable<SubmittedCustomer>
          columns={columns}
          rows={items}
          rowKey={(c) => c.id}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
          meta={meta}
          onPageChange={(nextPage) => setPage(nextPage)}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
        />
      )}
    </div>
  );
}
