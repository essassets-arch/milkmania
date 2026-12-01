'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Wallet } from 'lucide-react';
import { formatInrFromMinor, getTodayIst } from '@milkmania/shared';
import { salaryApi } from '@/lib/finance-api';
import { ApiClientError } from '@/lib/api-client';
import type { SalarySummaryResponseDto } from '@/lib/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function FinanceSalariesPage() {
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [summary, setSummary] = useState<SalarySummaryResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Adjustment modal (Salaried payable days, Bonus, Advance recovery, Cash shortage)
  const [adjustTarget, setAdjustTarget] = useState<{
    statementId: string;
    fullName: string;
  } | null>(null);
  const [adjPayableDays, setAdjPayableDays] = useState('26');
  const [adjWorkingDays, setAdjWorkingDays] = useState('26');
  const [adjBonusRs, setAdjBonusRs] = useState('0');
  const [adjAdvanceRs, setAdjAdvanceRs] = useState('0');
  const [adjShortageRs, setAdjShortageRs] = useState('0');

  const loadSummary = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await salaryApi.getSummary(month, signal);
        setSummary(res);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load monthly delivery salaries.',
        );
      } finally {
        setLoading(false);
      }
    },
    [month],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadSummary(c.signal);
    return () => c.abort();
  }, [loadSummary]);

  const handleGenerate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await salaryApi.generateStatements(month);
      showToast(`Generated monthly salary statements for ${month}.`);
      await loadSummary();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not generate statements.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkPaid = async (statementId: string, name: string) => {
    if (busy) return;
    setBusy(true);
    try {
      await salaryApi.markPaid(statementId, 'Disbursed by Finance Team');
      showToast(`Marked salary paid for ${name}.`);
      await loadSummary();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not mark salary paid.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveAdjustments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || busy) return;
    setBusy(true);
    try {
      await salaryApi.adjustStatement(adjustTarget.statementId, {
        payableDays: Math.max(0, Number.parseInt(adjPayableDays, 10) || 26),
        workingDays: Math.max(1, Number.parseInt(adjWorkingDays, 10) || 26),
        bonusMinor: Math.max(0, Math.round((Number(adjBonusRs) || 0) * 100)),
        advanceRecoveryMinor: Math.max(0, Math.round((Number(adjAdvanceRs) || 0) * 100)),
        shortageDeductionMinor: Math.max(0, Math.round((Number(adjShortageRs) || 0) * 100)),
      });
      showToast(`Saved payroll adjustments for ${adjustTarget.fullName}.`);
      setAdjustTarget(null);
      await loadSummary();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save payroll adjustments.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Delivery Partner Salaries
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Monthly per-litre and percentage payouts including automatic leave-cover litres
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Salary month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <Wallet className="h-4 w-4" />
            Lock Statements
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadSummary()} /> : null}

      {summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Billing Month</p>
            <p className="mt-1 text-xl font-bold text-hills-text">{summary.periodMonth}</p>
            <p className="text-xs text-hills-secondary">
              {summary.startDate} to {summary.endDate}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Total Litres Delivered</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
              {summary.totalLitres} L
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Total Salary Payable</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {formatInrFromMinor(summary.totalSalaryMinor)}
            </p>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <h2 className="text-base font-semibold text-hills-text">Partner Payout Sheet</h2>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : !summary || summary.items.length === 0 ? (
          <EmptyState
            title="No delivery partners found"
            description="Partner salary rows will appear here automatically once milk deliveries are recorded."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3">Rate Rule</th>
                  <th className="py-2.5 px-3 text-right">Own Route</th>
                  <th className="py-2.5 px-3 text-right">Leave Cover</th>
                  <th className="py-2.5 px-3 text-right">Total Litres</th>
                  <th className="py-2.5 px-3 text-right">Gross Salary</th>
                  <th className="py-2.5 pl-3 text-right">Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {summary.items.map((row) => (
                  <tr key={row.deliveryBoyId} className="hover:bg-hills-canvas/40">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-hills-text">{row.fullName}</p>
                      <p className="text-xs text-hills-muted">{row.phone}</p>
                    </td>
                    <td className="py-3 px-3 text-xs text-hills-secondary">
                      {row.salaryMode === 'PERCENTAGE'
                        ? `${(row.commissionBps / 100).toFixed(1)}% of sales`
                        : `${formatInrFromMinor(row.ratePerLitreMinor)} / litre`}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {(row.ownVolumeMl / 1000).toFixed(1)} L
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-hills-green font-medium">
                      {(row.substituteVolumeMl / 1000).toFixed(1)} L
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">
                      {row.totalLitres} L
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-hills-text">
                      {formatInrFromMinor(row.grossSalaryMinor)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {row.statementStatus === 'PAID' ? (
                        <StatusBadge label="Paid" tone="green" />
                      ) : row.statementId ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setAdjustTarget({ statementId: row.statementId!, fullName: row.fullName });
                              setAdjPayableDays('26');
                              setAdjWorkingDays('26');
                              setAdjBonusRs('0');
                              setAdjAdvanceRs('0');
                              setAdjShortageRs('0');
                            }}
                            className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                          >
                            Adjust
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleMarkPaid(row.statementId!, row.fullName)}
                            className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Paid
                          </button>
                        </div>
                      ) : (
                        <StatusBadge label="Open" tone="neutral" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {adjustTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-hills-text/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveAdjustments}
            className="w-full max-w-md rounded-2xl border border-hills-border bg-white p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-hills-text">
                Payroll Adjustments — {adjustTarget.fullName}
              </h3>
              <p className="text-xs text-hills-secondary">
                Set salaried payable days, bonus, advance recovery, or COD cash shortage deduction.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium">Payable Days</label>
                <input
                  type="number"
                  min="0"
                  max="31"
                  value={adjPayableDays}
                  onChange={(e) => setAdjPayableDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Working Days</label>
                <input
                  type="number"
                  min="1"
                  max="31"
                  value={adjWorkingDays}
                  onChange={(e) => setAdjWorkingDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium">Bonus (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adjBonusRs}
                  onChange={(e) => setAdjBonusRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Advance (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adjAdvanceRs}
                  onChange={(e) => setAdjAdvanceRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Shortage (₹)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={adjShortageRs}
                  onChange={(e) => setAdjShortageRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustTarget(null)}
                className="rounded-xl border border-hills-border px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Adjustments'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
