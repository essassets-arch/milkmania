'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, RefreshCw } from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { codCashApi } from '@/lib/finance-api';
import { useAuthority } from '@/lib/use-authority';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import type { CodCashBalancesResponseDto } from '@/lib/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function FinanceCodCashPage() {
  const { showToast } = useToast();
  const { canWrite, syncIfAuthorityError } = useAuthority();
  const allowHandover = canWrite('finance_cod_cash');
  const [data, setData] = useState<CodCashBalancesResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedBoy, setSelectedBoy] = useState<{
    deliveryBoyId: string;
    fullName: string;
    cashInHandMinor: number;
  } | null>(null);
  const [handoverRs, setHandoverRs] = useState('');
  const [declaredRs, setDeclaredRs] = useState('');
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

  const handleConfirmHandover = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBoy || submitting) return;
    const amountMinor = Math.round((Number(handoverRs) || 0) * 100);
    const declaredMinor = Math.round((Number(declaredRs || handoverRs) || 0) * 100);
    if (amountMinor <= 0) {
      showToast('Please enter a valid verified cash amount.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      await codCashApi.confirmHandover({
        deliveryBoyId: selectedBoy.deliveryBoyId,
        amountMinor,
        declaredMinor,
        verifiedMinor: amountMinor,
        notes: notes.trim() || undefined,
      });
      const variance = amountMinor - declaredMinor;
      const varianceText =
        variance < 0
          ? ` (Shortage: ${formatInrFromMinor(Math.abs(variance))})`
          : variance > 0
            ? ` (Excess: ${formatInrFromMinor(variance)})`
            : '';
      showToast(
        `Confirmed cash handover of ${formatInrFromMinor(amountMinor)} from ${selectedBoy.fullName}${varianceText}.`,
      );
      setSelectedBoy(null);
      setHandoverRs('');
      setDeclaredRs('');
      setNotes('');
      await loadData();
    } catch (err) {
      syncIfAuthorityError(err);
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
            COD Cash Handovers
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Track cash collected by delivery partners from customers and confirm deposit handovers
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

      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 flex items-center justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">
            Total Cash Currently Held by Delivery Partners
          </p>
          <p className="mt-1 text-3xl font-bold tabular-nums text-hills-text">
            {formatInrFromMinor(data?.totalCashInHandMinor ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl bg-hills-green-soft p-3 text-hills-green">
          <Banknote className="h-7 w-7" />
        </div>
      </div>

      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <h2 className="text-base font-semibold text-hills-text">Cash in Hand by Partner</h2>
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : !data || data.boyBalances.length === 0 ? (
          <EmptyState
            title="No COD collections recorded yet"
            description="Cash collected during deliveries will appear here immediately."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3 text-right">Total Collected</th>
                  <th className="py-2.5 px-3 text-right">Handed Over</th>
                  <th className="py-2.5 px-3 text-right">Cash in Hand</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {data.boyBalances.map((b) => (
                  <tr key={b.deliveryBoyId} className="hover:bg-hills-canvas/40">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-hills-text">{b.fullName}</p>
                      <p className="text-xs text-hills-muted">{b.phone}</p>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {formatInrFromMinor(b.totalCollectedMinor)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-hills-secondary">
                      {formatInrFromMinor(b.totalHandedOverMinor)}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold">
                      <span className={b.cashInHandMinor > 0 ? 'text-amber-700' : 'text-hills-green'}>
                        {formatInrFromMinor(b.cashInHandMinor)}
                      </span>
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {b.cashInHandMinor > 0 ? (
                        allowHandover ? (
                          <button
                            type="button"
                            onClick={() => {
                              const amtStr = (b.cashInHandMinor / 100).toFixed(2).replace(/\.00$/, '');
                              setSelectedBoy(b);
                              setHandoverRs(amtStr);
                              setDeclaredRs(amtStr);
                              setNotes('');
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Confirm Deposit
                          </button>
                        ) : (
                          <StatusBadge label="View Only" tone="neutral" />
                        )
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

      {data && data.recentHandovers.length > 0 ? (
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-3">
          <h2 className="text-base font-semibold text-hills-text">Recent Cash Handovers</h2>
          <div className="divide-y divide-hills-border text-sm">
            {data.recentHandovers.map((h) => (
              <div key={h.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-medium text-hills-text">{h.deliveryBoyName}</p>
                  <p className="text-xs text-hills-muted">
                    Confirmed by {h.confirmedByName} · {formatIstDateTime(h.confirmedAt)}
                    {h.notes ? ` · ${h.notes}` : ''}
                  </p>
                </div>
                <span className="font-semibold tabular-nums text-hills-green">
                  {formatInrFromMinor(h.amountMinor)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {selectedBoy ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-hills-text/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleConfirmHandover}
            className="w-full max-w-md rounded-2xl border border-hills-border bg-white p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-hills-text">
                Confirm Cash Deposit — {selectedBoy.fullName}
              </h3>
              <p className="text-xs text-hills-secondary">
                Current cash in hand: {formatInrFromMinor(selectedBoy.cashInHandMinor)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="fin-cod-declared" className="block text-sm font-medium">
                  Rider Declared (₹)
                </label>
                <input
                  id="fin-cod-declared"
                  type="number"
                  min="0"
                  step="0.01"
                  value={declaredRs}
                  onChange={(e) => setDeclaredRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="fin-cod-amt" className="block text-sm font-medium">
                  Verified Count (₹) *
                </label>
                <input
                  id="fin-cod-amt"
                  type="number"
                  required
                  min="1"
                  step="0.01"
                  max={(selectedBoy.cashInHandMinor / 100).toFixed(2)}
                  value={handoverRs}
                  onChange={(e) => setHandoverRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            {declaredRs && handoverRs && Math.round(Number(handoverRs) * 100) !== Math.round(Number(declaredRs) * 100) ? (
              <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-medium text-amber-800">
                Variance:{' '}
                {Math.round(Number(handoverRs) * 100) < Math.round(Number(declaredRs) * 100)
                  ? `Shortage of ${formatInrFromMinor(Math.abs(Math.round((Number(handoverRs) - Number(declaredRs)) * 100)))}`
                  : `Excess of ${formatInrFromMinor(Math.round((Number(handoverRs) - Number(declaredRs)) * 100))}`}
              </p>
            ) : null}
            <div>
              <label htmlFor="fin-cod-note" className="block text-sm font-medium">
                Note (optional)
              </label>
              <input
                id="fin-cod-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Deposited at finance desk"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedBoy(null)}
                className="rounded-xl border border-hills-border px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {submitting ? 'Confirming...' : 'Confirm Cash Received'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
