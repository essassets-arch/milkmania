'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, usePathname, useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Calendar } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import {
  APPROVAL_STATUS_LABELS,
  LEDGER_TYPE_LABELS,
  P2P_STATUS_LABELS,
} from '@/lib/copy';
import { customersApi, financeApi, p2pApi } from '@/lib/finance-api';
import {
  formatBalanceLabel,
  formatInrFromMinor,
  formatIstDateTime,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
} from '@/lib/format';
import type {
  CustomerCalendarMonthDto,
  CustomerDto,
  FinanceBillingRowDto,
  LedgerEntryDto,
  P2pPaymentDto,
} from '@/lib/types';
import { PaymentReviewDrawer } from '@/components/finance/PaymentReviewDrawer';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge, approvalTone, p2pTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type DetailTab = 'ledger' | 'payments' | 'billing' | 'calendar';

function CustomerDetailInner() {
  const params = useParams<{ customerId: string }>();
  const customerId = params.customerId;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const tab = (searchParams.get('tab') ?? 'ledger') as DetailTab;
  const setTab = (next: DetailTab) => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set('tab', next);
    router.replace(`${pathname}?${sp.toString()}`);
  };

  const todayParts = useMemo(() => {
    const [y, m] = getTodayIst().split('-');
    return { year: Number(y), month: Number(m) };
  }, []);
  const monthBounds = useMemo(
    () => getIstMonthBounds(todayParts.year, todayParts.month),
    [todayParts],
  );

  const [calYear, setCalYear] = useState(todayParts.year);
  const [calMonth, setCalMonth] = useState(todayParts.month);
  const [customer, setCustomer] = useState<CustomerDto | null>(null);
  const [ledger, setLedger] = useState<LedgerEntryDto[]>([]);
  const [payments, setPayments] = useState<P2pPaymentDto[]>([]);
  const [billingRow, setBillingRow] = useState<FinanceBillingRowDto | null>(null);
  const [calendar, setCalendar] = useState<CustomerCalendarMonthDto | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<P2pPaymentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [custRes, ledRes, payRes, billRes, calRes] = await Promise.all([
          customersApi.getById(customerId, signal),
          financeApi.getLedger({ customerId, limit: 50 }, signal),
          p2pApi.list({ customerId, limit: 50 }, signal),
          financeApi.getBilling(
            {
              customerId,
              fromDate: monthBounds.startDate,
              toDate: monthBounds.endDate,
            },
            signal,
          ),
          customersApi.getCalendar(customerId, calYear, calMonth, signal),
        ]);
        setCustomer(custRes);
        setLedger(ledRes.items);
        setPayments(payRes.items);
        setBillingRow(billRes.items[0] ?? null);
        setCalendar(calRes);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load customer financial details.',
        );
      } finally {
        setLoading(false);
      }
    },
    [customerId, monthBounds, calYear, calMonth],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadAll(c.signal);
    return () => c.abort();
  }, [loadAll]);

  const bal = customer ? formatBalanceLabel(customer.balanceMinor) : null;

  const ledgerCols: TableColumn<LedgerEntryDto>[] = [
    {
      key: 'date',
      header: 'Date',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Entry',
      render: (r) => (
        <StatusBadge
          label={LEDGER_TYPE_LABELS[r.entryType] ?? r.entryTypeLabel}
          tone={r.direction === 'CREDIT' ? 'green' : 'brown'}
        />
      ),
    },
    {
      key: 'desc',
      header: 'Details',
      render: (r) => <span className="text-sm text-hills-text">{r.description}</span>,
    },
    {
      key: 'amt',
      header: 'Amount',
      align: 'right',
      render: (r) => (
        <span
          className={`font-semibold ${
            r.direction === 'CREDIT' ? 'text-hills-green' : 'text-hills-text'
          }`}
        >
          {r.direction === 'CREDIT' ? '+' : '-'}
          {r.amountFormatted}
        </span>
      ),
    },
    {
      key: 'after',
      header: 'Balance After',
      align: 'right',
      render: (r) => (
        <span className="text-xs text-hills-secondary">
          {r.balanceAfterFormatted}
        </span>
      ),
    },
  ];

  const paymentCols: TableColumn<P2pPaymentDto>[] = [
    {
      key: 'date',
      header: 'Submitted',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'amt',
      header: 'Amount',
      align: 'right',
      render: (r) => <span className="font-semibold">{r.amountFormatted}</span>,
    },
    {
      key: 'note',
      header: 'Reference',
      render: (r) => <span>{r.referenceNote || '—'}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          <StatusBadge label={P2P_STATUS_LABELS[r.status]} tone={p2pTone(r.status)} />
          {r.isOverridden ? <StatusBadge label="Admin updated" tone="brown" /> : null}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-hills-green hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Customer Accounts
          </Link>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-hills-text">
            {customer?.fullName ?? 'Customer Account'}
          </h1>
          {customer ? (
            <p className="mt-0.5 text-sm text-hills-secondary">
              {customer.phone} · {customer.addressLine}
            </p>
          ) : null}
        </div>

        {customer && bal ? (
          <div className="flex items-center gap-3 rounded-2xl border border-hills-border bg-hills-surface px-4 py-3 shadow-sm">
            <StatusBadge
              label={APPROVAL_STATUS_LABELS[customer.approvalStatus]}
              tone={approvalTone(customer.approvalStatus)}
            />
            <span
              className={`text-base font-bold tabular-nums ${
                bal.tone === 'due'
                  ? 'text-hills-danger'
                  : bal.tone === 'credit'
                    ? 'text-hills-green'
                    : 'text-hills-text'
              }`}
            >
              {bal.label}
            </span>
          </div>
        ) : null}
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} />
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'ledger', label: `Ledger (${ledger.length})` },
            { id: 'payments', label: `Payments (${payments.length})` },
            { id: 'billing', label: 'This Month Billing' },
            { id: 'calendar', label: 'Milk Calendar' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
              tab === t.id
                ? 'border-hills-green bg-hills-green text-white'
                : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {loading && !customer ? (
        <TableSkeleton rows={5} cols={4} />
      ) : tab === 'ledger' ? (
        ledger.length === 0 ? (
          <EmptyState
            title="No ledger entries yet"
            description="Milk charges, extra product orders, and approved payments for this customer will appear here."
          />
        ) : (
          <DataTable columns={ledgerCols} rows={ledger} rowKey={(r) => r.id} />
        )
      ) : tab === 'payments' ? (
        payments.length === 0 ? (
          <EmptyState
            title="No payment screenshots uploaded yet"
            description="Peer-to-peer payment receipts submitted by this customer will show up here."
          />
        ) : (
          <DataTable
            columns={paymentCols}
            rows={payments}
            rowKey={(r) => r.id}
            onRowClick={setSelectedPayment}
          />
        )
      ) : tab === 'billing' ? (
        billingRow ? (
          <div className="grid grid-cols-1 gap-4 rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm sm:grid-cols-4">
            <div>
              <p className="text-xs text-hills-muted">Delivery / Leave Days</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-hills-text">
                {billingRow.activeDeliveryDays} active · {billingRow.leaveDaysExcluded} away
              </p>
            </div>
            <div>
              <p className="text-xs text-hills-muted">Milk Billing</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-hills-text">
                {billingRow.milkAmountFormatted}
              </p>
              <p className="text-xs text-hills-secondary">
                {formatLitresFromMl(billingRow.totalMilkLitresMl)}
              </p>
            </div>
            <div>
              <p className="text-xs text-hills-muted">Extra Orders</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-hills-text">
                {billingRow.addonAmountFormatted}
              </p>
              <p className="text-xs text-hills-secondary">
                {billingRow.addonOrdersCount} orders
              </p>
            </div>
            <div>
              <p className="text-xs text-hills-muted">Total Billed</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-hills-green">
                {billingRow.totalBilledFormatted}
              </p>
            </div>
          </div>
        ) : (
          <EmptyState
            title="No billing calculated for this month"
            description="Customer billing appears once their account is active."
          />
        )
      ) : calendar ? (
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-hills-green" />
              <h2 className="text-base font-semibold text-hills-text">
                {calYear}-{String(calMonth).padStart(2, '0')} Milk Schedule
              </h2>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setCalMonth((m) => (m === 1 ? 12 : m - 1));
                  if (calMonth === 1) setCalYear((y) => y - 1);
                }}
                className="rounded-lg border border-hills-border px-2.5 py-1 text-xs hover:bg-hills-subtle"
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() => {
                  setCalMonth((m) => (m === 12 ? 1 : m + 1));
                  if (calMonth === 12) setCalYear((y) => y + 1);
                }}
                className="rounded-lg border border-hills-border px-2.5 py-1 text-xs hover:bg-hills-subtle"
              >
                Next
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div className="rounded-xl bg-hills-canvas p-3">
              <span className="text-hills-muted">Active Delivery Days</span>
              <p className="mt-0.5 text-base font-bold tabular-nums">
                {calendar.summary.activeDeliveryDays} days
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-3">
              <span className="text-amber-800">Leave Days Excluded</span>
              <p className="mt-0.5 text-base font-bold tabular-nums text-amber-950">
                {calendar.summary.leaveDaysCount} days
              </p>
            </div>
            <div className="rounded-xl bg-hills-green-soft p-3">
              <span className="text-hills-green">Estimated Milk Total</span>
              <p className="mt-0.5 text-base font-bold tabular-nums">
                {formatLitresFromMl(calendar.summary.totalLitresMl)} ·{' '}
                {formatInrFromMinor(calendar.summary.totalEstimatedAmountMinor)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-xs">
            {calendar.days.map((day) => {
              const cls = day.onLeave
                ? 'border-amber-300 bg-amber-50 text-amber-950'
                : day.source === 'OVERRIDE'
                  ? 'border-blue-300 bg-blue-50 text-blue-950'
                  : day.isDeliverable
                    ? 'border-emerald-200 bg-hills-green-soft/60 text-hills-text'
                    : 'border-hills-border bg-hills-subtle/50 text-hills-muted';
              return (
                <div key={day.date} className={`rounded-xl border p-2 ${cls}`}>
                  <div className="font-semibold">{day.date.slice(8, 10)}</div>
                  <div className="mt-0.5 truncate text-[11px]">
                    {day.onLeave ? 'On leave' : formatLitresFromMl(day.totalLitresMl)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <PaymentReviewDrawer
        payment={selectedPayment}
        onClose={() => setSelectedPayment(null)}
        onUpdated={(updated) => {
          setSelectedPayment(updated);
          void loadAll();
        }}
      />
    </div>
  );
}

export default function CustomerDetailPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={4} />}>
      <CustomerDetailInner />
    </Suspense>
  );
}
