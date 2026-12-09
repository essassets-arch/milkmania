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
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function formatSourceLabel(sourceType: 'MILK_BILL' | 'PRODUCT_ORDER'): string {
  return sourceType === 'PRODUCT_ORDER' ? 'Product Order' : 'Milk Bill';
}

export default function CodCashPage() {
  const { showToast } = useToast();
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
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <h2 className="text-base font-semibold text-hills-text">Cash in Hand by Partner</h2>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : !data || data.boyBalances.length === 0 ? (
          <EmptyState
            title="No delivery partners found"
            description="When delivery partners collect cash from customers, their cash-in-hand balances appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3 text-right">Total Collected</th>
                  <th className="py-2.5 px-3 text-right">Handed Over</th>
                  <th className="py-2.5 px-3 text-right">Cash Limit</th>
                  <th className="py-2.5 px-3 text-right">Cash in Hand</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {data.boyBalances.map((b) => (
                  <tr
                    key={b.deliveryBoyId}
                    className={b.isOverLimit ? 'bg-amber-50/60 hover:bg-amber-50' : 'hover:bg-hills-canvas/40'}
                  >
                    <td className="py-3 pr-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-hills-text">{b.fullName}</p>
                        {b.isOverLimit ? <StatusBadge label="Over Limit" tone="red" /> : null}
                      </div>
                      <p className="text-xs text-hills-muted">{b.phone}</p>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {formatPaise(b.totalCollectedMinor)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-hills-secondary">
                      {formatPaise(b.totalHandedOverMinor)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-xs text-hills-secondary">
                      {b.cashLimitMinor ? formatPaise(b.cashLimitMinor) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold">
                      <span
                        className={
                          b.isOverLimit
                            ? 'text-hills-danger'
                            : b.cashInHandMinor > 0
                              ? 'text-amber-700'
                              : 'text-hills-green'
                        }
                      >
                        {formatPaise(b.cashInHandMinor)}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {b.cashInHandMinor > 0 ? (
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
                        <StatusBadge label="Settled" tone="green" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent COD Collections Log */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-hills-text">Recent COD Collections</h2>
          <span className="text-xs text-hills-muted">
            Latest {data?.recentCollections.length ?? 0} entries
          </span>
        </div>
        {loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : !data || data.recentCollections.length === 0 ? (
          <EmptyState
            title="No COD collections recorded yet"
            description="Cash collected by delivery partners during doorstep deliveries appears here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 px-3">Delivery Partner</th>
                  <th className="py-2 px-3">Source</th>
                  <th className="py-2 px-3">Date</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 pl-3 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {data.recentCollections.map((c) => (
                  <tr key={c.id} className="hover:bg-hills-canvas/40">
                    <td className="py-2.5 pr-3">
                      <p className="font-medium text-hills-text">{c.customerName}</p>
                      {c.notes ? <p className="text-xs text-hills-muted">{c.notes}</p> : null}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-hills-secondary">
                      {partnerNameById.get(c.deliveryBoyId) ?? 'Delivery Partner'}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-hills-secondary">
                      {formatSourceLabel(c.sourceType)}
                    </td>
                    <td className="py-2.5 px-3 text-xs text-hills-secondary">
                      {c.collectionDate}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold tabular-nums text-hills-text">
                      {formatPaise(c.amountMinor)}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      {c.handoverId ? (
                        <StatusBadge label="Handed Over" tone="green" />
                      ) : (
                        <StatusBadge label="In Hand" tone="amber" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Handovers */}
      {data && data.recentHandovers.length > 0 ? (
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-3">
          <h2 className="text-base font-semibold text-hills-text">Recent Cash Handovers</h2>
          <div className="divide-y divide-hills-border text-sm">
            {data.recentHandovers.map((h) => {
              const variance = h.varianceMinor ?? 0;
              return (
                <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-hills-text">{h.deliveryBoyName}</p>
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
                    <p className="text-xs text-hills-muted">
                      Confirmed by {h.confirmedByName} · {formatIstDateTime(h.confirmedAt)}
                      {typeof h.declaredMinor === 'number' &&
                      typeof h.verifiedMinor === 'number' &&
                      h.declaredMinor !== h.verifiedMinor
                        ? ` · Declared ${formatPaise(h.declaredMinor)} vs Counted ${formatPaise(h.verifiedMinor)}`
                        : ''}
                      {h.notes ? ` · ${h.notes}` : ''}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-hills-green">
                    {formatPaise(h.amountMinor)}
                  </span>
                </div>
              );
            })}
          </div>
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
