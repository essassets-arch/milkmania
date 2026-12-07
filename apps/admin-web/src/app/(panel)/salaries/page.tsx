'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  Download,
  Plus,
  SlidersHorizontal,
  Trash2,
  Wallet,
} from 'lucide-react';
import {
  formatInrFromMinor as formatPaise,
  getTodayIst,
  rupeesToPaise,
} from '@milkmania/shared';
import { deliveryBoysApi, salaryApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { downloadCsv } from '@/lib/csv';
import type {
  DeliveryBoyDto,
  LeaveSubstitutionDto,
  SalarySummaryResponseDto,
  SalarySummaryRowDto,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function SalariesPage() {
  const { showToast } = useToast();
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [summary, setSummary] = useState<SalarySummaryResponseDto | null>(null);
  const [subs, setSubs] = useState<LeaveSubstitutionDto[]>([]);
  const [boys, setBoys] = useState<DeliveryBoyDto[]>([]);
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
        const [salRes, subRes, boyRes] = await Promise.all([
          salaryApi.getSummary(month, signal),
          salaryApi.listSubstitutions(signal),
          deliveryBoysApi.list({ limit: 100, isActive: 'true' }, signal),
        ]);
        setSummary(salRes);
        setSubs(subRes.items);
        setBoys(boyRes.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError ? err.userMessage : 'Could not load partner salaries.',
        );
      } finally {
        setLoading(false);
      }
    },
    [month],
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Partner Salaries & Leave Route Cover
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Monthly payroll for fixed-salary and per-litre partners, with adjustments and leave route substitutions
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
            onClick={handleExportCsv}
            disabled={!summary || summary.items.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
          <button
            type="button"
            disabled={busyAction || allPaid}
            onClick={() => setConfirmLockOpen(true)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold disabled:cursor-not-allowed ${
              allPaid
                ? 'border border-emerald-200 bg-hills-green-soft text-hills-green'
                : 'bg-hills-green text-white hover:bg-hills-green-hover disabled:opacity-60'
            }`}
          >
            {allPaid ? <CheckCircle2 className="h-4 w-4" /> : <Wallet className="h-4 w-4" />}
            {allPaid
              ? 'All Salaries Paid'
              : allLocked
                ? 'Sync Month Lock'
                : 'Lock Month Statements'}
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} /> : null}

      {/* Payroll KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">Partners</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
            {summary?.items.length ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">Total Litres</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
            {summary?.totalLitres ?? 0} L
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">Total Payable</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
            {formatPaise(summary?.totalSalaryMinor ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs font-medium uppercase tracking-wide text-hills-muted">Paid Out</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
            {paidCount} / {summary?.items.length ?? 0}
          </p>
        </div>
      </div>

      {/* Monthly Salary Table */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-hills-text">
              Monthly Delivery Payroll ({summary?.periodMonth ?? month})
            </h2>
            <p className={`text-xs ${allPaid ? 'font-medium text-hills-green' : 'text-hills-muted'}`}>
              {allPaid
                ? `All ${paidCount} partner salaries for ${summary?.periodMonth ?? month} are locked and marked paid.`
                : allLocked
                  ? `Statements are locked for ${summary?.periodMonth ?? month} — use Adjust or Mark Paid on any row below.`
                  : 'Click "Lock Month Statements" first to add bonuses, deductions, attendance days, or mark salaries paid.'}
            </p>
          </div>
          {summary ? (
            <p className="text-sm font-semibold text-hills-green">
              Total: {summary.totalLitres} L · {formatPaise(summary.totalSalaryMinor)}
            </p>
          ) : null}
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={7} />
        ) : !summary || summary.items.length === 0 ? (
          <EmptyState
            title="No salary records yet"
            description="As delivery partners mark milk deliveries completed, their monthly earnings calculate here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3">Pay Rule</th>
                  <th className="py-2.5 px-3 text-right">Own Litres</th>
                  <th className="py-2.5 px-3 text-right">Cover Litres</th>
                  <th className="py-2.5 px-3">Adjustments</th>
                  <th className="py-2.5 px-3 text-right">Net Payable</th>
                  <th className="py-2.5 pl-3 text-right">Status & Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {summary.items.map((row) => {
                  const hasAdj =
                    (row.bonusMinor ?? 0) > 0 ||
                    (row.advanceRecoveryMinor ?? 0) > 0 ||
                    (row.shortageDeductionMinor ?? 0) > 0 ||
                    row.payPlanType === 'SALARIED';
                  return (
                    <tr key={row.deliveryBoyId} className="hover:bg-hills-canvas/40">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-hills-text">{row.fullName}</p>
                        <p className="text-xs text-hills-muted">{row.phone}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-hills-secondary">
                        {row.payPlanType === 'SALARIED' ? (
                          <span className="font-medium text-hills-text">
                            Salaried · {formatPaise(row.baseSalaryMinor ?? 0)}/mo
                          </span>
                        ) : row.salaryMode === 'PERCENTAGE' ? (
                          `${(row.commissionBps / 100).toFixed(1)}% of sales`
                        ) : (
                          `${formatPaise(row.ratePerLitreMinor)} / litre`
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        {(row.ownVolumeMl / 1000).toFixed(1)} L
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-medium text-hills-green">
                        {(row.substituteVolumeMl / 1000).toFixed(1)} L
                      </td>
                      <td className="py-3 px-3 text-xs">
                        {hasAdj ? (
                          <div className="space-y-0.5 text-hills-secondary">
                            {row.payPlanType === 'SALARIED' ? (
                              <p>
                                Days: {row.payableDays ?? 26}/{row.workingDays ?? 26}
                              </p>
                            ) : null}
                            {(row.bonusMinor ?? 0) > 0 ? (
                              <p className="text-hills-green">
                                +{formatPaise(row.bonusMinor ?? 0)} bonus
                              </p>
                            ) : null}
                            {(row.advanceRecoveryMinor ?? 0) > 0 ? (
                              <p className="text-amber-700">
                                -{formatPaise(row.advanceRecoveryMinor ?? 0)} advance
                              </p>
                            ) : null}
                            {(row.shortageDeductionMinor ?? 0) > 0 ? (
                              <p className="text-hills-danger">
                                -{formatPaise(row.shortageDeductionMinor ?? 0)} shortage
                              </p>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-hills-muted">—</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums font-bold text-hills-text">
                        {formatPaise(row.grossSalaryMinor)}
                      </td>
                      <td className="py-3 pl-3 text-right">
                        {row.statementStatus === 'PAID' ? (
                          <StatusBadge label="Paid" tone="green" />
                        ) : row.statementId ? (
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => openAdjustModal(row)}
                              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                            >
                              <SlidersHorizontal className="h-3.5 w-3.5" />
                              Adjust
                            </button>
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => setMarkPaidRow(row)}
                              className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
                            >
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Mark Paid
                            </button>
                          </div>
                        ) : (
                          <StatusBadge label="Live Estimate" tone="neutral" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Leave Route Substitution */}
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
          <button
            type="submit"
            disabled={busyAction}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <Plus className="h-4 w-4" />
            Assign Route Cover
          </button>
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
            <div className="space-y-3">
              {visibleSubs.map((s) => {
                const isExpired = s.endDate < todayIst;
                return (
                  <div
                    key={s.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 ${
                      isExpired
                        ? 'border-hills-border/60 bg-hills-canvas/20 opacity-75'
                        : 'border-hills-border bg-hills-canvas/40'
                    }`}
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-hills-text">
                          {s.substituteDeliveryBoyName} covering for {s.absentDeliveryBoyName}
                        </p>
                        {isExpired ? <StatusBadge label="Ended" tone="neutral" /> : null}
                      </div>
                      <p className="text-xs text-hills-secondary">
                        {s.startDate} to {s.endDate}
                        {s.zoneName ? ` · ${s.zoneName}` : ''}
                        {s.reason ? ` · ${s.reason}` : ''}
                      </p>
                    </div>
                    {!isExpired ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => setCancelSubTarget(s)}
                        aria-label="Cancel substitution"
                        className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-hills-danger hover:bg-red-100"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Salary Adjustment Modal */}
      {adjustRow ? (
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
                Adjust Salary — {adjustRow.fullName}
              </h3>
              <p className="text-xs text-hills-secondary">
                {summary?.periodMonth ?? month} · Current payable:{' '}
                {formatPaise(adjustRow.grossSalaryMinor)}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-payable-days" className="block text-xs font-medium">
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
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="adj-working-days" className="block text-xs font-medium">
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
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="adj-bonus" className="block text-xs font-medium">
                Bonus / Incentive (₹)
              </label>
              <input
                id="adj-bonus"
                type="number"
                min={0}
                step="0.01"
                value={adjBonusRs}
                onChange={(e) => setAdjBonusRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="adj-advance" className="block text-xs font-medium">
                  Advance Recovery (₹)
                </label>
                <input
                  id="adj-advance"
                  type="number"
                  min={0}
                  step="0.01"
                  value={adjAdvanceRs}
                  onChange={(e) => setAdjAdvanceRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="adj-shortage" className="block text-xs font-medium">
                  Shortage Deduction (₹)
                </label>
                <input
                  id="adj-shortage"
                  type="number"
                  min={0}
                  step="0.01"
                  value={adjShortageRs}
                  onChange={(e) => setAdjShortageRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label htmlFor="adj-notes" className="block text-xs font-medium">
                Adjustment Note (optional)
              </label>
              <input
                id="adj-notes"
                type="text"
                value={adjNotes}
                onChange={(e) => setAdjNotes(e.target.value)}
                placeholder="e.g. Festival bonus / cash shortage deduction"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setAdjustRow(null)}
                className="rounded-xl border border-hills-border px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyAction}
                className="rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busyAction ? 'Saving...' : 'Save Adjustments'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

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
