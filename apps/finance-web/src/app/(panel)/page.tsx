'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calculator,
  CreditCard,
  Droplets,
  IndianRupee,
  Users,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { LEDGER_TYPE_LABELS } from '@/lib/copy';
import { financeApi, p2pApi } from '@/lib/finance-api';
import { useAuthority } from '@/lib/use-authority';
import {
  addDaysIst,
  formatIstDateTime,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
} from '@/lib/format';
import type {
  FinanceSummaryDto,
  LedgerEntryDto,
  P2pPaymentDto,
} from '@/lib/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { CardGridSkeleton, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type RangePreset = 'month' | 'last7' | 'today';

export default function FinanceOverviewPage() {
  const { canRead } = useAuthority();
  const showPayments = canRead('finance_payments');
  const showLedger = canRead('finance_ledger');
  const todayIst = useMemo(() => getTodayIst(), []);
  const [preset, setPreset] = useState<RangePreset>('month');

  const dateBounds = useMemo(() => {
    if (preset === 'today') return { fromDate: todayIst, toDate: todayIst };
    if (preset === 'last7') return { fromDate: addDaysIst(todayIst, -6), toDate: todayIst };
    const [y, m] = todayIst.split('-');
    const b = getIstMonthBounds(Number(y), Number(m));
    return { fromDate: b.startDate, toDate: b.endDate };
  }, [preset, todayIst]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [pendingQueue, setPendingQueue] = useState<P2pPaymentDto[]>([]);
  const [recentLedger, setRecentLedger] = useState<LedgerEntryDto[]>([]);

  const loadOverview = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [sumRes, payRes, ledRes] = await Promise.all([
          financeApi.getSummary(dateBounds, signal),
          showPayments
            ? p2pApi.list({ status: 'PENDING_REVIEW', limit: 5 }, signal).catch(() => null)
            : Promise.resolve(null),
          showLedger
            ? financeApi.getLedger({ limit: 6, sortOrder: 'desc' }, signal).catch(() => null)
            : Promise.resolve(null),
        ]);
        setSummary(sumRes);
        setPendingQueue(payRes?.items ?? []);
        setRecentLedger(ledRes?.items ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load finance overview right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [dateBounds, showPayments, showLedger],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadOverview(c.signal);
    return () => c.abort();
  }, [loadOverview]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Finance Overview
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Verify customer payments, monitor receivables, and track milk & extra order billing
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex rounded-xl border border-hills-border bg-hills-surface p-1"
          >
            {(
              [
                { id: 'month', label: 'This month' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'today', label: 'Today' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  preset === opt.id
                    ? 'bg-hills-green text-white shadow-sm'
                    : 'text-hills-secondary hover:bg-hills-subtle'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {showPayments ? (
            <Link
              href="/payments?status=PENDING_REVIEW"
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-hills-green-hover"
            >
              Check Waiting Payments
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : null}
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadOverview()} />
      ) : null}

      {/* 5 Clickable KPI Cards */}
      {loading && !summary ? (
        <CardGridSkeleton count={5} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <Link
            href="/payments?status=PENDING_REVIEW"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Waiting Payment Checks</span>
              <CreditCard className="h-4 w-4 text-hills-accent" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.p2pPendingCount ?? 0}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>{summary?.p2pPendingTotalFormatted ?? '₹0.00'} total</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/billing"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Total Revenue</span>
              <IndianRupee className="h-4 w-4 text-hills-green" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.totalRevenueFormatted ?? '₹0.00'}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>{summary?.leaveDaysSkippedCount ?? 0} leave days skipped</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/accounts?balanceFilter=DUE"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Customer Amount Due</span>
              <Users className="h-4 w-4 text-hills-danger" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.totalReceivablesFormatted ?? '₹0.00'}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Advance credit: {summary?.totalAdvanceCreditFormatted ?? '₹0.00'}</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/supply"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Incoming Supply Cost</span>
              <Droplets className="h-4 w-4 text-hills-info" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.supplyCostFormatted ?? '₹0.00'}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>{summary ? formatLitresFromMl(summary.supplyVolumeMl) : '0 L'} received</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/billing"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Net Margin</span>
              <Calculator className="h-4 w-4 text-hills-brown" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.netMarginFormatted ?? '₹0.00'}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Milk + extra minus supply</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>
        </div>
      )}

      {/* Primary Visual Summary + Optional Urgent Payment Queue */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section
          className={`rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm ${
            showPayments ? 'lg:col-span-7' : 'lg:col-span-12'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Billing & Collection Breakdown
              </h2>
              <p className="text-xs text-hills-secondary">
                Customer leave dates are excluded from milk billing automatically
              </p>
            </div>
            <Link
              href="/billing"
              className="text-xs font-semibold text-hills-green hover:underline"
            >
              Open calculator →
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <p className="text-xs text-hills-muted">Milk Billing</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {summary?.milkBillingFormatted ?? '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {summary ? formatLitresFromMl(summary.milkDeliverableLitresMl) : '0 L'}
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <p className="text-xs text-hills-muted">Extra Product Orders</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {summary?.addonOrdersRevenueFormatted ?? '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {summary?.addonOrdersCount ?? 0} active orders
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <p className="text-xs text-hills-muted">Approved Payment Receipts</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-green">
                {summary?.p2pApprovedTotalFormatted ?? '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {summary?.p2pApprovedCount ?? 0} verified payments
              </p>
            </div>
          </div>

          <div className="mt-5 rounded-xl border border-hills-border bg-hills-canvas/50 p-4 text-xs text-hills-secondary">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Approved: <strong>{summary?.p2pApprovedCount ?? 0}</strong> ({summary?.p2pApprovedTotalFormatted ?? '₹0.00'})
              </span>
              <span>
                Waiting: <strong>{summary?.p2pPendingCount ?? 0}</strong> ({summary?.p2pPendingTotalFormatted ?? '₹0.00'})
              </span>
              <span>
                Not approved: <strong>{summary?.p2pRejectedCount ?? 0}</strong> ({summary?.p2pRejectedTotalFormatted ?? '₹0.00'})
              </span>
            </div>
          </div>
        </section>

        {showPayments ? (
        <section className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Waiting Payment Checks
              </h2>
              <p className="text-xs text-hills-secondary">
                {pendingQueue.length > 0
                  ? 'Click any item to inspect receipt photo'
                  : 'No payment screenshots waiting right now'}
              </p>
            </div>
            <Link
              href="/payments"
              className="text-xs font-semibold text-hills-green hover:underline"
            >
              All checks →
            </Link>
          </div>

          <div className="mt-4 space-y-2.5">
            {pendingQueue.length === 0 ? (
              <div className="rounded-xl border border-dashed border-hills-border bg-hills-canvas/60 px-4 py-8 text-center text-xs text-hills-secondary">
                All uploaded payment receipts have been reviewed.
              </div>
            ) : (
              pendingQueue.map((p) => (
                <Link
                  key={p.id}
                  href={`/payments?review=${p.id}`}
                  className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 transition hover:bg-amber-50"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-hills-text">
                      {p.customer.fullName}
                    </p>
                    <p className="truncate text-xs text-hills-secondary tabular-nums">
                      {p.amountFormatted} {p.referenceNote ? `· ${p.referenceNote}` : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-hills-green">
                    Review →
                  </span>
                </Link>
              ))
            )}
          </div>
        </section>
        ) : null}
      </div>

      {/* Compact Recent Ledger Feed */}
      {showLedger ? (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-hills-text">
            Recent Ledger Entries
          </h2>
          <Link
            href="/ledger"
            className="text-xs font-semibold text-hills-green hover:underline"
          >
            View All →
          </Link>
        </div>

        {loading && recentLedger.length === 0 ? (
          <TableSkeleton rows={4} cols={4} />
        ) : recentLedger.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hills-border bg-hills-surface px-4 py-8 text-center text-sm text-hills-secondary">
            No ledger transactions recorded yet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-hills-border bg-hills-surface shadow-sm">
            <div className="divide-y divide-hills-border">
              {recentLedger.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-col justify-between gap-2 px-4 py-3 sm:flex-row sm:items-center"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <StatusBadge
                      label={LEDGER_TYPE_LABELS[row.entryType] ?? row.entryTypeLabel}
                      tone={row.direction === 'CREDIT' ? 'green' : 'brown'}
                    />
                    <div className="min-w-0">
                      <Link
                        href={`/accounts/${row.customerId}`}
                        className="truncate text-sm font-medium text-hills-text hover:text-hills-green hover:underline"
                      >
                        {row.customerName}
                      </Link>
                      <p className="truncate text-xs text-hills-secondary">
                        {row.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 whitespace-nowrap">
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        row.direction === 'CREDIT'
                          ? 'text-hills-green'
                          : 'text-hills-text'
                      }`}
                    >
                      {row.direction === 'CREDIT' ? '+' : '-'}
                      {row.amountFormatted}
                    </span>
                    <span className="text-xs text-hills-muted">
                      {formatIstDateTime(row.createdAt)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
      ) : null}
    </div>
  );
}
