'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { ApiClientError } from '@/lib/api-client';
import { supplyApi } from '@/lib/finance-api';
import { formatIstDateLabel, formatLitresFromMl, getTodayIst } from '@/lib/format';
import type { SupplyReconciliationDto, SupplyRecordDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function SupplyCostsPage() {
  const [selectedDate, setSelectedDate] = useState(() => getTodayIst());
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [recon, setRecon] = useState<SupplyReconciliationDto | null>(null);
  const [rows, setRows] = useState<SupplyRecordDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadSupply = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [recRes, listRes] = await Promise.all([
          supplyApi.getReconciliation(selectedDate, signal),
          supplyApi.list(
            {
              page,
              limit: 25,
              search: search || undefined,
              sortBy: 'supplyDate',
              sortOrder: 'desc',
            },
            signal,
          ),
        ]);
        setRecon(recRes);
        setRows(listRes.items);
        setMeta(listRes.meta);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load supply cost summary right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [selectedDate, page, search],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadSupply(c.signal);
    return () => c.abort();
  }, [loadSupply]);

  const columns: TableColumn<SupplyRecordDto>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (r) => (
        <span className="font-medium text-hills-text">
          {formatIstDateLabel(r.supplyDate)}
        </span>
      ),
    },
    {
      key: 'supplier',
      header: 'Farm / Supplier',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.supplierName}</p>
          {r.notes ? <p className="text-xs text-hills-muted">{r.notes}</p> : null}
        </div>
      ),
    },
    {
      key: 'volume',
      header: 'Quantity',
      align: 'right',
      render: (r) => <span>{formatLitresFromMl(r.volumeMl)}</span>,
    },
    {
      key: 'fat',
      header: 'Fat %',
      align: 'right',
      render: (r) => (
        <span className="text-hills-secondary">
          {r.fatPercent !== null ? `${r.fatPercent}%` : '—'}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      render: (r) => <span className="font-semibold">{r.costFormatted}</span>,
    },
    {
      key: 'by',
      header: 'Recorded By',
      render: (r) => (
        <span className="text-xs text-hills-secondary">
          {r.recordedByUser?.fullName ?? 'Super Admin'}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Incoming Supply Costs
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Read-only view of incoming farm milk costs compared against customer demand
          </p>
        </div>
        <label className="inline-flex items-center gap-2 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-medium text-hills-secondary">
          <span>Check date:</span>
          <input
            aria-label="Reconciliation date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="bg-transparent font-semibold text-hills-text focus:outline-none"
          />
        </label>
      </div>

      {recon ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Supply Received</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {formatLitresFromMl(recon.totalSupplyVolumeMl)}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              Cost: {recon.costFormatted}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Customer Demand</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {formatLitresFromMl(recon.scheduledDemandMl)}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              Est. revenue: {recon.estimatedRevenueFormatted}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Variance</p>
            <p
              className={`mt-1.5 text-2xl font-bold tabular-nums ${
                recon.varianceMl < 0 ? 'text-hills-danger' : 'text-hills-green'
              }`}
            >
              {recon.varianceMl >= 0 ? '+' : '-'}
              {formatLitresFromMl(Math.abs(recon.varianceMl))}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {recon.activeCustomerCount} active · {recon.onLeaveCustomerCount} on leave
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Supply Batches</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {recon.supplyEntryCount}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              Logged by operations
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
        searchPlaceholder="Search by supplier or notes..."
        onClearAll={() => {
          setSearch('');
          setPage(1);
        }}
      />

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadSupply()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={4} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No supply costs logged yet"
          description="Incoming milk supply entries logged by Super Admin will appear here."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          meta={meta}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}
