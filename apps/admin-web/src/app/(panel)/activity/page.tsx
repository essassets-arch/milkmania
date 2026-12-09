'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { auditApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import {
  ENTITY_TYPE_LABELS,
  ROLE_LABELS,
  formatAuditAction,
  formatAuditDetailValue,
  formatAuditFieldLabel,
  formatEntityType,
} from '@/lib/copy';
import { downloadCsv } from '@/lib/csv';
import { formatIstDateTime } from '@/lib/format';
import type { AuditLogDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function ActivityLogPage() {
  const { showToast } = useToast();
  const [rows, setRows] = useState<AuditLogDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [entityType, setEntityType] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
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
            limit,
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
    [page, limit, search, entityType, fromDate, toDate],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadLogs(c.signal);
    return () => c.abort();
  }, [loadLogs]);

  const handleExportCsv = () => {
    if (rows.length === 0) {
      showToast('No activity records to export.', 'info');
      return;
    }
    downloadCsv(
      `activity-log-page-${page}.csv`,
      ['When (IST)', 'Activity', 'Area', 'Done By', 'Role', 'Phone', 'Note'],
      rows.map((r) => [
        formatIstDateTime(r.createdAt),
        formatAuditAction(r.action),
        formatEntityType(r.entityType),
        r.actorUser?.fullName ?? 'System',
        r.actorRole ? ROLE_LABELS[r.actorRole] ?? 'Team' : 'System',
        r.actorUser?.phone ?? '',
        r.reason ?? '',
      ]),
    );
    showToast(`Exported ${rows.length} activity entries.`);
  };

  const columns: TableColumn<AuditLogDto>[] = [
    {
      key: 'action',
      header: 'Activity',
      sortValue: (r) => formatAuditAction(r.action),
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
      sortValue: (r) => formatEntityType(r.entityType),
      render: (r) => (
        <span className="text-sm text-hills-secondary">
          {formatEntityType(r.entityType)}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Done By',
      sortValue: (r) => r.actorUser?.fullName ?? 'System',
      render: (r) => (
        <div>
          <p className="text-sm text-hills-text">
            {r.actorUser?.fullName ?? 'System'}
          </p>
          <p className="text-xs text-hills-muted">
            {r.actorRole ? ROLE_LABELS[r.actorRole] ?? 'Team' : 'Automated'}
            {r.actorUser?.phone ? ` · ${r.actorUser.phone}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'time',
      header: 'When',
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
  ];

  const hasFilters = Boolean(search || entityType || fromDate || toDate);

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Activity Log
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Complete history of approvals, billing adjustments, salaries, settings, and catalog updates
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={rows.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
        </div>
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by activity, note, or team member name/phone..."
        onClearAll={
          hasFilters
            ? () => {
                setSearch('');
                setEntityType('');
                setFromDate('');
                setToDate('');
                setPage(1);
              }
            : undefined
        }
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
          <option value="">All areas</option>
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
          title="No matching activity found"
          description="Actions across customers, delivery areas, milk sizes, salaries, and payments appear here automatically."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setSelected}
          meta={meta}
          onPageChange={setPage}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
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
                {selected.actorUser?.phone ? (
                  <span className="text-xs text-hills-secondary">
                    {' '}
                    ({selected.actorUser.phone})
                  </span>
                ) : null}
              </p>
              {selected.actorRole ? (
                <p>
                  <span className="text-hills-muted">Role: </span>
                  <strong>{ROLE_LABELS[selected.actorRole] ?? 'Team'}</strong>
                </p>
              ) : null}
              {selected.reason ? (
                <p>
                  <span className="text-hills-muted">Note / Reason: </span>
                  <strong>{selected.reason}</strong>
                </p>
              ) : null}
              {selected.ipAddress ? (
                <p className="text-xs text-hills-muted">
                  Network address: <span className="font-medium text-hills-secondary">{selected.ipAddress}</span>
                </p>
              ) : null}
            </div>
            {selected.beforeJson && Object.keys(selected.beforeJson).length > 0 ? (
              <div className="rounded-xl border border-hills-border bg-white p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  Previous Details
                </p>
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(selected.beforeJson).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-hills-muted">{formatAuditFieldLabel(k)}</dt>
                      <dd className="text-right font-medium text-hills-text">
                        {formatAuditDetailValue(v, k)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ) : null}
            {selected.afterJson && Object.keys(selected.afterJson).length > 0 ? (
              <div className="rounded-xl border border-hills-border bg-white p-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  Updated Details
                </p>
                <dl className="space-y-1.5 text-xs">
                  {Object.entries(selected.afterJson).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-3">
                      <dt className="text-hills-muted">{formatAuditFieldLabel(k)}</dt>
                      <dd className="text-right font-medium text-hills-text">
                        {formatAuditDetailValue(v, k)}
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
