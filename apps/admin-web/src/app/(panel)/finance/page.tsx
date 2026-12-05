'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pencil } from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { financeApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { LEDGER_DIRECTION_LABELS, LEDGER_TYPE_LABELS } from '@/lib/copy';
import {
  formatBalanceLabel,
  formatIstDateTime,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
  rupeesToPaise,
} from '@/lib/format';
import type {
  FinanceAccountDto,
  FinanceBillingResponseDto,
  FinanceSummaryDto,
  LedgerEntryDto,
} from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { CardGridSkeleton, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type SubTab = 'billing' | 'accounts' | 'ledger';
type AdjustMode = 'CREDIT' | 'DEBIT' | 'SET_EXACT_BALANCE';

interface AdjustTarget {
  customerId: string;
  fullName: string;
  phone: string;
  currentBalanceMinor: number;
}

export default function AdminFinancePage() {
  const { showToast } = useToast();
  const todayParts = useMemo(() => {
    const [y, m] = getTodayIst().split('-');
    return { year: Number(y), month: Number(m) };
  }, []);

  const defaultBounds = useMemo(
    () => getIstMonthBounds(todayParts.year, todayParts.month),
    [todayParts],
  );

  const [fromDate, setFromDate] = useState(defaultBounds.startDate);
  const [toDate, setToDate] = useState(defaultBounds.endDate);
  const [tab, setTab] = useState<SubTab>('billing');

  const [billingPage, setBillingPage] = useState(1);
  const [billingLimit, setBillingLimit] = useState(25);
  const [accountsPage, setAccountsPage] = useState(1);
  const [accountsLimit, setAccountsLimit] = useState(25);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerLimit, setLedgerLimit] = useState(25);

  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [billing, setBilling] = useState<FinanceBillingResponseDto | null>(null);
  const [accounts, setAccounts] = useState<FinanceAccountDto[]>([]);
  const [accountsMeta, setAccountsMeta] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
  });
  const [ledger, setLedger] = useState<LedgerEntryDto[]>([]);
  const [ledgerMeta, setLedgerMeta] = useState({
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 0,
  });

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingBilling, setLoadingBilling] = useState(true);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Billing Adjustment Drawer state
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustMode, setAdjustMode] = useState<AdjustMode>('CREDIT');
  const [exactDirection, setExactDirection] = useState<'DUE' | 'CREDIT'>('DUE');
  const [amountRupees, setAmountRupees] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustDate, setAdjustDate] = useState(() => getTodayIst());
  const [submittingAdjust, setSubmittingAdjust] = useState(false);

  const loadSummary = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingSummary(true);
      try {
        const sumRes = await financeApi.getSummary({ fromDate, toDate }, signal);
        setSummary(sumRes);
        setErrorMsg(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load finance summary right now.',
        );
      } finally {
        setLoadingSummary(false);
      }
    },
    [fromDate, toDate],
  );

  const loadBilling = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingBilling(true);
      try {
        const billRes = await financeApi.getBilling(
          { fromDate, toDate, page: billingPage, limit: billingLimit },
          signal,
        );
        setBilling(billRes);
        setErrorMsg(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load billing breakdown right now.',
        );
      } finally {
        setLoadingBilling(false);
      }
    },
    [fromDate, toDate, billingPage, billingLimit],
  );

  const loadAccounts = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingAccounts(true);
      try {
        const accRes = await financeApi.getAccounts(
          { page: accountsPage, limit: accountsLimit },
          signal,
        );
        setAccounts(accRes.items);
        setAccountsMeta(accRes.meta);
        setErrorMsg(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load customer accounts right now.',
        );
      } finally {
        setLoadingAccounts(false);
      }
    },
    [accountsPage, accountsLimit],
  );

  const loadLedger = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingLedger(true);
      try {
        const ledRes = await financeApi.getLedger(
          { fromDate, toDate, page: ledgerPage, limit: ledgerLimit },
          signal,
        );
        setLedger(ledRes.items);
        setLedgerMeta(ledRes.meta);
        setErrorMsg(null);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load ledger entries right now.',
        );
      } finally {
        setLoadingLedger(false);
      }
    },
    [fromDate, toDate, ledgerPage, ledgerLimit],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadSummary(c.signal);
    return () => c.abort();
  }, [loadSummary]);

  useEffect(() => {
    const c = new AbortController();
    void loadBilling(c.signal);
    return () => c.abort();
  }, [loadBilling]);

  useEffect(() => {
    const c = new AbortController();
    void loadAccounts(c.signal);
    return () => c.abort();
  }, [loadAccounts]);

  useEffect(() => {
    const c = new AbortController();
    void loadLedger(c.signal);
    return () => c.abort();
  }, [loadLedger]);

  const retryAll = useCallback(() => {
    setErrorMsg(null);
    void Promise.all([
      loadSummary(),
      loadBilling(),
      loadAccounts(),
      loadLedger(),
    ]);
  }, [loadSummary, loadBilling, loadAccounts, loadLedger]);

  const openAdjustDrawer = (target: AdjustTarget) => {
    setAdjustTarget(target);
    setAdjustMode('CREDIT');
    setExactDirection(target.currentBalanceMinor < 0 ? 'DUE' : 'CREDIT');
    setAmountRupees('');
    setAdjustReason('');
    setAdjustDate(getTodayIst());
  };

  const previewNewBalanceMinor = useMemo(() => {
    if (!adjustTarget) return null;
    const raw = amountRupees.trim();
    if (!raw) return adjustTarget.currentBalanceMinor;
    let paise: number;
    try {
      paise = rupeesToPaise(raw);
    } catch {
      return null;
    }
    if (paise < 0) return null;
    if (adjustMode === 'CREDIT') {
      return adjustTarget.currentBalanceMinor + paise;
    }
    if (adjustMode === 'DEBIT') {
      return adjustTarget.currentBalanceMinor - paise;
    }
    return exactDirection === 'DUE' ? -paise : paise;
  }, [adjustTarget, adjustMode, exactDirection, amountRupees]);

  const handleSaveAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustTarget || submittingAdjust) return;

    let paise: number;
    try {
      paise = rupeesToPaise(amountRupees);
    } catch {
      showToast('Please enter a valid rupee amount (up to 2 decimal places).', 'error');
      return;
    }

    if ((adjustMode === 'CREDIT' || adjustMode === 'DEBIT') && paise < 1) {
      showToast('Please enter an amount greater than ₹0.', 'error');
      return;
    }
    if (adjustReason.trim().length < 3) {
      showToast('Please enter a short reason (at least 3 characters) for the customer statement.', 'error');
      return;
    }

    const signedAmountMinor =
      adjustMode === 'SET_EXACT_BALANCE'
        ? exactDirection === 'DUE'
          ? -paise
          : paise
        : paise;

    setSubmittingAdjust(true);
    try {
      const res = await financeApi.createAdjustment({
        customerId: adjustTarget.customerId,
        mode: adjustMode,
        amountMinor: signedAmountMinor,
        reason: adjustReason.trim(),
        referenceDate: adjustDate || undefined,
      });
      showToast(`${adjustTarget.fullName}: ${res.message}`);
      setAdjustTarget(null);
      retryAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save billing adjustment right now.',
        'error',
      );
    } finally {
      setSubmittingAdjust(false);
    }
  };

  const billingCols: TableColumn<FinanceBillingResponseDto['items'][number]>[] = [
    {
      key: 'cust',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'days',
      header: 'Delivery / Leave',
      render: (r) => (
        <span className="text-xs text-hills-secondary">
          {r.activeDeliveryDays} active · {r.leaveDaysExcluded} away
        </span>
      ),
    },
    {
      key: 'milk',
      header: 'Milk Total',
      align: 'right',
      render: (r) => (
        <div>
          <p className="font-medium">{r.milkAmountFormatted}</p>
          <p className="text-xs text-hills-muted">
            {formatLitresFromMl(r.totalMilkLitresMl)}
          </p>
        </div>
      ),
    },
    {
      key: 'addon',
      header: 'Extra Orders',
      align: 'right',
      render: (r) => <span>{r.addonAmountFormatted}</span>,
    },
    {
      key: 'adjustments',
      header: 'Adjustments',
      align: 'right',
      render: (r) => {
        const net = r.adjustmentsNetMinor ?? 0;
        if (net === 0) return <span className="text-xs text-hills-muted">—</span>;
        return (
          <span
            className={`text-xs font-semibold ${
              net < 0 ? 'text-hills-green' : 'text-hills-danger'
            }`}
          >
            {net > 0 ? `+${formatInrFromMinor(net)}` : `-${formatInrFromMinor(Math.abs(net))}`}
          </span>
        );
      },
    },
    {
      key: 'total',
      header: 'Total Billed',
      align: 'right',
      render: (r) => (
        <span className="font-semibold text-hills-text">
          {r.netBilledFormatted ?? r.totalBilledFormatted}
        </span>
      ),
    },
    {
      key: 'balance',
      header: 'Current Balance',
      align: 'right',
      render: (r) => {
        const b = formatBalanceLabel(r.currentBalanceMinor);
        return (
          <span
            className={`font-semibold ${
              b.tone === 'due'
                ? 'text-hills-danger'
                : b.tone === 'credit'
                  ? 'text-hills-green'
                  : 'text-hills-secondary'
            }`}
          >
            {b.label}
          </span>
        );
      },
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openAdjustDrawer({
              customerId: r.customerId,
              fullName: r.fullName,
              phone: r.phone,
              currentBalanceMinor: r.currentBalanceMinor,
            });
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
        >
          <Pencil className="h-3.5 w-3.5 text-hills-green" />
          Adjust Bill
        </button>
      ),
    },
  ];

  const accountCols: TableColumn<FinanceAccountDto>[] = [
    {
      key: 'cust',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.phone}</p>
        </div>
      ),
    },
    {
      key: 'credits',
      header: 'Total Paid',
      align: 'right',
      render: (r) => <span className="text-hills-green">{r.totalCreditsFormatted}</span>,
    },
    {
      key: 'debits',
      header: 'Total Billed',
      align: 'right',
      render: (r) => <span>{r.totalDebitsFormatted}</span>,
    },
    {
      key: 'balance',
      header: 'Current Balance',
      align: 'right',
      render: (r) => {
        const b = formatBalanceLabel(r.balanceMinor);
        return (
          <span
            className={`font-semibold ${
              b.tone === 'due'
                ? 'text-hills-danger'
                : b.tone === 'credit'
                  ? 'text-hills-green'
                  : 'text-hills-secondary'
            }`}
          >
            {b.label}
          </span>
        );
      },
    },
    {
      key: 'action',
      header: 'Action',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openAdjustDrawer({
              customerId: r.customerId,
              fullName: r.fullName,
              phone: r.phone,
              currentBalanceMinor: r.balanceMinor,
            });
          }}
          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
        >
          <Pencil className="h-3.5 w-3.5 text-hills-green" />
          Adjust Bill
        </button>
      ),
    },
  ];

  const ledgerCols: TableColumn<LedgerEntryDto>[] = [
    {
      key: 'time',
      header: 'Date',
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'cust',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-hills-text">{r.customerName}</p>
          <p className="text-xs text-hills-secondary">{r.description}</p>
        </div>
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
      key: 'amount',
      header: 'Amount',
      align: 'right',
      render: (r) => (
        <div>
          <p
            className={`font-semibold ${
              r.direction === 'CREDIT' ? 'text-hills-green' : 'text-hills-text'
            }`}
          >
            {r.direction === 'CREDIT' ? '+' : '-'}
            {r.amountFormatted}
          </p>
          <p className="text-[11px] text-hills-muted">
            {LEDGER_DIRECTION_LABELS[r.direction]}
          </p>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Billing & Finance Summary
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Milk & extra product totals, leave-day exclusions, customer balances, and ledger entries
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs">
            <span className="text-hills-muted">From</span>
            <input
              aria-label="From date"
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setBillingPage(1);
                setLedgerPage(1);
              }}
              className="font-medium text-hills-text focus:outline-none"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs">
            <span className="text-hills-muted">To</span>
            <input
              aria-label="To date"
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setBillingPage(1);
                setLedgerPage(1);
              }}
              className="font-medium text-hills-text focus:outline-none"
            />
          </label>
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={retryAll} />
      ) : null}

      {loadingSummary && !summary ? (
        <CardGridSkeleton count={4} />
      ) : summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Milk Billing</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary.milkBillingFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {formatLitresFromMl(summary.milkDeliverableLitresMl)} ·{' '}
              {summary.leaveDaysSkippedCount} leave days excluded
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Extra Orders</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary.addonOrdersRevenueFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {summary.addonOrdersCount} orders in period
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Approved Online Payments</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-green">
              {summary.p2pApprovedTotalFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              {summary.p2pPendingCount} waiting for check
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <p className="text-xs text-hills-muted">Net Margin</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary.netMarginFormatted}
            </p>
            <p className="mt-1 text-xs text-hills-secondary">
              Supply cost: {summary.supplyCostFormatted}
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'billing', label: 'Billing Breakdown' },
            { id: 'accounts', label: 'Customer Accounts' },
            { id: 'ledger', label: 'Ledger Entries' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              if (t.id === 'billing') setBillingPage(1);
              else if (t.id === 'accounts') setAccountsPage(1);
              else setLedgerPage(1);
            }}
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

      {tab === 'billing' ? (
        loadingBilling && !billing ? (
          <TableSkeleton rows={5} cols={5} />
        ) : billing ? (
          <DataTable
            columns={billingCols}
            rows={billing.items}
            rowKey={(r) => r.customerId}
            meta={billing.meta}
            onPageChange={setBillingPage}
            onLimitChange={(nextLimit) => {
              setBillingLimit(nextLimit);
              setBillingPage(1);
            }}
          />
        ) : null
      ) : tab === 'accounts' ? (
        loadingAccounts && accounts.length === 0 ? (
          <TableSkeleton rows={5} cols={4} />
        ) : (
          <DataTable
            columns={accountCols}
            rows={accounts}
            rowKey={(r) => r.customerId}
            meta={accountsMeta}
            onPageChange={setAccountsPage}
            onLimitChange={(nextLimit) => {
              setAccountsLimit(nextLimit);
              setAccountsPage(1);
            }}
          />
        )
      ) : loadingLedger && ledger.length === 0 ? (
        <TableSkeleton rows={5} cols={4} />
      ) : (
        <DataTable
          columns={ledgerCols}
          rows={ledger}
          rowKey={(r) => r.id}
          meta={ledgerMeta}
          onPageChange={setLedgerPage}
          onLimitChange={(nextLimit) => {
            setLedgerLimit(nextLimit);
            setLedgerPage(1);
          }}
        />
      )}

      {/* Correct / Adjust Customer Bill Drawer */}
      <SlideOverDrawer
        open={Boolean(adjustTarget)}
        onClose={() => setAdjustTarget(null)}
        title={adjustTarget ? `Adjust Bill — ${adjustTarget.fullName}` : 'Adjust Bill'}
        subtitle="Changes automatically update the customer's account balance and wallet statement"
      >
        {adjustTarget ? (
          <form onSubmit={handleSaveAdjustment} className="space-y-4">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
              <p className="text-xs font-medium text-hills-muted">Customer</p>
              <p className="text-sm font-bold text-hills-text">
                {adjustTarget.fullName} · {adjustTarget.phone}
              </p>
              <div className="mt-2 flex items-center justify-between border-t border-hills-border pt-2 text-xs">
                <span className="text-hills-secondary">Current Balance:</span>
                <span className="font-bold text-hills-text">
                  {formatBalanceLabel(adjustTarget.currentBalanceMinor).label}
                </span>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
                Correction Type
              </p>
              <div className="grid grid-cols-1 gap-2">
                {(
                  [
                    {
                      id: 'CREDIT',
                      title: 'Reduce Bill / Add Credit (₹)',
                      desc: 'Lowers amount due or adds advance credit (e.g. waiver, rate discount)',
                    },
                    {
                      id: 'DEBIT',
                      title: 'Add Charge / Increase Bill (₹)',
                      desc: 'Adds a billing charge to the customer account',
                    },
                    {
                      id: 'SET_EXACT_BALANCE',
                      title: 'Set Exact Corrected Balance (₹)',
                      desc: 'Directly set the exact Amount Due, Advance Credit, or ₹0 Settled',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setAdjustMode(opt.id)}
                    className={`rounded-xl border p-3 text-left transition ${
                      adjustMode === opt.id
                        ? 'border-hills-green bg-hills-green-soft/60'
                        : 'border-hills-border bg-white hover:bg-hills-subtle'
                    }`}
                  >
                    <p className="text-xs font-bold text-hills-text">{opt.title}</p>
                    <p className="mt-0.5 text-[11px] text-hills-secondary">{opt.desc}</p>
                  </button>
                ))}
              </div>
            </div>

            {adjustMode === 'SET_EXACT_BALANCE' ? (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setExactDirection('DUE')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    exactDirection === 'DUE'
                      ? 'border-red-300 bg-red-50 text-hills-danger'
                      : 'border-hills-border bg-white text-hills-secondary'
                  }`}
                >
                  Amount Due (Owed)
                </button>
                <button
                  type="button"
                  onClick={() => setExactDirection('CREDIT')}
                  className={`rounded-xl border py-2 text-xs font-semibold ${
                    exactDirection === 'CREDIT'
                      ? 'border-emerald-300 bg-emerald-50 text-hills-green'
                      : 'border-hills-border bg-white text-hills-secondary'
                  }`}
                >
                  Advance Credit
                </button>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-amount" className="block text-sm font-medium">
                  {adjustMode === 'SET_EXACT_BALANCE' ? 'Target Amount (₹) *' : 'Amount (₹) *'}
                </label>
                <input
                  id="adj-amount"
                  type="text"
                  inputMode="decimal"
                  required
                  value={amountRupees}
                  onChange={(e) => setAmountRupees(e.target.value)}
                  placeholder="e.g. 150 or 0"
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="adj-date" className="block text-sm font-medium">
                  Effective Date
                </label>
                <input
                  id="adj-date"
                  type="date"
                  value={adjustDate}
                  onChange={(e) => setAdjustDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>

            {previewNewBalanceMinor !== null ? (
              <div className="rounded-xl border border-emerald-200 bg-hills-green-soft/50 px-3.5 py-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-hills-secondary">Updated Customer Balance:</span>
                  <span className="font-bold text-hills-green">
                    {formatBalanceLabel(previewNewBalanceMinor).label}
                  </span>
                </div>
              </div>
            ) : null}

            <div>
              <label htmlFor="adj-reason" className="block text-sm font-medium">
                Reason / Note for Customer Statement *
              </label>
              <textarea
                id="adj-reason"
                rows={3}
                required
                minLength={3}
                maxLength={300}
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder="e.g. Corrected December milk bill price for 2 missed morning deliveries"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={submittingAdjust}
              className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              {submittingAdjust ? 'Saving Correction...' : 'Save Bill Correction'}
            </button>
          </form>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
