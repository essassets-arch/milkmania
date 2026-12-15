'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, CheckCircle2, RefreshCw } from 'lucide-react';
import {
  formatInrFromMinor as formatPaise,
  rupeesToPaise,
} from '@milkmania/shared';
import { codCashApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import type { CodCashBalancesResponseDto } from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

function formatSourceLabel(sourceType: 'MILK_BILL' | 'PRODUCT_ORDER'): string {
  return sourceType === 'PRODUCT_ORDER' ? 'Product Order' : 'Milk Bill';
}

export default function CodCashPage() {
  const { showToast } = useToast();
  const { canWrite } = useAuthority();
  const canConfirmCash = canWrite('admin_cod_cash');
  const [data, setData] = useState<CodCashBalancesResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedBoy, setSelectedBoy] = useState<{
    deliveryBoyId: string;
    fullName: string;
    cashInHandMinor: number;
  } | null>(null);
  const [declaredRs, setDeclaredRs] = useState('');
  const [verifiedRs, setVerifiedRs] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await codCashApi.getBalances(signal);
      setData(res);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError ? err.userMessage : 'Could not load COD cash balances.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  const partnerNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of data?.boyBalances ?? []) {
      map.set(b.deliveryBoyId, b.fullName);
    }
    return map;
  }, [data]);

  const overLimitCount = useMemo(
    () => (data?.boyBalances ?? []).filter((b) => b.isOverLimit).length,
    [data],
  );

  const previewVarianceMinor = useMemo(() => {
    try {
      const d = rupeesToPaise(declaredRs.trim() || '0');
      const v = rupeesToPaise(verifiedRs.trim() || '0');
      return v - d;
    } catch {
      return null;
    }
  }, [declaredRs, verifiedRs]);

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBoy || submitting) return;
    let declaredMinor = 0;
    let verifiedMinor = 0;
    try {
      declaredMinor = rupeesToPaise(declaredRs.trim() || '0');
      verifiedMinor = rupeesToPaise(verifiedRs.trim() || '0');
    } catch {
      showToast('Please enter valid rupee amounts for declared and verified cash.', 'error');
      return;
    }
    if (verifiedMinor <= 0) {
      showToast('Verified cash counted must be greater than ₹0.', 'error');
      return;
    }
    if (verifiedMinor > selectedBoy.cashInHandMinor) {
      showToast(
        `Verified cash cannot exceed cash in hand (${formatPaise(selectedBoy.cashInHandMinor)}).`,
        'error',
      );
      return;
    }
    setSubmitting(true);
    try {
      await codCashApi.confirmHandover({
        deliveryBoyId: selectedBoy.deliveryBoyId,
        amountMinor: verifiedMinor,
        declaredMinor,
        verifiedMinor,
        notes: notes.trim() || undefined,
      });
      showToast(
        `Confirmed cash handover of ${formatPaise(verifiedMinor)} from ${selectedBoy.fullName}.`,
      );
      setSelectedBoy(null);
      setDeclaredRs('');
      setVerifiedRs('');
      setNotes('');
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not confirm cash handover.',
        'error',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Cash on Delivery (COD) Tracker
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Track customer cash held by delivery partners, monitor cash limits, and verify office handovers
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadData()} /> : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="md:col-span-2 rounded-2xl border border-hills-border bg-hills-surface p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">
              Total Cash Currently Held by Delivery Partners
            </p>
            <p className="mt-1 text-3xl font-bold tabular-nums text-hills-text">
              {formatPaise(data?.totalCashInHandMinor ?? 0)}
            </p>
            {data?.globalCodCashLimitMinor ? (
              <p className="mt-1 text-xs text-hills-secondary">
                Default partner cash limit: {formatPaise(data.globalCodCashLimitMinor)}
              </p>
            ) : null}
          </div>
          <div className="rounded-2xl bg-hills-green-soft p-3 text-hills-green">
            <Banknote className="h-7 w-7" />
          </div>
        </div>

        <div
          className={`rounded-2xl border p-5 flex flex-col justify-center ${
            overLimitCount > 0
              ? 'border-amber-300 bg-amber-50'
              : 'border-hills-border bg-hills-surface'
          }`}
        >
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">
            Cash Limit Alerts
          </p>
          <div className="mt-1 flex items-center gap-2">
            {overLimitCount > 0 ? (
              <AlertTriangle className="h-5 w-5 text-amber-700" />
            ) : (
              <CheckCircle2 className="h-5 w-5 text-hills-green" />
            )}
            <p
              className={`text-xl font-bold ${
                overLimitCount > 0 ? 'text-amber-900' : 'text-hills-green'
              }`}
            >
              {overLimitCount > 0
                ? `${overLimitCount} Partner${overLimitCount === 1 ? '' : 's'} Over Limit`
                : 'All Within Limit'}
            </p>
          </div>
          <p className="mt-1 text-xs text-hills-secondary">
            Collect cash handover from partners crossing their holding limit.
          </p>
        </div>
      </div>

      {/* Partner Cash Balances */}
      <div className="space-y-3">
        <h2 className="text-base font-semibold text-hills-text">Cash in Hand by Partner</h2>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : !data || data.boyBalances.length === 0 ? (
          <EmptyState
            title="No delivery partners found"
            description="When delivery partners collect cash from customers, their cash-in-hand balances appear here."
          />
        ) : (
          <DataTable<CodCashBalancesResponseDto['boyBalances'][number]>
            columns={((): TableColumn<CodCashBalancesResponseDto['boyBalances'][number]>[] => [
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (b) => b.fullName,
                render: (b) => (
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold text-hills-text">{b.fullName}</p>
                      {b.isOverLimit ? <StatusBadge label="Over Limit" tone="red" /> : null}
                    </div>
                    <p className="text-xs text-hills-muted">{b.phone}</p>
                  </div>
                ),
              },
              {
                key: 'collected',
                header: 'Total Collected',
                align: 'right',
                sortValue: (b) => b.totalCollectedMinor,
                render: (b) => (
                  <span className="tabular-nums">{formatPaise(b.totalCollectedMinor)}</span>
                ),
              },
              {
                key: 'handedOver',
                header: 'Handed Over',
                align: 'right',
                sortValue: (b) => b.totalHandedOverMinor,
                render: (b) => (
                  <span className="tabular-nums text-hills-secondary">
                    {formatPaise(b.totalHandedOverMinor)}
                  </span>
                ),
              },
              {
                key: 'limit',
                header: 'Cash Limit',
                align: 'right',
                sortValue: (b) => b.cashLimitMinor ?? 0,
                render: (b) => (
                  <span className="tabular-nums text-xs text-hills-secondary">
                    {b.cashLimitMinor ? formatPaise(b.cashLimitMinor) : '—'}
                  </span>
                ),
              },
              {
                key: 'inHand',
                header: 'Cash in Hand',
                align: 'right',
                sortValue: (b) => b.cashInHandMinor,
                render: (b) => (
                  <span
                    className={`tabular-nums font-bold ${
                      b.isOverLimit
                        ? 'text-hills-danger'
                        : b.cashInHandMinor > 0
                          ? 'text-amber-700'
                          : 'text-hills-green'
                    }`}
                  >
                    {formatPaise(b.cashInHandMinor)}
                  </span>
                ),
              },
              {
                key: 'action',
                header: 'Action',
                align: 'right',
                render: (b) =>
                  b.cashInHandMinor > 0 ? (
                    canConfirmCash ? (
                      <button
                        type="button"
                        onClick={() => {
                          const initRs = (b.cashInHandMinor / 100)
                            .toFixed(2)
                            .replace(/\.00$/, '');
                          setSelectedBoy(b);
                          setDeclaredRs(initRs);
                          setVerifiedRs(initRs);
                          setNotes('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Receive Cash
                      </button>
                    ) : (
                      <span className="text-xs text-hills-muted">View only</span>
                    )
                  ) : (
                    <StatusBadge label="Settled" tone="green" />
                  ),
              },
            ])()}
            rows={data.boyBalances}
            rowKey={(b) => b.deliveryBoyId}
            defaultSort={{ key: 'inHand', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </div>

      {/* Recent COD Collections Log */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-hills-text">Recent COD Collections</h2>
          <span className="text-xs text-hills-muted">
            Latest {data?.recentCollections.length ?? 0} entries
          </span>
        </div>
        {loading ? (
          <TableSkeleton rows={3} cols={6} />
        ) : !data || data.recentCollections.length === 0 ? (
          <EmptyState
            title="No COD collections recorded yet"
            description="Cash collected by delivery partners during doorstep deliveries appears here."
          />
        ) : (
          <DataTable<CodCashBalancesResponseDto['recentCollections'][number]>
            columns={((): TableColumn<
              CodCashBalancesResponseDto['recentCollections'][number]
            >[] => [
              {
                key: 'customer',
                header: 'Customer',
                sortValue: (c) => c.customerName,
                render: (c) => (
                  <div>
                    <p className="font-medium text-hills-text">{c.customerName}</p>
                    {c.notes ? <p className="text-xs text-hills-muted">{c.notes}</p> : null}
                  </div>
                ),
              },
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (c) => partnerNameById.get(c.deliveryBoyId) ?? 'Delivery Partner',
                render: (c) => (
                  <span className="text-xs text-hills-secondary">
                    {partnerNameById.get(c.deliveryBoyId) ?? 'Delivery Partner'}
                  </span>
                ),
              },
              {
                key: 'source',
                header: 'Source',
                sortValue: (c) => formatSourceLabel(c.sourceType),
                render: (c) => (
                  <span className="text-xs text-hills-secondary">
                    {formatSourceLabel(c.sourceType)}
                  </span>
                ),
              },
              {
                key: 'date',
                header: 'Date',
                sortValue: (c) => c.collectionDate,
                render: (c) => (
                  <span className="text-xs text-hills-secondary tabular-nums">
                    {c.collectionDate}
                  </span>
                ),
              },
              {
                key: 'amount',
                header: 'Amount',
                align: 'right',
                sortValue: (c) => c.amountMinor,
                render: (c) => (
                  <span className="font-semibold tabular-nums text-hills-text">
                    {formatPaise(c.amountMinor)}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                align: 'right',
                sortValue: (c) => (c.handoverId ? 1 : 0),
                render: (c) =>
                  c.handoverId ? (
                    <StatusBadge label="Handed Over" tone="green" />
                  ) : (
                    <StatusBadge label="In Hand" tone="amber" />
                  ),
              },
            ])()}
            rows={data.recentCollections}
            rowKey={(c) => c.id}
            defaultSort={{ key: 'date', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </div>

      {/* Recent Handovers */}
      {data && data.recentHandovers.length > 0 ? (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-hills-text">Recent Cash Handovers</h2>
          <DataTable<CodCashBalancesResponseDto['recentHandovers'][number]>
            columns={((): TableColumn<
              CodCashBalancesResponseDto['recentHandovers'][number]
            >[] => [
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (h) => h.deliveryBoyName,
                render: (h) => {
                  const variance = h.varianceMinor ?? 0;
                  return (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-hills-text">{h.deliveryBoyName}</span>
                      {variance < 0 ? (
                        <StatusBadge
                          label={`Shortage ${formatPaise(Math.abs(variance))}`}
                          tone="red"
                        />
                      ) : variance > 0 ? (
                        <StatusBadge
                          label={`Excess ${formatPaise(variance)}`}
                          tone="amber"
                        />
                      ) : null}
                    </div>
                  );
                },
              },
              {
                key: 'confirmedBy',
                header: 'Confirmed By',
                sortValue: (h) => h.confirmedByName,
                render: (h) => (
                  <span className="text-xs text-hills-secondary">{h.confirmedByName}</span>
                ),
              },
              {
                key: 'confirmedAt',
                header: 'Confirmed On',
                sortValue: (h) => new Date(h.confirmedAt).getTime(),
                render: (h) => (
                  <span className="text-xs text-hills-muted whitespace-nowrap">
                    {formatIstDateTime(h.confirmedAt)}
                  </span>
                ),
              },
              {
                key: 'notes',
                header: 'Verification Details',
                sortValue: (h) => h.notes ?? null,
                render: (h) => (
                  <span className="text-xs text-hills-secondary">
                    {typeof h.declaredMinor === 'number' &&
                    typeof h.verifiedMinor === 'number' &&
                    h.declaredMinor !== h.verifiedMinor
                      ? `Declared ${formatPaise(h.declaredMinor)} vs Counted ${formatPaise(h.verifiedMinor)}`
                      : ''}
                    {h.notes
                      ? `${typeof h.declaredMinor === 'number' && typeof h.verifiedMinor === 'number' && h.declaredMinor !== h.verifiedMinor ? ' · ' : ''}${h.notes}`
                      : typeof h.declaredMinor === 'number' &&
                          typeof h.verifiedMinor === 'number' &&
                          h.declaredMinor !== h.verifiedMinor
                        ? ''
                        : '—'}
                  </span>
                ),
              },
              {
                key: 'amount',
                header: 'Verified Cash',
                align: 'right',
                sortValue: (h) => h.amountMinor,
                render: (h) => (
                  <span className="font-semibold tabular-nums text-hills-green">
                    {formatPaise(h.amountMinor)}
                  </span>
                ),
              },
            ])()}
            rows={data.recentHandovers}
            rowKey={(h) => h.id}
            defaultSort={{ key: 'confirmedAt', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        </div>
      ) : null}

      {/* Handover Confirmation Full-Screen Form */}
      <SlideOverDrawer
        open={Boolean(selectedBoy)}
        onClose={() => setSelectedBoy(null)}
        title={selectedBoy ? `Verify Cash Handover — ${selectedBoy.fullName}` : 'Verify Cash Handover'}
        subtitle={
          selectedBoy
            ? `Current cash in hand: ${formatPaise(selectedBoy.cashInHandMinor)}`
            : undefined
        }
      >
        {selectedBoy ? (
          <form onSubmit={handleConfirmHandover} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="cod-declared" className="block text-sm font-medium text-hills-text">
                  Declared by Partner (₹) *
                </label>
                <input
                  id="cod-declared"
                  type="number"
                  required
                  min="0"
                  step="0.01"
                  value={declaredRs}
                  onChange={(e) => setDeclaredRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cod-verified" className="block text-sm font-medium text-hills-text">
                  Verified Cash Counted (₹) *
                </label>
                <input
                  id="cod-verified"
                  type="number"
                  required
                  min="0.01"
                  step="0.01"
                  max={(selectedBoy.cashInHandMinor / 100).toFixed(2)}
                  value={verifiedRs}
                  onChange={(e) => setVerifiedRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>

            {previewVarianceMinor !== null ? (
              <div
                className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${
                  previewVarianceMinor === 0
                    ? 'bg-hills-green-soft text-hills-green'
                    : previewVarianceMinor < 0
                      ? 'bg-red-50 text-hills-danger'
                      : 'bg-amber-50 text-amber-800'
                }`}
              >
                {previewVarianceMinor === 0
                  ? 'Exact match — zero cash variance.'
                  : previewVarianceMinor < 0
                    ? `Cash shortage of ${formatPaise(Math.abs(previewVarianceMinor))} (counted less than declared).`
                    : `Cash excess of ${formatPaise(previewVarianceMinor)} (counted more than declared).`}
              </div>
            ) : null}

            <div>
              <label htmlFor="cod-note" className="block text-sm font-medium text-hills-text">
                Note (optional)
              </label>
              <input
                id="cod-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Received in office cash box"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-hills-border pt-4">
              <button
                type="button"
                onClick={() => setSelectedBoy(null)}
                className="rounded-xl border border-hills-border bg-white px-5 py-2.5 text-sm font-medium hover:bg-hills-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-hills-green px-6 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {submitting ? 'Confirming...' : 'Confirm Cash Received'}
              </button>
            </div>
          </form>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
