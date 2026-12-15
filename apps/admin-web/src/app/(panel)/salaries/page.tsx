'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CalendarClock,
  CheckCircle2,
  Download,
  Droplets,
  IndianRupee,
  Lock,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  Users,
  Wallet,
  XCircle,
} from 'lucide-react';
import {
  formatInrFromMinor as formatPaise,
  getIstMonthBounds,
  getTodayIst,
  rupeesToPaise,
} from '@milkmania/shared';
import { deliveryBoysApi, salaryApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { downloadCsv } from '@/lib/csv';
import type {
  DeliveryBoyDto,
  LeaveSubstitutionDto,
  PartnerCashEntriesResponseDto,
  PartnerCashEntryDto,
  PartnerCashEntryType,
  SalarySummaryResponseDto,
  SalarySummaryRowDto,
} from '@/lib/types';
import { PartnerCashDrawer } from '@/components/salary/PartnerCashDrawer';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

export default function SalariesPage() {
  const { showToast } = useToast();
  const { user } = useAuth();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateSalary = canWrite('admin_salaries');
  const canEditSalary = canEdit('admin_salaries');
  const canDeleteSalary = canDelete('admin_salaries');
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [activeTab, setActiveTab] = useState<'PAYROLL' | 'CASH' | 'LEAVE'>('PAYROLL');
  const [summary, setSummary] = useState<SalarySummaryResponseDto | null>(null);
  const [subs, setSubs] = useState<LeaveSubstitutionDto[]>([]);
  const [boys, setBoys] = useState<DeliveryBoyDto[]>([]);
  const [cashData, setCashData] = useState<PartnerCashEntriesResponseDto | null>(null);
  const [cashPartnerFilter, setCashPartnerFilter] = useState('');
  const [cashTypeFilter, setCashTypeFilter] = useState<PartnerCashEntryType | ''>('');
  const [cashSearch, setCashSearch] = useState('');
  const [cashShowVoided, setCashShowVoided] = useState(false);
  const [cashDrawerOpen, setCashDrawerOpen] = useState(false);
  const [cashDrawerPartnerId, setCashDrawerPartnerId] = useState<string | undefined>(undefined);
  const [cashDrawerType, setCashDrawerType] = useState<
    Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>
  >('ADVANCE');
  const [editNoteTarget, setEditNoteTarget] = useState<PartnerCashEntryDto | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [editNoteRef, setEditNoteRef] = useState('');
  const [voidCashTarget, setVoidCashTarget] = useState<PartnerCashEntryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const [absentId, setAbsentId] = useState('');
  const [substituteId, setSubstituteId] = useState('');
  const [startDate, setStartDate] = useState(() => getTodayIst());
  const [endDate, setEndDate] = useState(() => getTodayIst());
  const [reason, setReason] = useState('');
  const [showExpiredSubs, setShowExpiredSubs] = useState(false);

  // Confirmations
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);
  const [markPaidRow, setMarkPaidRow] = useState<SalarySummaryRowDto | null>(null);
  const [cancelSubTarget, setCancelSubTarget] = useState<LeaveSubstitutionDto | null>(null);

  // Salary Adjustment modal
  const [adjustRow, setAdjustRow] = useState<SalarySummaryRowDto | null>(null);
  const [adjPayableDays, setAdjPayableDays] = useState('26');
  const [adjWorkingDays, setAdjWorkingDays] = useState('26');
  const [adjBonusRs, setAdjBonusRs] = useState('0');
  const [adjAdvanceRs, setAdjAdvanceRs] = useState('0');
  const [adjShortageRs, setAdjShortageRs] = useState('0');
  const [adjNotes, setAdjNotes] = useState('');

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [yStr, mStr] = month.split('-');
        const monthBounds = getIstMonthBounds(Number(yStr), Number(mStr));
        const [salRes, subRes, boyRes, cashRes] = await Promise.all([
          salaryApi.getSummary(month, signal),
          salaryApi.listSubstitutions(signal),
          deliveryBoysApi.list({ limit: 100, isActive: 'true' }, signal),
          salaryApi
            .listCashEntries(
              {
                deliveryBoyId: cashPartnerFilter || undefined,
                entryType: cashTypeFilter || undefined,
                fromDate: monthBounds.startDate,
                toDate: monthBounds.endDate,
                search: cashSearch.trim() || undefined,
                includeVoided: cashShowVoided,
                limit: 50,
              },
              signal,
            )
            .catch(() => null),
        ]);
        setSummary(salRes);
        setSubs(subRes.items);
        setBoys(boyRes.items);
        setCashData(cashRes);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError ? err.userMessage : 'Could not load partner salaries.',
        );
      } finally {
        setLoading(false);
      }
    },
    [month, cashPartnerFilter, cashTypeFilter, cashSearch, cashShowVoided],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadAll(c.signal);
    return () => c.abort();
  }, [loadAll]);

  const todayIst = getTodayIst();
  const activeSubs = useMemo(() => subs.filter((s) => s.endDate >= todayIst), [subs, todayIst]);
  const expiredSubs = useMemo(() => subs.filter((s) => s.endDate < todayIst), [subs, todayIst]);
  const visibleSubs = showExpiredSubs ? subs : activeSubs;

  const paidCount = useMemo(
    () => (summary?.items ?? []).filter((r) => r.statementStatus === 'PAID').length,
    [summary],
  );
  const totalPartners = summary?.items.length ?? 0;
  const allPaid = totalPartners > 0 && paidCount === totalPartners;
  const allLocked =
    totalPartners > 0 && (summary?.items ?? []).every((r) => Boolean(r.statementId));

  const openAdjustModal = (row: SalarySummaryRowDto) => {
    setAdjustRow(row);
    setAdjPayableDays(String(row.payableDays ?? 26));
    setAdjWorkingDays(String(row.workingDays ?? 26));
    setAdjBonusRs(((row.bonusMinor ?? 0) / 100).toFixed(2).replace(/\.00$/, ''));
    setAdjAdvanceRs(((row.advanceRecoveryMinor ?? 0) / 100).toFixed(2).replace(/\.00$/, ''));
    setAdjShortageRs(((row.shortageDeductionMinor ?? 0) / 100).toFixed(2).replace(/\.00$/, ''));
    setAdjNotes('');
  };

  const handleSaveAdjustments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustRow?.statementId || busyAction) return;
    const payableDays = Number.parseInt(adjPayableDays, 10);
    const workingDays = Number.parseInt(adjWorkingDays, 10);
    if (!Number.isInteger(payableDays) || payableDays < 0 || payableDays > 31) {
      showToast('Payable days must be between 0 and 31.', 'error');
      return;
    }
    if (!Number.isInteger(workingDays) || workingDays < 1 || workingDays > 31) {
      showToast('Working days must be between 1 and 31.', 'error');
      return;
    }
    let bonusMinor = 0;
    let advanceRecoveryMinor = 0;
    let shortageDeductionMinor = 0;
    try {
      bonusMinor = rupeesToPaise(adjBonusRs.trim() || '0');
      advanceRecoveryMinor = rupeesToPaise(adjAdvanceRs.trim() || '0');
      shortageDeductionMinor = rupeesToPaise(adjShortageRs.trim() || '0');
    } catch {
      showToast('Please enter valid rupee amounts for bonus and deductions.', 'error');
      return;
    }
    if (bonusMinor < 0 || advanceRecoveryMinor < 0 || shortageDeductionMinor < 0) {
      showToast('Amounts cannot be negative.', 'error');
      return;
    }

    setBusyAction(true);
    try {
      await salaryApi.adjustStatement(adjustRow.statementId, {
        payableDays,
        workingDays,
        bonusMinor,
        advanceRecoveryMinor,
        shortageDeductionMinor,
        notes: adjNotes.trim() || undefined,
      });
      showToast(`Salary adjustments saved for ${adjustRow.fullName}.`);
      setAdjustRow(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update salary statement.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleAssignSubstitute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    if (!absentId || !substituteId) {
      showToast('Select both the partner on leave and the covering partner.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      await salaryApi.createSubstitution({
        absentDeliveryBoyId: absentId,
        substituteDeliveryBoyId: substituteId,
        startDate,
        endDate,
        reason: reason.trim() || undefined,
      });
      showToast('Leave route cover assigned. Litres delivered will auto-credit to the substitute.');
      setReason('');
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not assign leave cover.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelSub = async () => {
    if (!cancelSubTarget || busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.cancelSubstitution(cancelSubTarget.id);
      showToast('Leave cover cancelled.');
      setCancelSubTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not cancel leave cover.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleGenerate = async () => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.generateStatements(month);
      showToast(`Monthly salary statements locked for ${month}.`);
      setConfirmLockOpen(false);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not generate statements.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleMarkPaid = async (paymentRef: string) => {
    if (!markPaidRow?.statementId || busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.markPaid(markPaidRow.statementId, paymentRef.trim() || 'Paid via Admin panel');
      showToast(`Marked salary paid for ${markPaidRow.fullName}.`);
      setMarkPaidRow(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not mark salary paid.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const openCashDrawer = (
    partnerId?: string,
    type: Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'> = 'ADVANCE',
  ) => {
    setCashDrawerPartnerId(partnerId);
    setCashDrawerType(type);
    setCashDrawerOpen(true);
  };

  const openEditNote = (entry: PartnerCashEntryDto) => {
    setEditNoteTarget(entry);
    setEditNoteText(entry.notes);
    setEditNoteRef(entry.referenceNo ?? '');
  };

  const handleSaveEditedNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editNoteTarget || busyAction) return;
    if (editNoteText.trim().length < 2) {
      showToast('Please enter a note with at least 2 characters.', 'error');
      return;
    }
    setBusyAction(true);
    try {
      await salaryApi.updateCashEntryNote(editNoteTarget.id, {
        notes: editNoteText.trim(),
        referenceNo: editNoteRef.trim() || null,
      });
      showToast('Partner cash note updated.');
      setEditNoteTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update note.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleVoidCashEntry = async (reasonText: string) => {
    if (!voidCashTarget || busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.voidCashEntry(voidCashTarget.id, reasonText.trim());
      showToast('Cash payout entry cancelled and advance balance updated.');
      setVoidCashTarget(null);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not cancel cash entry.',
        'error',
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleExportCashCsv = () => {
    if (!cashData || cashData.items.length === 0) {
      showToast('No cash payout notes to export for this period.', 'info');
      return;
    }
    downloadCsv(
      `partner-cash-notes-${month}.csv`,
      [
        'Date',
        'Partner Name',
        'Phone',
        'Type',
        'Payment Mode',
        'Amount (₹)',
        'Reference',
        'Notes',
        'Recorded By',
        'Status',
      ],
      cashData.items.map((item) => [
        item.entryDate,
        item.deliveryBoyName,
        item.deliveryBoyPhone,
        item.entryTypeLabel,
        item.paymentModeLabel,
        (item.amountMinor / 100).toFixed(2),
        item.referenceNo ?? '',
        item.notes,
        item.recordedByName,
        item.isVoided ? `Cancelled (${item.voidReason ?? ''})` : 'Active',
      ]),
    );
    showToast(`Exported ${cashData.items.length} cash note entries.`);
  };

  const cashDrawerPartners = useMemo(() => {
    const balanceMap = new Map<string, number>();
    for (const b of cashData?.partnerBalances ?? []) {
      balanceMap.set(b.deliveryBoyId, b.outstandingAdvanceMinor);
    }
    for (const row of summary?.items ?? []) {
      if (!balanceMap.has(row.deliveryBoyId)) {
        balanceMap.set(row.deliveryBoyId, row.outstandingAdvanceMinor ?? 0);
      }
    }
    return boys.map((b) => ({
      id: b.id,
      fullName: b.fullName,
      phone: b.phone,
      outstandingAdvanceMinor: balanceMap.get(b.id) ?? 0,
    }));
  }, [boys, cashData, summary]);

  const handleExportCsv = () => {
    if (!summary || summary.items.length === 0) {
      showToast('No salary rows to export for this month.', 'info');
      return;
    }
    downloadCsv(
      `salaries-${summary.periodMonth}.csv`,
      [
        'Partner Name',
        'Phone',
        'Pay Plan',
        'Own Litres',
        'Substitute Litres',
        'Total Litres',
        'Payable Days',
        'Working Days',
        'Bonus (₹)',
        'Advance Recovery (₹)',
        'Shortage Deduction (₹)',
        'Net Payable (₹)',
        'Status',
      ],
      summary.items.map((row) => [
        row.fullName,
        row.phone,
        row.payPlanType === 'SALARIED'
          ? `Fixed Monthly (${formatPaise(row.baseSalaryMinor ?? 0)})`
          : row.salaryMode === 'PERCENTAGE'
            ? `${(row.commissionBps / 100).toFixed(1)}% Commission`
            : `${formatPaise(row.ratePerLitreMinor)} / L`,
        (row.ownVolumeMl / 1000).toFixed(2),
        (row.substituteVolumeMl / 1000).toFixed(2),
        row.totalLitres.toFixed(2),
        row.payableDays ?? 26,
        row.workingDays ?? 26,
        ((row.bonusMinor ?? 0) / 100).toFixed(2),
        ((row.advanceRecoveryMinor ?? 0) / 100).toFixed(2),
        ((row.shortageDeductionMinor ?? 0) / 100).toFixed(2),
        (row.grossSalaryMinor / 100).toFixed(2),
        row.statementStatus === 'PAID'
          ? 'Paid'
          : row.statementId
            ? 'Statement Locked'
            : 'Live Estimate',
      ]),
    );
    showToast(`Exported ${summary.items.length} salary rows.`);
  };

  const outstandingAdvanceTotalMinor =
    cashData?.summary.totalOutstandingAdvanceMinor ??
    summary?.totalOutstandingAdvanceMinor ??
    0;

  return (
    <div className="space-y-6">
      {/* Page Header & Single-Row Action Bar */}
      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Partner Salaries &amp; Leave
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Monthly payroll, partner cash payout notes, and leave route substitutions
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label="Salary month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="h-9 rounded-xl border border-hills-border bg-white px-3 text-xs font-medium text-hills-text shadow-sm focus:border-hills-green focus:outline-none"
          />
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!summary || summary.items.length === 0}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-hills-border bg-white px-3 text-xs font-semibold text-hills-text shadow-sm transition hover:bg-hills-subtle disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5 text-hills-secondary" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => openCashDrawer(undefined, 'ADVANCE')}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl bg-hills-brown px-3.5 text-xs font-semibold text-white shadow-sm transition hover:opacity-90"
          >
            <Banknote className="h-3.5 w-3.5" />
            Give Cash / Note
          </button>
          <button
            type="button"
            disabled={busyAction || allPaid}
            onClick={() => setConfirmLockOpen(true)}
            className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 text-xs font-semibold shadow-sm transition disabled:cursor-not-allowed ${
              allPaid
                ? 'border border-emerald-200 bg-hills-green-soft text-hills-green'
                : 'bg-hills-green text-white hover:bg-hills-green-hover disabled:opacity-60'
            }`}
          >
            {allPaid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
            {allPaid
              ? 'All Salaries Paid'
              : allLocked
                ? 'Sync Lock'
                : 'Lock Statements'}
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} /> : null}

      {/* Payroll KPI Strip */}
      <div className="grid grid-cols-2 gap-3.5 md:grid-cols-3 xl:grid-cols-5">
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
              Partners
            </p>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-hills-subtle text-hills-secondary">
              <Users className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {totalPartners}
          </p>
          <p className="mt-0.5 text-[11px] text-hills-muted">Active delivery team</p>
        </div>

        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
              Total Litres
            </p>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-700">
              <Droplets className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {summary?.totalLitres ?? 0} L
          </p>
          <p className="mt-0.5 text-[11px] text-hills-muted">Own &amp; cover delivered</p>
        </div>

        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
              Total Payable
            </p>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-hills-green-soft text-hills-green">
              <IndianRupee className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-green">
            {formatPaise(summary?.totalSalaryMinor ?? 0)}
          </p>
          <p className="mt-0.5 text-[11px] text-hills-muted">Net payroll for {month}</p>
        </div>

        <button
          type="button"
          onClick={() => setActiveTab('CASH')}
          className={`rounded-2xl border p-4 text-left shadow-sm transition ${
            outstandingAdvanceTotalMinor > 0
              ? 'border-amber-200/90 bg-amber-50/45 hover:border-amber-300'
              : 'border-hills-border bg-hills-surface hover:border-hills-green/40'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <p
              className={`text-[11px] font-semibold uppercase tracking-wider ${
                outstandingAdvanceTotalMinor > 0 ? 'text-amber-900' : 'text-hills-muted'
              }`}
            >
              Advances Due
            </p>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                outstandingAdvanceTotalMinor > 0
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-hills-subtle text-hills-secondary'
              }`}
            >
              <Banknote className="h-3.5 w-3.5" />
            </span>
          </div>
          <p
            className={`mt-2 text-2xl font-bold tabular-nums ${
              outstandingAdvanceTotalMinor > 0 ? 'text-amber-900' : 'text-hills-text'
            }`}
          >
            {formatPaise(outstandingAdvanceTotalMinor)}
          </p>
          <p
            className={`mt-0.5 text-[11px] ${
              outstandingAdvanceTotalMinor > 0 ? 'text-amber-800/90' : 'text-hills-muted'
            }`}
          >
            Click to view cash notes →
          </p>
        </button>

        <div className="col-span-2 rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm md:col-span-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-hills-muted">
              Paid Out
            </p>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-hills-green">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums text-hills-text">
            {paidCount} <span className="text-base font-semibold text-hills-muted">/ {totalPartners}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-hills-muted">
            {allPaid ? 'All settled this month' : `${Math.max(0, totalPartners - paidCount)} remaining`}
          </p>
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hills-border pb-3">
        <div className="inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-hills-border bg-hills-surface p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setActiveTab('PAYROLL')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'PAYROLL'
                ? 'bg-hills-green text-white shadow-sm'
                : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
            }`}
          >
            <Wallet className="h-3.5 w-3.5" />
            Monthly Payroll
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                activeTab === 'PAYROLL'
                  ? 'bg-white/20 text-white'
                  : 'bg-hills-subtle text-hills-secondary'
              }`}
            >
              {totalPartners}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('CASH')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'CASH'
                ? 'bg-hills-green text-white shadow-sm'
                : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
            }`}
          >
            <Banknote className="h-3.5 w-3.5" />
            Cash Payouts &amp; Notes
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                activeTab === 'CASH'
                  ? 'bg-white/20 text-white'
                  : outstandingAdvanceTotalMinor > 0
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-hills-subtle text-hills-secondary'
              }`}
            >
              {cashData?.items.length ?? 0}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('LEAVE')}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              activeTab === 'LEAVE'
                ? 'bg-hills-green text-white shadow-sm'
                : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5" />
            Leave Route Cover
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                activeTab === 'LEAVE'
                  ? 'bg-white/20 text-white'
                  : 'bg-hills-subtle text-hills-secondary'
              }`}
            >
              {activeSubs.length}
            </span>
          </button>
        </div>

        {summary && activeTab === 'PAYROLL' ? (
          <div className="flex items-center gap-2 text-xs font-semibold text-hills-secondary">
            <span>Month Total:</span>
            <span className="rounded-lg bg-hills-green-soft px-2.5 py-1 text-hills-green tabular-nums">
              {summary.totalLitres} L · {formatPaise(summary.totalSalaryMinor)}
            </span>
          </div>
        ) : null}
      </div>

      {/* TAB 1: MONTHLY DELIVERY PAYROLL */}
      {activeTab === 'PAYROLL' ? (
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Monthly Delivery Payroll ({summary?.periodMonth ?? month})
              </h2>
              <p className={`mt-0.5 text-xs ${allPaid ? 'font-medium text-hills-green' : 'text-hills-secondary'}`}>
                {allPaid
                  ? `All ${paidCount} partner salaries for ${summary?.periodMonth ?? month} are locked and marked paid.`
                  : allLocked
                    ? `Statements are locked for ${summary?.periodMonth ?? month} — adjust bonuses/deductions or mark each partner paid.`
                    : 'Showing live estimates for unlocked partners. Lock month statements when ready to adjust attendance, bonuses, or mark paid.'}
              </p>
            </div>
            {canCreateSalary && !allLocked && !allPaid && totalPartners > 0 ? (
              <button
                type="button"
                disabled={busyAction}
                onClick={() => setConfirmLockOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-hills-green-soft px-3 py-1.5 text-xs font-semibold text-hills-green transition hover:bg-hills-green hover:text-white"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock Statements Now
              </button>
            ) : null}
          </div>

          {loading ? (
            <TableSkeleton rows={5} cols={7} />
          ) : !summary || summary.items.length === 0 ? (
            <EmptyState
              title="No salary records yet"
              description="As delivery partners mark milk deliveries completed, their monthly earnings calculate here automatically."
            />
          ) : (
            <DataTable<SalarySummaryRowDto>
              columns={((): TableColumn<SalarySummaryRowDto>[] => [
                {
                  key: 'partner',
                  header: 'Delivery Partner',
                  sortValue: (row) => row.fullName,
                  render: (row) => {
                    const initials = row.fullName
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((p) => p.charAt(0).toUpperCase())
                      .join('');
                    return (
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-hills-green-soft text-xs font-bold text-hills-green">
                          {initials || 'DP'}
                        </span>
                        <div className="min-w-0">
                          <p className="font-semibold text-hills-text leading-snug">
                            {row.fullName}
                          </p>
                          <p className="text-xs text-hills-muted tabular-nums">
                            {row.phone}
                          </p>
                          {(row.outstandingAdvanceMinor ?? 0) > 0 ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setCashPartnerFilter(row.deliveryBoyId);
                                setActiveTab('CASH');
                              }}
                              className="mt-1 inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums transition hover:bg-amber-100"
                            >
                              <Banknote className="h-3 w-3 text-amber-700" />
                              Advance due: {formatPaise(row.outstandingAdvanceMinor ?? 0)}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  },
                },
                {
                  key: 'payRule',
                  header: 'Pay Rule',
                  sortValue: (row) =>
                    row.payPlanType === 'SALARIED'
                      ? (row.baseSalaryMinor ?? 0)
                      : row.salaryMode === 'PERCENTAGE'
                        ? row.commissionBps
                        : row.ratePerLitreMinor,
                  render: (row) => (
                    <div className="text-xs whitespace-nowrap">
                      {row.payPlanType === 'SALARIED' ? (
                        <div className="space-y-0.5">
                          <span className="inline-block rounded-md bg-hills-subtle px-1.5 py-0.5 text-[10px] font-semibold text-hills-brown">
                            Salaried
                          </span>
                          <p className="font-medium text-hills-text tabular-nums">
                            {formatPaise(row.baseSalaryMinor ?? 0)} / mo
                          </p>
                        </div>
                      ) : row.salaryMode === 'PERCENTAGE' ? (
                        <div className="space-y-0.5">
                          <span className="inline-block rounded-md bg-hills-subtle px-1.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                            Commission
                          </span>
                          <p className="font-medium text-hills-text tabular-nums">
                            {(row.commissionBps / 100).toFixed(1)}% of sales
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-0.5">
                          <span className="inline-block rounded-md bg-hills-subtle px-1.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                            Per Litre
                          </span>
                          <p className="font-medium text-hills-text tabular-nums">
                            {formatPaise(row.ratePerLitreMinor)} / L
                          </p>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'own',
                  header: 'Own',
                  align: 'right',
                  sortValue: (row) => row.ownVolumeMl,
                  render: (row) => {
                    const ownL = row.ownVolumeMl / 1000;
                    return (
                      <span
                        className={`tabular-nums whitespace-nowrap text-xs font-medium ${
                          ownL > 0 ? 'text-hills-text font-semibold' : 'text-hills-muted'
                        }`}
                      >
                        {ownL.toFixed(1)} L
                      </span>
                    );
                  },
                },
                {
                  key: 'cover',
                  header: 'Cover',
                  align: 'right',
                  sortValue: (row) => row.substituteVolumeMl,
                  render: (row) => {
                    const coverL = row.substituteVolumeMl / 1000;
                    return (
                      <span
                        className={`tabular-nums whitespace-nowrap text-xs font-medium ${
                          coverL > 0 ? 'text-hills-green font-semibold' : 'text-hills-muted'
                        }`}
                      >
                        {coverL.toFixed(1)} L
                      </span>
                    );
                  },
                },
                {
                  key: 'adjustments',
                  header: 'Adjustments',
                  sortValue: (row) =>
                    (row.bonusMinor ?? 0) -
                    (row.advanceRecoveryMinor ?? 0) -
                    (row.shortageDeductionMinor ?? 0),
                  render: (row) => {
                    const hasAdj =
                      (row.bonusMinor ?? 0) > 0 ||
                      (row.advanceRecoveryMinor ?? 0) > 0 ||
                      (row.shortageDeductionMinor ?? 0) > 0 ||
                      row.payPlanType === 'SALARIED';
                    return hasAdj ? (
                      <div className="flex flex-wrap gap-1 text-xs">
                        {row.payPlanType === 'SALARIED' ? (
                          <span className="rounded-md bg-hills-canvas px-2 py-0.5 text-[11px] font-medium text-hills-secondary tabular-nums">
                            Days {row.payableDays ?? 26}/{row.workingDays ?? 26}
                          </span>
                        ) : null}
                        {(row.bonusMinor ?? 0) > 0 ? (
                          <span className="rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-hills-green tabular-nums">
                            +{formatPaise(row.bonusMinor ?? 0)}
                          </span>
                        ) : null}
                        {(row.advanceRecoveryMinor ?? 0) > 0 ? (
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 tabular-nums">
                            −{formatPaise(row.advanceRecoveryMinor ?? 0)} adv
                          </span>
                        ) : null}
                        {(row.shortageDeductionMinor ?? 0) > 0 ? (
                          <span className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-hills-danger tabular-nums">
                            −{formatPaise(row.shortageDeductionMinor ?? 0)}
                          </span>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-hills-muted">—</span>
                    );
                  },
                },
                {
                  key: 'netPayable',
                  header: 'Net Payable',
                  align: 'right',
                  sortValue: (row) => row.grossSalaryMinor,
                  render: (row) => (
                    <span className="whitespace-nowrap tabular-nums text-sm font-bold text-hills-text">
                      {formatPaise(row.grossSalaryMinor)}
                    </span>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  sortValue: (row) =>
                    row.statementStatus === 'PAID' ? 3 : row.statementId ? 2 : 1,
                  render: (row) =>
                    row.statementStatus === 'PAID' ? (
                      <StatusBadge label="Paid" tone="green" />
                    ) : row.statementId ? (
                      <StatusBadge label="Locked" tone="amber" />
                    ) : (
                      <StatusBadge label="Live Estimate" tone="neutral" />
                    ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (row) => (
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      {canCreateSalary ? (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => openCashDrawer(row.deliveryBoyId, 'ADVANCE')}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-brown transition hover:bg-hills-subtle disabled:opacity-50"
                        >
                          <Banknote className="h-3.5 w-3.5" />
                          Give Cash
                        </button>
                      ) : null}
                      {canEditSalary && row.statementStatus !== 'PAID' && row.statementId ? (
                        <>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => openAdjustModal(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text transition hover:bg-hills-subtle disabled:opacity-50"
                          >
                            <SlidersHorizontal className="h-3.5 w-3.5" />
                            Adjust
                          </button>
                          <button
                            type="button"
                            disabled={busyAction}
                            onClick={() => setMarkPaidRow(row)}
                            className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-hills-green-hover disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Mark Paid
                          </button>
                        </>
                      ) : null}
                    </div>
                  ),
                },
              ])()}
              rows={summary.items}
              rowKey={(row) => row.deliveryBoyId}
              clientPagination
              defaultPageSize={25}
            />
          )}
        </div>
      ) : null}

      {/* TAB 2: PARTNER CASH PAYOUTS, ADVANCES & NOTES LEDGER */}
      {activeTab === 'CASH' ? (
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-hills-brown" />
            <div>
              <h2 className="text-base font-bold text-hills-text">
                Partner Cash Payouts, Advances &amp; Notes ({month})
              </h2>
              <p className="text-xs text-hills-secondary">
                Record any cash, salary advance, change float, fuel/expense allowance, or bonus given to a delivery partner with clear notes. Advances auto-settle when deducted from paid salary.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportCashCsv}
              disabled={!cashData || cashData.items.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              Export Cash Notes
            </button>
            {canCreateSalary ? (
              <>
                <button
                  type="button"
                  onClick={() => openCashDrawer(cashPartnerFilter || undefined, 'REPAYMENT')}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-100"
                >
                  Record Repayment
                </button>
                <button
                  type="button"
                  onClick={() => openCashDrawer(cashPartnerFilter || undefined, 'ADVANCE')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Give Cash / Add Note
                </button>
              </>
            ) : null}
          </div>
        </div>

        {/* Period Cash Summary Strip */}
        {cashData ? (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
                Total Cash Given ({month})
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {cashData.summary.totalGivenFormatted}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Advances/Float: {cashData.summary.totalRecoverableGivenFormatted}
              </p>
            </div>
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-900">
                Outstanding Advance (All-Time)
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-amber-950">
                {cashData.summary.totalOutstandingAdvanceFormatted}
              </p>
              <p className="text-[11px] text-amber-800">Recoverable via cash or payroll</p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-muted">
                Fuel / Expense &amp; Bonus ({month})
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {formatPaise(
                  cashData.summary.totalExpenseMinor + cashData.summary.totalBonusMinor,
                )}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Non-recoverable handouts
              </p>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900">
                Repaid / Salary Recovered ({month})
              </p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-green">
                {formatPaise(
                  cashData.summary.totalRepaidMinor +
                    cashData.summary.totalSalaryRecoveredMinor,
                )}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Cash: {cashData.summary.totalRepaidFormatted} · Payroll:{' '}
                {cashData.summary.totalSalaryRecoveredFormatted}
              </p>
            </div>
          </div>
        ) : null}

        {/* Partner Advance Balances Table */}
        {cashData && cashData.partnerBalances.some((p) => p.entryCount > 0 || p.outstandingAdvanceMinor > 0) ? (
          <div className="space-y-2.5">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Partner Advance Balances
            </p>
            <DataTable<PartnerCashEntriesResponseDto['partnerBalances'][number]>
              columns={((): TableColumn<
                PartnerCashEntriesResponseDto['partnerBalances'][number]
              >[] => [
                {
                  key: 'partner',
                  header: 'Delivery Partner',
                  sortValue: (p) => p.fullName,
                  render: (p) => <span className="font-semibold text-hills-text">{p.fullName}</span>,
                },
                {
                  key: 'totalGiven',
                  header: 'Total Given',
                  align: 'right',
                  sortValue: (p) => p.totalGivenMinor,
                  render: (p) => (
                    <span className="tabular-nums text-hills-secondary">
                      {p.totalGivenFormatted}
                    </span>
                  ),
                },
                {
                  key: 'notes',
                  header: 'Notes',
                  align: 'right',
                  sortValue: (p) => p.entryCount,
                  render: (p) => (
                    <span className="tabular-nums text-xs text-hills-secondary">
                      {p.entryCount}
                    </span>
                  ),
                },
                {
                  key: 'due',
                  header: 'Advance Due',
                  align: 'right',
                  sortValue: (p) => p.outstandingAdvanceMinor,
                  render: (p) => (
                    <span
                      className={`font-bold tabular-nums ${
                        p.outstandingAdvanceMinor > 0
                          ? 'text-amber-900'
                          : 'text-hills-green'
                      }`}
                    >
                      {p.outstandingAdvanceFormatted}
                    </span>
                  ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (p) => (
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => openCashDrawer(p.deliveryBoyId, 'ADVANCE')}
                        className="rounded-lg bg-hills-green px-2.5 py-1 text-xs font-semibold text-white hover:bg-hills-green-hover"
                      >
                        + Cash
                      </button>
                      {p.outstandingAdvanceMinor > 0 ? (
                        <button
                          type="button"
                          onClick={() => openCashDrawer(p.deliveryBoyId, 'REPAYMENT')}
                          className="rounded-lg border border-emerald-300 bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
                        >
                          Repay
                        </button>
                      ) : null}
                    </div>
                  ),
                },
              ])()}
              rows={cashData.partnerBalances.filter(
                (p) => p.entryCount > 0 || p.outstandingAdvanceMinor > 0,
              )}
              rowKey={(p) => p.deliveryBoyId}
              defaultSort={{ key: 'due', order: 'desc' }}
              clientPagination
              defaultPageSize={10}
            />
          </div>
        ) : null}

        {/* Filters for Cash Notes Ledger */}
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-hills-muted" />
            <input
              type="text"
              value={cashSearch}
              onChange={(e) => setCashSearch(e.target.value)}
              placeholder="Search partner name, notes, or voucher ref..."
              className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-xs sm:text-sm"
            />
          </div>
          <select
            aria-label="Filter cash notes by partner"
            value={cashPartnerFilter}
            onChange={(e) => setCashPartnerFilter(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-xs sm:text-sm"
          >
            <option value="">All partners</option>
            {boys.map((b) => (
              <option key={b.id} value={b.id}>
                {b.fullName}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter cash notes by type"
            value={cashTypeFilter}
            onChange={(e) => setCashTypeFilter(e.target.value as PartnerCashEntryType | '')}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-xs sm:text-sm"
          >
            <option value="">All entry types</option>
            <option value="ADVANCE">Salary Advance</option>
            <option value="CHANGE_FLOAT">Change Float</option>
            <option value="EXPENSE_ALLOWANCE">Fuel / Expense Cash</option>
            <option value="BONUS_HANDOUT">Bonus Handout</option>
            <option value="REPAYMENT">Advance Repaid</option>
            <option value="SALARY_DEDUCTION">Salary Deduction</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-hills-secondary">
            <input
              type="checkbox"
              checked={cashShowVoided}
              onChange={(e) => setCashShowVoided(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-hills-border text-hills-green"
            />
            Show cancelled
          </label>
        </div>

        {/* Cash & Notes Table */}
        {!cashData || cashData.items.length === 0 ? (
          <EmptyState
            title="No partner cash notes recorded for this period"
            description="Click 'Give Cash / Add Note' whenever you hand cash, an advance, or fuel allowance to a delivery partner."
            actionLabel={canCreateSalary ? 'Give Cash / Add Note' : undefined}
            onAction={canCreateSalary ? () => openCashDrawer(undefined, 'ADVANCE') : undefined}
          />
        ) : (
          <DataTable<PartnerCashEntryDto>
            columns={((): TableColumn<PartnerCashEntryDto>[] => [
              {
                key: 'date',
                header: 'Date',
                sortValue: (item) => item.entryDate,
                render: (item) => (
                  <span
                    className={`whitespace-nowrap font-medium text-hills-text ${
                      item.isVoided ? 'opacity-60' : ''
                    }`}
                  >
                    {item.entryDate}
                  </span>
                ),
              },
              {
                key: 'partner',
                header: 'Partner',
                sortValue: (item) => item.deliveryBoyName,
                render: (item) => (
                  <div className={item.isVoided ? 'opacity-60' : ''}>
                    <p className="font-semibold text-hills-text">{item.deliveryBoyName}</p>
                    <p className="text-[11px] text-hills-muted">{item.deliveryBoyPhone}</p>
                  </div>
                ),
              },
              {
                key: 'type',
                header: 'Type & Mode',
                sortValue: (item) => item.entryTypeLabel,
                render: (item) => {
                  const isReduction =
                    item.entryType === 'REPAYMENT' ||
                    item.entryType === 'SALARY_DEDUCTION';
                  const tone = item.isVoided
                    ? 'neutral'
                    : isReduction
                      ? 'green'
                      : item.isRecoverable
                        ? 'amber'
                        : 'blue';
                  return (
                    <div className={item.isVoided ? 'opacity-60' : ''}>
                      <StatusBadge
                        label={
                          item.isVoided
                            ? `${item.entryTypeLabel} (Cancelled)`
                            : item.entryTypeLabel
                        }
                        tone={tone}
                      />
                      <p className="mt-0.5 text-[11px] text-hills-muted">
                        {item.paymentModeLabel}
                        {item.referenceNo ? ` · Ref: ${item.referenceNo}` : ''}
                      </p>
                    </div>
                  );
                },
              },
              {
                key: 'amount',
                header: 'Amount',
                align: 'right',
                sortValue: (item) => {
                  const isReduction =
                    item.entryType === 'REPAYMENT' ||
                    item.entryType === 'SALARY_DEDUCTION';
                  return isReduction ? -item.amountMinor : item.amountMinor;
                },
                render: (item) => {
                  const isReduction =
                    item.entryType === 'REPAYMENT' ||
                    item.entryType === 'SALARY_DEDUCTION';
                  return (
                    <span
                      className={`font-bold tabular-nums whitespace-nowrap ${
                        item.isVoided
                          ? 'line-through text-hills-muted opacity-60'
                          : isReduction
                            ? 'text-hills-green'
                            : 'text-hills-text'
                      }`}
                    >
                      {isReduction ? '−' : '+'}
                      {item.amountFormatted}
                    </span>
                  );
                },
              },
              {
                key: 'notes',
                header: 'Super Admin Notes',
                sortValue: (item) => item.notes,
                render: (item) => (
                  <div className={`max-w-xs ${item.isVoided ? 'opacity-60' : ''}`}>
                    <p className="text-xs text-hills-text whitespace-pre-wrap break-words">
                      {item.notes}
                    </p>
                    {item.isVoided && item.voidReason ? (
                      <p className="mt-0.5 text-[11px] font-medium text-hills-danger">
                        Cancelled by {item.voidedByName ?? 'Admin'}: {item.voidReason}
                      </p>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'recordedBy',
                header: 'Recorded By',
                sortValue: (item) => item.recordedByName,
                render: (item) => (
                  <span className="text-xs text-hills-secondary whitespace-nowrap">
                    {item.recordedByName}
                  </span>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (item) =>
                  !item.isVoided ? (
                    <div className="inline-flex items-center justify-end gap-1.5 whitespace-nowrap">
                      {canEditSalary ? (
                        <button
                          type="button"
                          onClick={() => openEditNote(item)}
                          aria-label={`Edit note for ${item.deliveryBoyName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2 py-1 text-[11px] font-semibold text-hills-text hover:bg-hills-subtle"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Note
                        </button>
                      ) : null}
                      {isSuperAdmin && item.entryType !== 'SALARY_DEDUCTION' ? (
                        <button
                          type="button"
                          onClick={() => setVoidCashTarget(item)}
                          aria-label={`Cancel entry for ${item.deliveryBoyName}`}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1 text-[11px] font-semibold text-hills-danger hover:bg-red-100"
                        >
                          <XCircle className="h-3 w-3" />
                          Cancel
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-[11px] text-hills-muted">—</span>
                  ),
              },
            ])()}
            rows={cashData.items}
            rowKey={(item) => item.id}
            defaultSort={{ key: 'date', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </div>
      ) : null}

      {/* TAB 3: LEAVE ROUTE SUBSTITUTION */}
      {activeTab === 'LEAVE' ? (
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <form
          onSubmit={handleAssignSubstitute}
          className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <CalendarClock className="h-5 w-5 text-hills-green" />
            <h2 className="text-base font-semibold text-hills-text">
              Assign Leave Route Substitute
            </h2>
          </div>
          <p className="text-xs text-hills-secondary">
            When a delivery partner is on leave, assign another partner to cover their customers.
            All milk delivered during these dates automatically credits the covering partner&apos;s salary.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sub-absent" className="block text-xs font-medium">
                Partner on Leave *
              </label>
              <select
                id="sub-absent"
                required
                value={absentId}
                onChange={(e) => setAbsentId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="">Select partner...</option>
                {boys.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sub-cover" className="block text-xs font-medium">
                Covering Substitute *
              </label>
              <select
                id="sub-cover"
                required
                value={substituteId}
                onChange={(e) => setSubstituteId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="">Select substitute...</option>
                {boys.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="sub-start" className="block text-xs font-medium">
                From Date *
              </label>
              <input
                id="sub-start"
                type="date"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sub-end" className="block text-xs font-medium">
                To Date *
              </label>
              <input
                id="sub-end"
                type="date"
                required
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="sub-reason" className="block text-xs font-medium">
              Reason (optional)
            </label>
            <input
              id="sub-reason"
              type="text"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Family function / sick leave"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          {canCreateSalary ? (
            <button
              type="submit"
              disabled={busyAction}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Plus className="h-4 w-4" />
              Assign Route Cover
            </button>
          ) : (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              Assigning new leave route covers is turned off for your account.
            </p>
          )}
        </form>

        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-hills-text">
              Active Leave Substitutions ({activeSubs.length})
            </h2>
            {expiredSubs.length > 0 ? (
              <button
                type="button"
                onClick={() => setShowExpiredSubs((v) => !v)}
                className="text-xs font-semibold text-hills-green hover:underline"
              >
                {showExpiredSubs
                  ? 'Hide past covers'
                  : `Show ${expiredSubs.length} past cover${expiredSubs.length === 1 ? '' : 's'}`}
              </button>
            ) : null}
          </div>
          {visibleSubs.length === 0 ? (
            <EmptyState
              title="No active leave covers"
              description="All delivery partners are currently running their own regular routes."
            />
          ) : (
            <DataTable<LeaveSubstitutionDto>
              columns={((): TableColumn<LeaveSubstitutionDto>[] => [
                {
                  key: 'cover',
                  header: 'Covering Partner',
                  sortValue: (s) => s.substituteDeliveryBoyName,
                  render: (s) => (
                    <span className="font-semibold text-hills-text">
                      {s.substituteDeliveryBoyName}
                    </span>
                  ),
                },
                {
                  key: 'absent',
                  header: 'Partner on Leave',
                  sortValue: (s) => s.absentDeliveryBoyName,
                  render: (s) => (
                    <div>
                      <p className="font-medium text-hills-text">{s.absentDeliveryBoyName}</p>
                      {s.zoneName ? (
                        <p className="text-[11px] text-hills-muted">{s.zoneName}</p>
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: 'dates',
                  header: 'Cover Dates',
                  sortValue: (s) => s.startDate,
                  render: (s) => (
                    <div className="text-xs">
                      <p className="tabular-nums font-medium text-hills-text">
                        {s.startDate} → {s.endDate}
                      </p>
                      {s.reason ? (
                        <p className="text-[11px] text-hills-secondary">{s.reason}</p>
                      ) : null}
                    </div>
                  ),
                },
                {
                  key: 'status',
                  header: 'Status',
                  sortValue: (s) => (s.endDate < todayIst ? 0 : 1),
                  render: (s) =>
                    s.endDate < todayIst ? (
                      <StatusBadge label="Ended" tone="neutral" />
                    ) : (
                      <StatusBadge label="Active" tone="green" />
                    ),
                },
                {
                  key: 'actions',
                  header: 'Actions',
                  align: 'right',
                  render: (s) =>
                    canDeleteSalary && s.endDate >= todayIst ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setCancelSubTarget(s)}
                        aria-label="Cancel substitution"
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-hills-danger hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Cancel
                      </button>
                    ) : (
                      <span className="text-xs text-hills-muted">—</span>
                    ),
                },
              ])()}
              rows={visibleSubs}
              rowKey={(s) => s.id}
              defaultSort={{ key: 'dates', order: 'desc' }}
              clientPagination
              defaultPageSize={10}
            />
          )}
        </div>
      </div>
      ) : null}

      {/* Salary Adjustment Full-Screen Form */}
      <SlideOverDrawer
        open={Boolean(adjustRow)}
        onClose={() => setAdjustRow(null)}
        title={adjustRow ? `Adjust Salary — ${adjustRow.fullName}` : 'Adjust Salary'}
        subtitle={
          adjustRow
            ? `${summary?.periodMonth ?? month} · Current payable: ${formatPaise(adjustRow.grossSalaryMinor)}`
            : undefined
        }
      >
        {adjustRow ? (
          <form onSubmit={handleSaveAdjustments} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="adj-payable-days" className="block text-sm font-medium text-hills-text">
                  Payable Days (0–31)
                </label>
                <input
                  id="adj-payable-days"
                  type="number"
                  min={0}
                  max={31}
                  required
                  value={adjPayableDays}
                  onChange={(e) => setAdjPayableDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="adj-working-days" className="block text-sm font-medium text-hills-text">
                  Month Working Days
                </label>
                <input
                  id="adj-working-days"
                  type="number"
                  min={1}
                  max={31}
                  required
                  value={adjWorkingDays}
                  onChange={(e) => setAdjWorkingDays(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="adj-bonus" className="block text-sm font-medium text-hills-text">
                Bonus / Incentive (₹)
              </label>
              <input
                id="adj-bonus"
                type="number"
                min={0}
                step="0.01"
                value={adjBonusRs}
                onChange={(e) => setAdjBonusRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="flex items-center justify-between gap-1">
                  <label htmlFor="adj-advance" className="block text-sm font-medium text-hills-text">
                    Advance Recovery (₹)
                  </label>
                  {(adjustRow.outstandingAdvanceMinor ?? 0) > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setAdjAdvanceRs(
                          ((adjustRow.outstandingAdvanceMinor ?? 0) / 100)
                            .toFixed(2)
                            .replace(/\.00$/, ''),
                        )
                      }
                      className="text-xs font-bold text-hills-green hover:underline"
                    >
                      Fill due ({formatPaise(adjustRow.outstandingAdvanceMinor ?? 0)})
                    </button>
                  ) : null}
                </div>
                <input
                  id="adj-advance"
                  type="number"
                  min={0}
                  step="0.01"
                  value={adjAdvanceRs}
                  onChange={(e) => setAdjAdvanceRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="adj-shortage" className="block text-sm font-medium text-hills-text">
                  Shortage Deduction (₹)
                </label>
                <input
                  id="adj-shortage"
                  type="number"
                  min={0}
                  step="0.01"
                  value={adjShortageRs}
                  onChange={(e) => setAdjShortageRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="adj-notes" className="block text-sm font-medium text-hills-text">
                Adjustment Note (optional)
              </label>
              <input
                id="adj-notes"
                type="text"
                value={adjNotes}
                onChange={(e) => setAdjNotes(e.target.value)}
                placeholder="e.g. Festival bonus / cash shortage deduction"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-hills-border pt-4">
              <button
                type="button"
                onClick={() => setAdjustRow(null)}
                className="rounded-xl border border-hills-border bg-white px-5 py-2.5 text-sm font-medium hover:bg-hills-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-xl bg-hills-green px-6 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busyAction ? 'Saving...' : 'Save Adjustments'}
              </button>
            </div>
          </form>
        ) : null}
      </SlideOverDrawer>

      {/* Edit Cash Note Full-Screen Form */}
      <SlideOverDrawer
        open={Boolean(editNoteTarget)}
        onClose={() => setEditNoteTarget(null)}
        title={editNoteTarget ? `Edit Cash Note — ${editNoteTarget.deliveryBoyName}` : 'Edit Cash Note'}
        subtitle={
          editNoteTarget
            ? `${editNoteTarget.entryDate} · ${editNoteTarget.entryTypeLabel} · ${editNoteTarget.amountFormatted}`
            : undefined
        }
      >
        {editNoteTarget ? (
          <form onSubmit={handleSaveEditedNote} className="space-y-5">
            <div>
              <label htmlFor="edit-cash-ref" className="block text-sm font-medium text-hills-text">
                Voucher / Reference # (optional)
              </label>
              <input
                id="edit-cash-ref"
                type="text"
                maxLength={100}
                value={editNoteRef}
                onChange={(e) => setEditNoteRef(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="edit-cash-note" className="block text-sm font-medium text-hills-text">
                Notes *
              </label>
              <textarea
                id="edit-cash-note"
                required
                minLength={2}
                maxLength={500}
                rows={4}
                value={editNoteText}
                onChange={(e) => setEditNoteText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-hills-border pt-4">
              <button
                type="button"
                onClick={() => setEditNoteTarget(null)}
                className="rounded-xl border border-hills-border bg-white px-5 py-2.5 text-sm font-medium hover:bg-hills-subtle"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-xl bg-hills-green px-6 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busyAction ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </form>
        ) : null}
      </SlideOverDrawer>

      <PartnerCashDrawer
        open={cashDrawerOpen}
        onClose={() => setCashDrawerOpen(false)}
        partners={cashDrawerPartners}
        defaultPartnerId={cashDrawerPartnerId}
        defaultEntryType={cashDrawerType}
        onSaved={() => loadAll()}
      />

      <ConfirmDialog
        open={Boolean(voidCashTarget)}
        onClose={() => setVoidCashTarget(null)}
        onConfirm={(reasonText) => void handleVoidCashEntry(reasonText)}
        title={`Cancel ${voidCashTarget?.amountFormatted ?? ''} Entry?`}
        description={
          voidCashTarget
            ? `This will cancel the ${voidCashTarget.entryTypeLabel.toLowerCase()} entry for ${voidCashTarget.deliveryBoyName} (${voidCashTarget.entryDate}) and recalculate their outstanding advance balance. The record stays visible in audit logs.`
            : ''
        }
        confirmLabel="Cancel Entry"
        tone="danger"
        requireReason
        reasonLabel="Reason for cancelling this cash entry"
        reasonPlaceholder="e.g. Entered wrong amount / duplicate entry"
        isSubmitting={busyAction}
      />

      <ConfirmDialog
        open={confirmLockOpen}
        onClose={() => setConfirmLockOpen(false)}
        onConfirm={() => void handleGenerate()}
        title={`Lock Salary Statements for ${month}?`}
        description="This generates or refreshes draft payroll statements for all unpaid partners so you can apply bonuses/deductions and mark salaries paid. Already paid statements remain untouched."
        confirmLabel="Lock Statements"
        tone="primary"
        isSubmitting={busyAction}
      />

      <ConfirmDialog
        open={Boolean(markPaidRow)}
        onClose={() => setMarkPaidRow(null)}
        onConfirm={(note) => void handleMarkPaid(note)}
        title={`Mark Salary Paid — ${markPaidRow?.fullName ?? ''}`}
        description={`Confirm payout of ${formatPaise(markPaidRow?.grossSalaryMinor ?? 0)} for ${month}. Add the payment reference (UPI/Bank UTR or Cash voucher) below.`}
        confirmLabel="Confirm Paid"
        tone="primary"
        requireReason
        reasonLabel="Payment reference / UTR or cash note"
        reasonPlaceholder="e.g. UPI Ref 412398765432 / Paid in cash"
        isSubmitting={busyAction}
      />

      <ConfirmDialog
        open={Boolean(cancelSubTarget)}
        onClose={() => setCancelSubTarget(null)}
        onConfirm={() => void handleCancelSub()}
        title="Cancel Leave Route Cover?"
        description={
          cancelSubTarget
            ? `Remove ${cancelSubTarget.substituteDeliveryBoyName} from covering ${cancelSubTarget.absentDeliveryBoyName}'s route (${cancelSubTarget.startDate} to ${cancelSubTarget.endDate})?`
            : ''
        }
        confirmLabel="Cancel Cover"
        tone="danger"
        isSubmitting={busyAction}
      />
    </div>
  );
}
