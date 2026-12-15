'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Pencil, Plus, RotateCcw } from 'lucide-react';
import {
  formatInrFromMinor,
  type LedgerDirection,
  type LedgerEntryType,
} from '@milkmania/shared';
import { customersApi, financeApi, invoicesApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { LEDGER_DIRECTION_LABELS, LEDGER_TYPE_LABELS } from '@/lib/copy';
import { downloadCsv } from '@/lib/csv';
import {
  formatBalanceLabel,
  formatIstDateTime,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
  rupeesToPaise,
} from '@/lib/format';
import type {
  CustomerDto,
  FinanceAccountDto,
  FinanceBillingResponseDto,
  FinanceSummaryDto,
  LedgerEntryDto,
  RefundRecordDto,
} from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import {
  CardGridSkeleton,
  EmptyState,
  ErrorBanner,
  TableSkeleton,
} from '@/components/ui/UiStates';

type SubTab = 'billing' | 'accounts' | 'ledger' | 'refunds';
type AdjustMode = 'CREDIT' | 'DEBIT' | 'SET_EXACT_BALANCE';

interface AdjustTarget {
  customerId: string;
  fullName: string;
  phone: string;
  currentBalanceMinor: number;
}

export default function AdminFinancePage() {
  const { showToast } = useToast();
  const { canWrite } = useAuthority();
  const canIssueFinanceWrite = canWrite('admin_finance');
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

  // Filters
  const [search, setSearch] = useState('');
  const [balanceFilter, setBalanceFilter] = useState<'ALL' | 'DUE' | 'CREDIT' | 'SETTLED'>('ALL');
  const [entryType, setEntryType] = useState<LedgerEntryType | ''>('');
  const [direction, setDirection] = useState<LedgerDirection | ''>('');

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
  const [refunds, setRefunds] = useState<RefundRecordDto[]>([]);

  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingBilling, setLoadingBilling] = useState(true);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [loadingLedger, setLoadingLedger] = useState(true);
  const [loadingRefunds, setLoadingRefunds] = useState(false);
  const [downloadingPdfFor, setDownloadingPdfFor] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Billing Adjustment Drawer state
  const [adjustTarget, setAdjustTarget] = useState<AdjustTarget | null>(null);
  const [adjustMode, setAdjustMode] = useState<AdjustMode>('CREDIT');
  const [exactDirection, setExactDirection] = useState<'DUE' | 'CREDIT'>('DUE');
  const [amountRupees, setAmountRupees] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustDate, setAdjustDate] = useState(() => getTodayIst());
  const [submittingAdjust, setSubmittingAdjust] = useState(false);

  // Issue Refund Drawer state
  const [refundDrawerOpen, setRefundDrawerOpen] = useState(false);
  const [refundCustomers, setRefundCustomers] = useState<CustomerDto[]>([]);
  const [refundCustomerId, setRefundCustomerId] = useState('');
  const [refundAmountRs, setRefundAmountRs] = useState('');
  const [refundDestination, setRefundDestination] = useState<'WALLET' | 'ORIGINAL_SOURCE'>('WALLET');
  const [refundReason, setRefundReason] = useState('');
  const [submittingRefund, setSubmittingRefund] = useState(false);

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
          {
            fromDate,
            toDate,
            search: search.trim() || undefined,
            page: billingPage,
            limit: billingLimit,
          },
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
    [fromDate, toDate, search, billingPage, billingLimit],
  );

  const loadAccounts = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingAccounts(true);
      try {
        const accRes = await financeApi.getAccounts(
          {
            page: accountsPage,
            limit: accountsLimit,
            search: search.trim() || undefined,
            balanceFilter,
          },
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
    [accountsPage, accountsLimit, search, balanceFilter],
  );

  const loadLedger = useCallback(
    async (signal?: AbortSignal) => {
      setLoadingLedger(true);
      try {
        const ledRes = await financeApi.getLedger(
          {
            fromDate,
            toDate,
            search: search.trim() || undefined,
            entryType,
            direction,
            page: ledgerPage,
            limit: ledgerLimit,
          },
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
    [fromDate, toDate, search, entryType, direction, ledgerPage, ledgerLimit],
  );

  const loadRefunds = useCallback(async (signal?: AbortSignal) => {
    setLoadingRefunds(true);
    try {
      const res = await financeApi.listRefunds(signal);
      setRefunds(res.items);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load refunds right now.',
      );
    } finally {
      setLoadingRefunds(false);
    }
  }, []);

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

  useEffect(() => {
    if (tab !== 'refunds') return;
    const c = new AbortController();
    void loadRefunds(c.signal);
    return () => c.abort();
  }, [tab, loadRefunds]);

  const retryAll = useCallback(() => {
    setErrorMsg(null);
    void Promise.all([
      loadSummary(),
      loadBilling(),
      loadAccounts(),
      loadLedger(),
      tab === 'refunds' ? loadRefunds() : Promise.resolve(),
    ]);
  }, [loadSummary, loadBilling, loadAccounts, loadLedger, loadRefunds, tab]);

  const filteredRefunds = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return refunds;
    return refunds.filter(
      (r) =>
        (r.customerName ?? '').toLowerCase().includes(q) ||
        (r.customerPhone ?? '').toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q),
    );
  }, [refunds, search]);

  const openAdjustDrawer = (target: AdjustTarget) => {
    setAdjustTarget(target);
    setAdjustMode('CREDIT');
    setExactDirection(target.currentBalanceMinor < 0 ? 'DUE' : 'CREDIT');
    setAmountRupees('');
    setAdjustReason('');
    setAdjustDate(getTodayIst());
  };

  const openRefundDrawer = async () => {
    setRefundDrawerOpen(true);
    setRefundAmountRs('');
    setRefundDestination('WALLET');
    setRefundReason('');
    if (refundCustomers.length === 0) {
      try {
        const res = await customersApi.list({ limit: 100, approvalStatus: 'APPROVED' });
        setRefundCustomers(res.items);
      } catch {
        showToast('Could not load customer list for refund.', 'error');
      }
    }
  };

  const handleDownloadMonthlyPdf = async (customerId: string, fullName: string) => {
    if (downloadingPdfFor) return;
    const monthStr = fromDate.slice(0, 7);
    setDownloadingPdfFor(customerId);
    try {
      const blob = await invoicesApi.downloadMonthlyStatementPdf(monthStr, customerId);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const safeName = fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      a.download = `statement-${safeName || 'customer'}-${monthStr}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      showToast(`Downloaded ${monthStr} statement for ${fullName}.`);
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not download monthly statement PDF.',
        'error',
      );
    } finally {
      setDownloadingPdfFor(null);
    }
  };

  const handleExportCsv = () => {
    if (tab === 'billing') {
      const rows = billing?.items ?? [];
      if (rows.length === 0) {
        showToast('No billing rows to export.', 'info');
        return;
      }
      downloadCsv(
        `billing-${fromDate}-to-${toDate}.csv`,
        [
          'Customer',
          'Phone',
          'Active Days',
          'Leave Days',
          'Milk (Litres)',
          'Milk Total (₹)',
          'Extra Orders (₹)',
          'Adjustments (₹)',
          'Net Billed (₹)',
          'Current Balance',
        ],
        rows.map((r) => [
          r.fullName,
          r.phone,
          r.activeDeliveryDays,
          r.leaveDaysExcluded,
          (r.totalMilkLitresMl / 1000).toFixed(2),
          (r.milkAmountMinor / 100).toFixed(2),
          (r.addonAmountMinor / 100).toFixed(2),
          ((r.adjustmentsNetMinor ?? 0) / 100).toFixed(2),
          ((r.netBilledMinor ?? r.totalBilledMinor) / 100).toFixed(2),
          formatBalanceLabel(r.currentBalanceMinor).label,
        ]),
      );
      showToast(`Exported ${rows.length} billing rows.`);
      return;
    }

    if (tab === 'accounts') {
      if (accounts.length === 0) {
        showToast('No customer accounts to export.', 'info');
        return;
      }
      downloadCsv(
        `customer-accounts-${getTodayIst()}.csv`,
        ['Customer', 'Phone', 'Total Paid (₹)', 'Total Billed (₹)', 'Current Balance'],
        accounts.map((r) => [
          r.fullName,
          r.phone,
          (r.totalCreditsMinor / 100).toFixed(2),
          (r.totalDebitsMinor / 100).toFixed(2),
          formatBalanceLabel(r.balanceMinor).label,
        ]),
      );
      showToast(`Exported ${accounts.length} customer accounts.`);
      return;
    }

    if (tab === 'ledger') {
      if (ledger.length === 0) {
        showToast('No ledger entries to export.', 'info');
        return;
      }
      downloadCsv(
        `ledger-${fromDate}-to-${toDate}.csv`,
        [
          'Date (IST)',
          'Customer',
          'Phone',
          'Type',
          'Direction',
          'Amount (₹)',
          'Balance After',
          'Description',
          'Done By',
        ],
        ledger.map((r) => [
          formatIstDateTime(r.createdAt),
          r.customerName,
          r.customerPhone,
          LEDGER_TYPE_LABELS[r.entryType] ?? r.entryTypeLabel,
          LEDGER_DIRECTION_LABELS[r.direction],
          (r.amountMinor / 100).toFixed(2),
          formatBalanceLabel(r.balanceAfterMinor).label,
          r.description,
          r.createdByUser?.fullName ?? 'System',
        ]),
      );
      showToast(`Exported ${ledger.length} ledger entries.`);
      return;
    }

    if (filteredRefunds.length === 0) {
      showToast('No refunds to export.', 'info');
      return;
    }
    downloadCsv(
      `refunds-${getTodayIst()}.csv`,
      ['Date (IST)', 'Customer', 'Phone', 'Destination', 'Amount (₹)', 'Reason', 'Issued By'],
      filteredRefunds.map((r) => [
        formatIstDateTime(r.createdAt),
        r.customerName ?? 'Customer',
        r.customerPhone ?? '',
        r.destination === 'WALLET' ? 'Wallet Credit' : 'Original Payment Method',
        (r.amountMinor / 100).toFixed(2),
        r.reason,
        r.approvedByName ?? 'Team',
      ]),
    );
    showToast(`Exported ${filteredRefunds.length} refunds.`);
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
      showToast(
        'Please enter a short reason (at least 3 characters) for the customer statement.',
        'error',
      );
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

  const handleIssueRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRefund) return;
    if (!refundCustomerId) {
      showToast('Please select a customer.', 'error');
      return;
    }
    let amountMinor: number;
    try {
      amountMinor = rupeesToPaise(refundAmountRs);
    } catch {
      showToast('Please enter a valid refund amount in rupees.', 'error');
      return;
    }
    if (amountMinor <= 0) {
      showToast('Refund amount must be greater than ₹0.', 'error');
      return;
    }
    if (refundReason.trim().length < 3) {
      showToast('Please enter a reason (at least 3 characters).', 'error');
      return;
    }

    setSubmittingRefund(true);
    try {
      await financeApi.createRefund({
        customerId: refundCustomerId,
        amountMinor,
        destination: refundDestination,
        reason: refundReason.trim(),
      });
      showToast(
        refundDestination === 'WALLET'
          ? `Refund of ${formatInrFromMinor(amountMinor)} credited to customer wallet.`
          : `Refund of ${formatInrFromMinor(amountMinor)} recorded for original payment source.`,
      );
      setRefundDrawerOpen(false);
      setRefundCustomerId('');
      setRefundAmountRs('');
      setRefundReason('');
      setTab('refunds');
      void Promise.all([loadRefunds(), loadAccounts(), loadLedger(), loadSummary()]);
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not process refund right now.',
        'error',
      );
    } finally {
      setSubmittingRefund(false);
    }
  };

  const billingCols: TableColumn<FinanceBillingResponseDto['items'][number]>[] = [
    {
      key: 'cust',
      header: 'Customer',
      sortValue: (r) => r.fullName,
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
      sortValue: (r) => r.activeDeliveryDays,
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
      sortValue: (r) => r.milkAmountMinor,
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
      sortValue: (r) => r.addonAmountMinor,
      render: (r) => <span>{r.addonAmountFormatted}</span>,
    },
    {
      key: 'adjustments',
      header: 'Adjustments',
      align: 'right',
      sortValue: (r) => r.adjustmentsNetMinor ?? 0,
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
      sortValue: (r) => r.netBilledMinor ?? r.totalBilledMinor,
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
      sortValue: (r) => r.currentBalanceMinor,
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
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            disabled={downloadingPdfFor === r.customerId}
            onClick={(e) => {
              e.stopPropagation();
              void handleDownloadMonthlyPdf(r.customerId, r.fullName);
            }}
            title={`Download ${fromDate.slice(0, 7)} Monthly Statement PDF`}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5 text-hills-brown" />
            PDF
          </button>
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
            Adjust
          </button>
        </div>
      ),
    },
  ];

  const accountCols: TableColumn<FinanceAccountDto>[] = [
    {
      key: 'cust',
      header: 'Customer',
      sortValue: (r) => r.fullName,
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
      sortValue: (r) => r.totalCreditsMinor,
      render: (r) => <span className="text-hills-green">{r.totalCreditsFormatted}</span>,
    },
    {
      key: 'debits',
      header: 'Total Billed',
      align: 'right',
      sortValue: (r) => r.totalDebitsMinor,
      render: (r) => <span>{r.totalDebitsFormatted}</span>,
    },
    {
      key: 'balance',
      header: 'Current Balance',
      align: 'right',
      sortValue: (r) => r.balanceMinor,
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
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            disabled={downloadingPdfFor === r.customerId}
            onClick={(e) => {
              e.stopPropagation();
              void handleDownloadMonthlyPdf(r.customerId, r.fullName);
            }}
            title={`Download ${fromDate.slice(0, 7)} Monthly Statement PDF`}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <FileText className="h-3.5 w-3.5 text-hills-brown" />
            PDF
          </button>
          {canIssueFinanceWrite ? (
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
              Adjust
            </button>
          ) : null}
        </div>
      ),
    },
  ];

  const ledgerCols: TableColumn<LedgerEntryDto>[] = [
    {
      key: 'time',
      header: 'Date',
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'cust',
      header: 'Customer',
      sortValue: (r) => r.customerName,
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
      sortValue: (r) => LEDGER_TYPE_LABELS[r.entryType] ?? r.entryTypeLabel,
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
      sortValue: (r) => (r.direction === 'CREDIT' ? r.amountMinor : -r.amountMinor),
      render: (r) => (
        <div>
          <p
            className={`font-semibold tabular-nums ${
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
    {
      key: 'balanceAfter',
      header: 'Balance After',
      align: 'right',
      sortValue: (r) => r.balanceAfterMinor,
      render: (r) => {
        const b = formatBalanceLabel(r.balanceAfterMinor);
        return (
          <span
            className={`text-xs font-semibold tabular-nums ${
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
      key: 'doneBy',
      header: 'Done By',
      sortValue: (r) => r.createdByUser?.fullName ?? 'System',
      render: (r) => (
        <span className="text-xs text-hills-secondary">
          {r.createdByUser?.fullName ?? 'System'}
        </span>
      ),
    },
  ];

  const refundCols: TableColumn<RefundRecordDto>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (r) => r.customerName ?? 'Customer',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">
            {r.customerName ?? 'Customer'}
          </p>
          {r.customerPhone ? (
            <p className="text-xs text-hills-muted">{r.customerPhone}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'destination',
      header: 'Destination',
      sortValue: (r) =>
        r.destination === 'WALLET' ? 'Wallet Credit' : 'Original Payment Method',
      render: (r) => (
        <StatusBadge
          label={
            r.destination === 'WALLET'
              ? 'Wallet Credit'
              : 'Original Payment Method'
          }
          tone={r.destination === 'WALLET' ? 'green' : 'amber'}
        />
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      sortValue: (r) => r.reason,
      render: (r) => (
        <p className="max-w-xs text-xs text-hills-secondary">{r.reason}</p>
      ),
    },
    {
      key: 'issuedBy',
      header: 'Issued By',
      sortValue: (r) => r.approvedByName ?? 'Team',
      render: (r) => (
        <span className="text-xs text-hills-secondary">
          {r.approvedByName ?? 'Team'}
        </span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (r) => r.amountMinor,
      render: (r) => (
        <span className="font-bold tabular-nums text-hills-green">
          {r.amountFormatted}
        </span>
      ),
    },
  ];

  const hasActiveFilters = Boolean(
    search ||
      (tab === 'accounts' && balanceFilter !== 'ALL') ||
      (tab === 'ledger' && (entryType || direction)),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Billing & Finance Summary
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Milk & extra product totals, monthly statement PDFs, customer balances, ledger, and refunds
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
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          {canIssueFinanceWrite ? (
            <button
              type="button"
              onClick={() => void openRefundDrawer()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
            >
              <Plus className="h-3.5 w-3.5" />
              Issue Refund
            </button>
          ) : null}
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
            { id: 'refunds', label: `Refunds (${refunds.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              if (t.id === 'billing') setBillingPage(1);
              else if (t.id === 'accounts') setAccountsPage(1);
              else if (t.id === 'ledger') setLedgerPage(1);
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

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setBillingPage(1);
          setAccountsPage(1);
          setLedgerPage(1);
        }}
        searchPlaceholder={
          tab === 'refunds'
            ? 'Search refunds by customer or reason...'
            : 'Search by customer name or phone...'
        }
        onClearAll={
          hasActiveFilters
            ? () => {
                setSearch('');
                setBalanceFilter('ALL');
                setEntryType('');
                setDirection('');
                setBillingPage(1);
                setAccountsPage(1);
                setLedgerPage(1);
              }
            : undefined
        }
      >
        {tab === 'accounts' ? (
          <select
            aria-label="Filter by balance status"
            value={balanceFilter}
            onChange={(e) => {
              setBalanceFilter(e.target.value as 'ALL' | 'DUE' | 'CREDIT' | 'SETTLED');
              setAccountsPage(1);
            }}
            className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
          >
            <option value="ALL">All balances</option>
            <option value="DUE">Amount Due</option>
            <option value="CREDIT">Advance Credit</option>
            <option value="SETTLED">Settled (₹0)</option>
          </select>
        ) : null}

        {tab === 'ledger' ? (
          <>
            <select
              aria-label="Filter by entry type"
              value={entryType}
              onChange={(e) => {
                setEntryType(e.target.value as LedgerEntryType | '');
                setLedgerPage(1);
              }}
              className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
            >
              <option value="">All entry types</option>
              {Object.entries(LEDGER_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by direction"
              value={direction}
              onChange={(e) => {
                setDirection(e.target.value as LedgerDirection | '');
                setLedgerPage(1);
              }}
              className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
            >
              <option value="">Credits & Charges</option>
              <option value="CREDIT">Credits (+)</option>
              <option value="DEBIT">Charges (-)</option>
            </select>
          </>
        ) : null}
      </SearchFilterBar>

      {tab === 'billing' ? (
        loadingBilling && !billing ? (
          <TableSkeleton rows={5} cols={7} />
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
          <TableSkeleton rows={5} cols={5} />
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
      ) : tab === 'ledger' ? (
        loadingLedger && ledger.length === 0 ? (
          <TableSkeleton rows={5} cols={6} />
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
        )
      ) : loadingRefunds ? (
        <TableSkeleton rows={4} cols={5} />
      ) : filteredRefunds.length === 0 ? (
        <EmptyState
          title="No refunds recorded yet"
          description="Use the Issue Refund button above to credit a customer's wallet or log an original-method refund."
        />
      ) : (
        <DataTable
          columns={refundCols}
          rows={filteredRefunds}
          rowKey={(r) => r.id}
          clientPagination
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

      {/* Issue Customer Refund Drawer */}
      <SlideOverDrawer
        open={refundDrawerOpen}
        onClose={() => setRefundDrawerOpen(false)}
        title="Issue Customer Refund"
        subtitle="Credit directly to customer wallet or record an original-source bank/UPI refund"
      >
        <form onSubmit={handleIssueRefund} className="space-y-4">
          <div>
            <label htmlFor="ref-cust" className="block text-sm font-medium">
              Customer *
            </label>
            <select
              id="ref-cust"
              required
              value={refundCustomerId}
              onChange={(e) => setRefundCustomerId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            >
              <option value="">Select customer...</option>
              {refundCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.phone})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ref-amt" className="block text-sm font-medium">
                Refund Amount (₹) *
              </label>
              <input
                id="ref-amt"
                type="text"
                inputMode="decimal"
                required
                value={refundAmountRs}
                onChange={(e) => setRefundAmountRs(e.target.value)}
                placeholder="e.g. 120"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ref-dest" className="block text-sm font-medium">
                Refund Destination *
              </label>
              <select
                id="ref-dest"
                value={refundDestination}
                onChange={(e) =>
                  setRefundDestination(e.target.value as 'WALLET' | 'ORIGINAL_SOURCE')
                }
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="WALLET">Credit Customer Wallet (Instant)</option>
                <option value="ORIGINAL_SOURCE">Original Payment Method (UPI/Bank)</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="ref-reason" className="block text-sm font-medium">
              Refund Reason *
            </label>
            <textarea
              id="ref-reason"
              rows={3}
              required
              minLength={3}
              maxLength={300}
              value={refundReason}
              onChange={(e) => setRefundReason(e.target.value)}
              placeholder="e.g. Damaged ghee jar reported on delivery — refunded to wallet"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={submittingRefund}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" />
            {submittingRefund ? 'Processing Refund...' : 'Confirm & Issue Refund'}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
