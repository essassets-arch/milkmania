'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, RefreshCw, RotateCcw, Wallet } from 'lucide-react';
import {
  financeApi,
  v3FinanceApi,
  type FinanceAnalyticsDto,
  type RefundRecordDto,
} from '@/lib/finance-api';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';

type AccountRow = Awaited<ReturnType<typeof financeApi.getAccounts>>['items'][number];

export default function WalletRefundsReportsPage() {
  const { showToast } = useToast();
  const { canWrite, syncIfAuthorityError } = useAuthority();
  const allowWriteRefunds = canWrite('finance_refunds');
  const [accounts, setAccounts] = useState<AccountRow[]>([]);
  const [refunds, setRefunds] = useState<RefundRecordDto[]>([]);
  const [analytics, setAnalytics] = useState<FinanceAnalyticsDto | null>(null);
  const [busy, setBusy] = useState(false);

  // Wallet adjustment form
  const [walCustomerId, setWalCustomerId] = useState('');
  const [walDir, setWalDir] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [walAmountRs, setWalAmountRs] = useState('');
  const [walReason, setWalReason] = useState('');

  // Refund form
  const [refCustomerId, setRefCustomerId] = useState('');
  const [refAmountRs, setRefAmountRs] = useState('');
  const [refDest, setRefDest] = useState<'WALLET' | 'ORIGINAL_SOURCE'>('WALLET');
  const [refReason, setRefReason] = useState('');

  const loadAll = useCallback(async () => {
    try {
      const [accRes, refRes, anaRes] = await Promise.all([
        allowWriteRefunds
          ? financeApi.getAccounts({ page: 1, limit: 100 }).catch(() => ({ items: [] as AccountRow[] }))
          : Promise.resolve({ items: [] as AccountRow[] }),
        v3FinanceApi.listRefunds(),
        v3FinanceApi.getAnalytics(),
      ]);
      setAccounts(accRes.items);
      if (accRes.items[0]) {
        setWalCustomerId((prev) => prev || accRes.items[0]!.customerId);
        setRefCustomerId((prev) => prev || accRes.items[0]!.customerId);
      }
      setRefunds(refRes.items);
      setAnalytics(anaRes);
    } catch (err) {
      syncIfAuthorityError(err);
      showToast(err instanceof Error ? err.message : 'Could not load finance data.', 'error');
    }
  }, [allowWriteRefunds, showToast, syncIfAuthorityError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleWalletAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!walCustomerId || busy) return;
    setBusy(true);
    try {
      const res = await v3FinanceApi.adjustWallet({
        customerId: walCustomerId,
        direction: walDir,
        amountMinor: Math.round((Number(walAmountRs) || 0) * 100),
        reason: walReason,
      });
      showToast(`Wallet updated! New balance: ${res.newBalanceFormatted}`, 'success');
      setWalAmountRs('');
      setWalReason('');
      await loadAll();
    } catch (err) {
      syncIfAuthorityError(err);
      showToast(err instanceof Error ? err.message : 'Wallet adjustment failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refCustomerId || busy) return;
    setBusy(true);
    try {
      await v3FinanceApi.createRefund({
        customerId: refCustomerId,
        amountMinor: Math.round((Number(refAmountRs) || 0) * 100),
        destination: refDest,
        reason: refReason,
      });
      showToast('Refund processed and recorded in customer ledger.', 'success');
      setRefAmountRs('');
      setRefReason('');
      await loadAll();
    } catch (err) {
      syncIfAuthorityError(err);
      showToast(err instanceof Error ? err.message : 'Refund failed.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Wallet Adjustments, Refunds &amp; Reports
          </h1>
          <p className="text-xs text-hills-secondary sm:text-sm">
            Recharge or adjust customer wallets with mandatory reasons, process refunds, and review
            payment &amp; prepaid pack reports
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold hover:bg-hills-subtle"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* Analytics KPI Cards */}
      {analytics ? (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-hills-border bg-white p-4">
            <p className="text-xs font-semibold text-hills-muted">Prepaid Packs Sold</p>
            <p className="mt-1 text-xl font-extrabold text-hills-green tabular-nums">
              {analytics.prepaidSummary.packsSold} ({analytics.prepaidSummary.totalLitresBooked}L)
            </p>
            <p className="text-[11px] text-hills-secondary">
              Collected {analytics.prepaidSummary.collectedFormatted} · Saved customers{' '}
              {analytics.prepaidSummary.customerSavingsFormatted}
            </p>
          </div>

          <div className="rounded-2xl border border-hills-border bg-white p-4">
            <p className="text-xs font-semibold text-hills-muted">Refunds Processed</p>
            <p className="mt-1 text-xl font-extrabold text-hills-brown tabular-nums">
              {analytics.refundSummary.totalFormatted}
            </p>
            <p className="text-[11px] text-hills-secondary">
              {analytics.refundSummary.count} verified refund records
            </p>
          </div>

          <div className="rounded-2xl border border-hills-border bg-white p-4 sm:col-span-2">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-hills-muted">
              <BarChart3 className="h-3.5 w-3.5 text-hills-green" />
              Order Payment Method Mix
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {analytics.paymentMethodMix.length === 0 ? (
                <span className="text-xs text-hills-muted">No extra orders yet.</span>
              ) : (
                analytics.paymentMethodMix.map((m) => (
                  <span
                    key={m.method}
                    className="rounded-xl border border-hills-border bg-hills-canvas px-3 py-1.5 text-xs font-semibold"
                  >
                    {m.method}: <strong>{m.totalFormatted}</strong> ({m.count})
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Two Action Forms: Wallet Adjustment & Refund (only when Write is enabled) */}
      {allowWriteRefunds ? (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleWalletAdjust}
          className="rounded-2xl border border-hills-border bg-white p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <Wallet className="h-5 w-5 text-hills-green" />
            <h2 className="text-base font-bold text-hills-text">
              Customer Wallet Recharge / Adjustment
            </h2>
          </div>

          <select
            value={walCustomerId}
            onChange={(e) => setWalCustomerId(e.target.value)}
            required
            className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          >
            {accounts.map((a) => (
              <option key={a.customerId} value={a.customerId}>
                {a.fullName} ({a.phone}) — Bal: {a.balanceFormatted}
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-3">
            <select
              value={walDir}
              onChange={(e) => setWalDir(e.target.value as 'CREDIT' | 'DEBIT')}
              className="rounded-xl border border-hills-border px-3 py-2 text-sm font-semibold"
            >
              <option value="CREDIT">+ Credit / Recharge</option>
              <option value="DEBIT">− Debit / Adjustment</option>
            </select>
            <input
              type="number"
              min={1}
              step="0.01"
              required
              value={walAmountRs}
              onChange={(e) => setWalAmountRs(e.target.value)}
              placeholder="Amount in ₹"
              className="rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <input
            type="text"
            required
            value={walReason}
            onChange={(e) => setWalReason(e.target.value)}
            placeholder="Mandatory audit reason (e.g. Cash prepaid recharge received)"
            className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {busy ? 'Processing...' : 'Apply Wallet Adjustment'}
          </button>
        </form>

        <form
          onSubmit={handleCreateRefund}
          className="rounded-2xl border border-hills-border bg-white p-5 space-y-3.5"
        >
          <div className="flex items-center gap-2">
            <RotateCcw className="h-5 w-5 text-hills-brown" />
            <h2 className="text-base font-bold text-hills-text">Issue Customer Refund</h2>
          </div>

          <select
            value={refCustomerId}
            onChange={(e) => setRefCustomerId(e.target.value)}
            required
            className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          >
            {accounts.map((a) => (
              <option key={a.customerId} value={a.customerId}>
                {a.fullName} ({a.phone})
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-3">
            <select
              value={refDest}
              onChange={(e) => setRefDest(e.target.value as 'WALLET' | 'ORIGINAL_SOURCE')}
              className="rounded-xl border border-hills-border px-3 py-2 text-sm font-semibold"
            >
              <option value="WALLET">Credit to Wallet</option>
              <option value="ORIGINAL_SOURCE">Original Source (Cashfree/UPI)</option>
            </select>
            <input
              type="number"
              min={1}
              step="0.01"
              required
              value={refAmountRs}
              onChange={(e) => setRefAmountRs(e.target.value)}
              placeholder="Refund ₹"
              className="rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <input
            type="text"
            required
            value={refReason}
            onChange={(e) => setRefReason(e.target.value)}
            placeholder="Reason (e.g. Damaged pouch verified within 24h)"
            className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
          />

          <button
            type="submit"
            disabled={busy}
            className="w-full rounded-xl bg-hills-brown py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60"
          >
            {busy ? 'Refunding...' : 'Issue Refund'}
          </button>
        </form>
      </div>
      ) : null}

      {/* Recent Refunds Table */}
      <div className="rounded-2xl border border-hills-border bg-white p-5 space-y-3">
        <h2 className="text-base font-bold text-hills-text">Recent Refunds Ledger</h2>
        {refunds.length === 0 ? (
          <p className="text-sm text-hills-muted">No refunds issued yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-hills-border text-hills-muted">
                  <th className="py-2 pr-4">Amount</th>
                  <th className="py-2 pr-4">Destination</th>
                  <th className="py-2 pr-4">Reason</th>
                  <th className="py-2">Date</th>
                </tr>
              </thead>
              <tbody>
                {refunds.map((r) => (
                  <tr key={r.id} className="border-b border-hills-border/60">
                    <td className="py-2.5 pr-4 font-bold text-hills-green tabular-nums">
                      {r.amountFormatted}
                    </td>
                    <td className="py-2.5 pr-4 font-semibold">{r.destination}</td>
                    <td className="py-2.5 pr-4 text-hills-secondary">{r.reason}</td>
                    <td className="py-2.5 text-hills-muted">
                      {new Date(r.createdAt).toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
