'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Camera, CheckCircle2, RefreshCw, X, XCircle } from 'lucide-react';
import { getTodayIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import {
  vendorOpsApi,
  type BoySheetRow,
  type VendorReconciliationResponse,
} from '@/lib/vendor-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { DateRangeControl } from '@/components/ui/DateRangeControl';
import { NumberStepper } from '@/components/ui/NumberStepper';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function VendorReconciliationInner() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { canEdit } = useAuthority();
  const allowEditRecon = canEdit('vendor_reconciliation');
  const todayIst = useMemo(() => getTodayIst(), []);

  const initialDate = useMemo(() => {
    const q = searchParams.get('date');
    return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : todayIst;
  }, [searchParams, todayIst]);

  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState(initialDate);

  useEffect(() => {
    const q = searchParams.get('date');
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) {
      setFromDate(q);
      setToDate(q);
    }
  }, [searchParams]);

  const isSingleDay = fromDate === toDate;

  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [returnEdits, setReturnEdits] = useState<Record<string, string>>({});
  const [photoPreview, setPhotoPreview] = useState<{ url: string; title: string } | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (start: string, end: string) => {
    setLoading(true);
    setError(null);
    try {
      const r =
        start === end
          ? await vendorOpsApi.getReconciliation({ date: start })
          : await vendorOpsApi.getReconciliation({ fromDate: start, toDate: end });
      setRecon(r);
      const ret: Record<string, string> = {};
      for (const s of r.boySheets) {
        ret[s.allocationId] = String(s.returnedPouches);
      }
      setReturnEdits(ret);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not load 0-0 sheet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(fromDate, toDate);
  }, [fromDate, toDate, loadData]);

  const openLeakagePhoto = async (claimId: string, title: string) => {
    try {
      const blob = await vendorOpsApi.fetchLeakagePhoto(claimId);
      const url = URL.createObjectURL(blob);
      if (photoPreview?.url) URL.revokeObjectURL(photoPreview.url);
      setPhotoPreview({ url, title });
    } catch {
      showToast('Could not load leakage proof photo.', 'error');
    }
  };

  const handleSaveReturn = async (allocationId: string) => {
    if (allocationId.startsWith('standalone_')) return;
    setBusyId(allocationId);
    try {
      const val = Math.max(0, Math.trunc(Number(returnEdits[allocationId]) || 0));
      await vendorOpsApi.updateReturns(allocationId, val);
      showToast('Returned pouches updated.');
      await loadData(fromDate, toDate);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update returns.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewClaim = async (claimId: string, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(claimId);
    try {
      await vendorOpsApi.reviewLeakage(claimId, decision);
      showToast(
        decision === 'APPROVE'
          ? 'Leakage claim approved and accounted into 0-0 sheet.'
          : 'Leakage claim rejected.',
      );
      await loadData(fromDate, toDate);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not review leakage.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const claimColumns: TableColumn<VendorReconciliationResponse['pendingClaims'][number]>[] = [
    {
      key: 'partner',
      header: 'Delivery Partner',
      sortValue: (c) => c.deliveryBoyName,
      render: (c) => (
        <div>
          <p className="font-semibold text-hills-text">{c.deliveryBoyName}</p>
          <p className="text-xs text-hills-muted tabular-nums">{c.supplyDate}</p>
        </div>
      ),
    },
    {
      key: 'wasted',
      header: 'Wasted Pouches',
      align: 'right',
      sortValue: (c) => c.wastedPouches,
      render: (c) => (
        <span className="font-bold tabular-nums text-amber-900">{c.wastedPouches}</span>
      ),
    },
    {
      key: 'captured',
      header: 'Captured At',
      sortValue: (c) => new Date(c.capturedAt).getTime(),
      render: (c) => (
        <span className="text-xs text-hills-secondary whitespace-nowrap">
          {formatIstDateTime(c.capturedAt)}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      sortValue: (c) => c.notes ?? null,
      render: (c) => <span className="text-xs text-hills-secondary">{c.notes || '—'}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (c) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={() =>
              void openLeakagePhoto(c.id, `${c.deliveryBoyName} — ${c.wastedPouches} pouches`)
            }
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
          >
            <Camera className="h-3.5 w-3.5 text-hills-green" />
            View Photo
          </button>
          {allowEditRecon ? (
            <>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => void handleReviewClaim(c.id, 'APPROVE')}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Approve
              </button>
              <button
                type="button"
                disabled={busyId === c.id}
                onClick={() => void handleReviewClaim(c.id, 'REJECT')}
                className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-50"
              >
                <XCircle className="h-3.5 w-3.5" />
                Reject
              </button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  const sheetColumns: TableColumn<BoySheetRow>[] = [
    ...(isSingleDay
      ? []
      : ([
          {
            key: 'date',
            header: 'Date',
            sortValue: (s: BoySheetRow) => s.supplyDate ?? '',
            render: (s: BoySheetRow) => (
              <span className="font-semibold tabular-nums text-hills-text">
                {s.supplyDate ?? fromDate}
              </span>
            ),
          },
        ] as TableColumn<BoySheetRow>[])),
    {
      key: 'partner',
      header: 'Delivery Partner',
      sortValue: (s) => s.deliveryBoyName,
      render: (s) => (
        <div>
          <p className="font-semibold text-hills-text">{s.deliveryBoyName}</p>
          <p className="text-xs text-hills-muted">{s.vendorName}</p>
        </div>
      ),
    },
    {
      key: 'assigned',
      header: 'Assigned',
      align: 'right',
      sortValue: (s) => s.allocatedPouches,
      render: (s) => (
        <span className="font-semibold tabular-nums">
          {((s.allocatedVolumeMl ?? s.allocatedPouches * 1000) / 1000).toFixed(1)} L{' '}
          <span className="text-xs font-normal text-hills-secondary">
            ({s.allocatedPouches} pcs)
          </span>
        </span>
      ),
    },
    {
      key: 'delivered',
      header: 'Delivered',
      align: 'right',
      sortValue: (s) => s.deliveredPouches,
      render: (s) => (
        <span className="font-semibold tabular-nums text-hills-green">
          {s.deliveredPouches}
        </span>
      ),
    },
    {
      key: 'leakage',
      header: 'Approved Leak',
      align: 'right',
      sortValue: (s) => s.approvedLeakagePouches,
      render: (s) => (
        <span className="tabular-nums">
          {s.approvedLeakagePouches}
          {s.pendingLeakagePouches > 0 ? (
            <span className="ml-1 text-xs text-amber-700">
              (+{s.pendingLeakagePouches} pending)
            </span>
          ) : null}
        </span>
      ),
    },
    {
      key: 'returned',
      header: 'Returned',
      sortValue: (s) => Number(returnEdits[s.allocationId] ?? s.returnedPouches) || 0,
      render: (s) =>
        s.allocationId.startsWith('standalone_') ? (
          <span className="text-xs text-hills-muted">0</span>
        ) : allowEditRecon ? (
          <div className="inline-flex items-center gap-1.5">
            <NumberStepper
              compact
              step={1}
              min={0}
              ariaLabel={`Returned pouches for ${s.deliveryBoyName}`}
              value={returnEdits[s.allocationId] ?? '0'}
              onChange={(val) =>
                setReturnEdits((prev) => ({ ...prev, [s.allocationId]: val }))
              }
            />
            <button
              type="button"
              disabled={busyId === s.allocationId}
              onClick={() => void handleSaveReturn(s.allocationId)}
              className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
            >
              Save
            </button>
          </div>
        ) : (
          <span className="tabular-nums text-xs font-semibold text-hills-text">
            {s.returnedPouches}
          </span>
        ),
    },
    {
      key: 'variance',
      header: 'Variance',
      align: 'right',
      sortValue: (s) => s.variancePouches,
      render: (s) => (
        <span
          className={`font-bold tabular-nums ${
            s.variancePouches === 0 ? 'text-hills-green' : 'text-amber-800'
          }`}
        >
          {s.variancePouches > 0 ? `+${s.variancePouches}` : s.variancePouches}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      sortValue: (s) => (s.isBalanced ? 1 : 0),
      render: (s) => (
        <StatusBadge
          label={s.isBalanced ? '0-0 Balanced' : 'Needs Check'}
          tone={s.isBalanced ? 'green' : 'amber'}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-hills-text">
            0-0 Daily Reconciliation &amp; Leakage Proofs
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Assigned = Delivered + Approved Leakage + Returned Unopened (Target Variance: 0).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl
            fromDate={fromDate}
            toDate={toDate}
            showTomorrow={false}
            onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
              setFromDate(nextFrom);
              setToDate(nextTo);
            }}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(fromDate, toDate)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadData(fromDate, toDate)} />
      ) : null}

      {recon ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-xl border border-hills-border bg-white p-4">
            <p className="text-xs text-hills-muted">Imported Pouches</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {recon.totals.totalImportedPouches}
            </p>
            <p className="text-xs text-hills-secondary">
              {recon.totals.unallocatedPouches} unallocated
            </p>
          </div>
          <div className="rounded-xl border border-hills-border bg-white p-4">
            <p className="text-xs text-hills-muted">Dispatched</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {recon.totals.allocatedPouches}
            </p>
          </div>
          <div className="rounded-xl border border-hills-border bg-white p-4">
            <p className="text-xs text-hills-muted">Delivered</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
              {recon.totals.deliveredPouches}
            </p>
          </div>
          <div className="rounded-xl border border-hills-border bg-white p-4">
            <p className="text-xs text-hills-muted">Approved Leak + Return</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-brown">
              {recon.totals.approvedLeakagePouches + recon.totals.returnedPouches}
            </p>
            <p className="text-xs text-hills-secondary">
              {recon.totals.approvedLeakagePouches} leaked · {recon.totals.returnedPouches} returned
            </p>
          </div>
          <div
            className={`rounded-xl border p-4 ${
              recon.totals.isBalanced
                ? 'border-emerald-200 bg-hills-green-soft/60'
                : 'border-amber-300 bg-amber-50'
            }`}
          >
            <p className="text-xs text-hills-secondary">0-0 Variance</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {recon.totals.variancePouches}
            </p>
            <p className="text-xs font-medium text-hills-secondary">
              {recon.totals.isBalanced ? 'Exact 0-0 match' : 'Needs check'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Pending Camera-Verified Leakage Claims Table */}
      <section className="space-y-3">
        <h2 className="text-base font-bold text-hills-text">
          Pending Camera-Verified Leakage Claims ({recon?.pendingClaims.length ?? 0})
        </h2>
        {loading && !recon ? (
          <TableSkeleton rows={3} cols={5} />
        ) : !recon || recon.pendingClaims.length === 0 ? (
          <EmptyState
            title="No pending leakage reports"
            description={`Zero unreviewed camera leakage proofs for ${isSingleDay ? fromDate : `${fromDate} to ${toDate}`}.`}
          />
        ) : (
          <DataTable
            columns={claimColumns}
            rows={recon.pendingClaims}
            rowKey={(c) => c.id}
            defaultSort={{ key: 'captured', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </section>

      {/* Partner-Wise 0-0 Sheet Table */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-hills-text">Partner-Wise 0-0 Sheet</h2>
          {recon ? (
            <StatusBadge
              label={
                recon.totals.isBalanced
                  ? '0-0 Balanced'
                  : `Variance: ${recon.totals.variancePouches} pouches`
              }
              tone={recon.totals.isBalanced ? 'green' : 'amber'}
            />
          ) : null}
        </div>

        {loading && !recon ? (
          <TableSkeleton rows={4} cols={7} />
        ) : !recon || recon.boySheets.length === 0 ? (
          <EmptyState
            title="No dispatches recorded for this period"
            description="Assign pouches on the Daily Dispatch tab to start 0-0 reconciliation tracking."
          />
        ) : (
          <DataTable
            columns={sheetColumns}
            rows={recon.boySheets}
            rowKey={(s) => s.allocationId}
            clientPagination
            defaultPageSize={25}
          />
        )}
      </section>

      {/* Live Camera Photo Modal */}
      {photoPreview ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-hills-text/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={photoPreview.title}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-hills-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-hills-border px-4 py-3">
              <h3 className="text-sm font-bold text-hills-text">{photoPreview.title}</h3>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(photoPreview.url);
                  setPhotoPreview(null);
                }}
                aria-label="Close photo"
                className="rounded-lg p-1 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-hills-canvas p-4">
              <img
                src={photoPreview.url}
                alt={photoPreview.title}
                className="max-h-[70vh] w-full rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function VendorReconciliationPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={4} cols={6} />}>
      <VendorReconciliationInner />
    </Suspense>
  );
}
