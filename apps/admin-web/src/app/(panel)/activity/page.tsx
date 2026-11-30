'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { auditApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import {
  ENTITY_TYPE_LABELS,
  ROLE_LABELS,
  formatAuditAction,
  formatAuditDetailValue,
  formatEntityType,
  sanitizePlainText,
} from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';
import type { AuditLogDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function ActivityLogPage() {
  const [rows, setRows] = useState<AuditLogDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<AuditLogDto | null>(null);

  const loadLogs = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await auditApi.list(
          {
            page,
            limit: 25,
            search: search || undefined,
            entityType: entityType || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
            sortBy: 'createdAt',
            sortOrder: 'desc',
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
            : 'Could not load activity log right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, search, entityType, fromDate, toDate],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadLogs(c.signal);
    return () => c.abort();
  }, [loadLogs]);

  const columns: TableColumn<AuditLogDto>[] = [
    {
      key: 'action',
      header: 'Activity',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">
            {formatAuditAction(r.action)}
          </p>
          {r.reason ? (
            <p className="text-xs text-hills-secondary">Note: {r.reason}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Area',
      render: (r) => (
        <span className="text-sm text-hills-secondary">
          {formatEntityType(r.entityType)}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Done By',
      render: (r) => (
        <div>
          <p className="text-sm text-hills-text">
            {r.actorUser?.fullName ?? 'System'}
          </p>
          {r.actorRole ? (
            <p className="text-xs text-hills-muted">
              {ROLE_LABELS[r.actorRole] ?? 'Team'}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'time',
      header: 'When',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Activity Log
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Read-only record of approvals, payment decisions, and catalog updates
        </p>
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by activity or reason..."
        onClearAll={() => {
          setSearch('');
          setEntityType('');
          setFromDate('');
          setToDate('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter by area"
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All records</option>
          {Object.entries(ENTITY_TYPE_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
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
        <ErrorBanner message={errorMsg} onRetry={() => void loadLogs()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={6} cols={4} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No activity recorded yet"
          description="Actions across customers, delivery areas, milk sizes, and payments appear here automatically."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setSelected}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? formatAuditAction(selected.action) : 'Activity Details'}
        subtitle={selected ? formatIstDateTime(selected.createdAt) : undefined}
      >
        {selected ? (
          <div className="space-y-4 text-sm">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-4 space-y-2">
              <p>
                <span className="text-hills-muted">Area: </span>
                <strong>{formatEntityType(selected.entityType)}</strong>
              </p>
              <p>
                <span className="text-hills-muted">Done by: </span>
                <strong>{selected.actorUser?.fullName ?? 'System'}</strong>
              </p>
              {selected.reason ? (
                <p>
                  <span className="text-hills-muted">Reason: </span>
                  <strong>{selected.reason}</strong>
                </p>
              ) : null}
            </div>
            {selected.beforeJson ? (
              <div className="rounded-xl border border-hills-border bg-white p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  Previous Details
                </p>
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(selected.beforeJson).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-hills-muted">
                        {sanitizePlainText(k.replace(/([a-z])([A-Z])/g, '$1 $2'))}
                      </dt>
                      <dd className="font-medium text-hills-text">
                        {formatAuditDetailValue(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
            {selected.afterJson ? (
              <div className="rounded-xl border border-hills-border bg-white p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  Updated Details
                </p>
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(selected.afterJson).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-hills-muted">
                        {sanitizePlainText(k.replace(/([a-z])([A-Z])/g, '$1 $2'))}
                      </dt>
                      <dd className="font-medium text-hills-text">
                        {formatAuditDetailValue(v)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
