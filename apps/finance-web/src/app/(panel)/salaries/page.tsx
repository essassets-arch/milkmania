'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, Pencil, Plus, RefreshCw, Search, Wallet } from 'lucide-react';
import {
  formatInrFromMinor,
  getIstMonthBounds,
  getTodayIst,
  rupeesToPaise,
} from '@milkmania/shared';
import { salaryApi } from '@/lib/finance-api';
import { useAuthority } from '@/lib/use-authority';
import { ApiClientError } from '@/lib/api-client';
import type {
  PartnerCashEntriesResponseDto,
  PartnerCashEntryDto,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  SalarySummaryResponseDto,
} from '@/lib/types';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function FinanceSalariesPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, syncIfAuthorityError } = useAuthority();
  const allowWriteSalary = canWrite('finance_salaries');
  const allowEditSalary = canEdit('finance_salaries');
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [summary, setSummary] = useState<SalarySummaryResponseDto | null>(null);
  const [cashData, setCashData] = useState<PartnerCashEntriesResponseDto | null>(null);
  const [cashSearch, setCashSearch] = useState('');
  const [cashTypeFilter, setCashTypeFilter] = useState<PartnerCashEntryType | ''>('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Give Cash / Repayment modal
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashPartnerId, setCashPartnerId] = useState('');
  const [cashType, setCashType] =
    useState<Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>>('ADVANCE');
  const [cashMode, setCashMode] =
    useState<Exclude<PartnerCashPaymentMode, 'SALARY_DEDUCTION'>>('CASH');
  const [cashAmountRs, setCashAmountRs] = useState('');
  const [cashDate, setCashDate] = useState(() => getTodayIst());
  const [cashRef, setCashRef] = useState('');
  const [cashNotes, setCashNotes] = useState('');

  // Edit Note modal
  const [editNoteTarget, setEditNoteTarget] = useState<PartnerCashEntryDto | null>(null);
  const [editNoteText, setEditNoteText] = useState('');
  const [editNoteRef, setEditNoteRef] = useState('');

  // Adjustment modal (Salaried payable days, Bonus, Advance recovery, Cash shortage)
  const [adjustTarget, setAdjustTarget] = useState<{
    statementId: string;
    fullName: string;
    outstandingAdvanceMinor: number;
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
        const [yStr, mStr] = month.split('-');
        const bounds = getIstMonthBounds(Number(yStr), Number(mStr));
        const [res, cashRes] = await Promise.all([
          salaryApi.getSummary(month, signal),
          salaryApi
            .listCashEntries(
              {
                entryType: cashTypeFilter || undefined,
                fromDate: bounds.startDate,
                toDate: bounds.endDate,
                search: cashSearch.trim() || undefined,
                limit: 50,
              },
              signal,
            )
            .catch(() => null),
        ]);
        setSummary(res);
        setCashData(cashRes);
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
    [month, cashTypeFilter, cashSearch],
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
      syncIfAuthorityError(err);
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
      syncIfAuthorityError(err);
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not mark salary paid.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCashEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!cashPartnerId) {
      showToast('Please select a delivery partner.', 'error');
      return;
    }
    let amountMinor = 0;
    try {
      amountMinor = rupeesToPaise(cashAmountRs.trim());
    } catch {
      showToast('Please enter a valid rupee amount.', 'error');
      return;
    }
    if (amountMinor <= 0) {
      showToast('Amount must be greater than ₹0.', 'error');
      return;
    }
    if (cashNotes.trim().length < 2) {
      showToast('Please add a clear note explaining this cash amount.', 'error');
      return;
    }
    setBusy(true);
    try {
      await salaryApi.createCashEntry({
        deliveryBoyId: cashPartnerId,
        entryType: cashType,
        paymentMode: cashMode,
        amountMinor,
        entryDate: cashDate,
        referenceNo: cashRef.trim() || undefined,
        notes: cashNotes.trim(),
      });
      showToast('Partner cash payout note saved.');
      setCashModalOpen(false);
      setCashAmountRs('');
      setCashRef('');
      setCashNotes('');
      await loadSummary();
    } catch (err) {
      syncIfAuthorityError(err);
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save cash entry.',
        'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEditedNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editNoteTarget || busy) return;
    if (editNoteText.trim().length < 2) {
      showToast('Please enter a note with at least 2 characters.', 'error');
      return;
    }
    setBusy(true);
    try {
      await salaryApi.updateCashEntryNote(editNoteTarget.id, {
        notes: editNoteText.trim(),
        referenceNo: editNoteRef.trim() || null,
      });
      showToast('Cash note updated.');
      setEditNoteTarget(null);
      await loadSummary();
    } catch (err) {
      syncIfAuthorityError(err);
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update note.',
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
      syncIfAuthorityError(err);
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
          {allowWriteSalary ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setCashPartnerId(summary?.items[0]?.deliveryBoyId ?? '');
                  setCashType('ADVANCE');
                  setCashMode('CASH');
                  setCashAmountRs('');
                  setCashDate(getTodayIst());
                  setCashRef('');
                  setCashNotes('');
                  setCashModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-brown px-3.5 py-2 text-sm font-semibold text-white hover:opacity-90"
              >
                <Banknote className="h-4 w-4" />
                Give Cash / Note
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
            </>
          ) : null}
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadSummary()} /> : null}

      {summary ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
          <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
            <p className="text-xs font-medium text-amber-900">Outstanding Advances</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-amber-950">
              {formatInrFromMinor(
                cashData?.summary.totalOutstandingAdvanceMinor ??
                  summary.totalOutstandingAdvanceMinor ??
                  0,
              )}
            </p>
            <p className="text-xs text-amber-800">Recoverable across partners</p>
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
                      {(row.outstandingAdvanceMinor ?? 0) > 0 ? (
                        <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 tabular-nums">
                          Advance due: {formatInrFromMinor(row.outstandingAdvanceMinor ?? 0)}
                        </span>
                      ) : null}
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
                        allowEditSalary ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setAdjustTarget({
                                  statementId: row.statementId!,
                                  fullName: row.fullName,
                                  outstandingAdvanceMinor: row.outstandingAdvanceMinor ?? 0,
                                });
                                setAdjPayableDays(String(row.payableDays ?? 26));
                                setAdjWorkingDays(String(row.workingDays ?? 26));
                                setAdjBonusRs(
                                  ((row.bonusMinor ?? 0) / 100).toFixed(2).replace(/\.00$/, ''),
                                );
                                setAdjAdvanceRs(
                                  ((row.advanceRecoveryMinor ?? 0) / 100)
                                    .toFixed(2)
                                    .replace(/\.00$/, ''),
                                );
                                setAdjShortageRs(
                                  ((row.shortageDeductionMinor ?? 0) / 100)
                                    .toFixed(2)
                                    .replace(/\.00$/, ''),
                                );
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
                          <StatusBadge label="View Only" tone="neutral" />
                        )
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

      {/* Partner Cash Payouts, Advances & Notes Ledger */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-hills-text">
              Partner Cash Payouts, Advances &amp; Notes ({month})
            </h2>
            <p className="text-xs text-hills-secondary">
              Synced cash handouts, advances, and repayment notes recorded by Super Admin &amp; Finance
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-hills-muted" />
              <input
                type="text"
                value={cashSearch}
                onChange={(e) => setCashSearch(e.target.value)}
                placeholder="Search notes or partner..."
                className="rounded-xl border border-hills-border bg-white py-1.5 pl-8 pr-3 text-xs"
              />
            </div>
            <select
              aria-label="Filter partner cash by type"
              value={cashTypeFilter}
              onChange={(e) => setCashTypeFilter(e.target.value as PartnerCashEntryType | '')}
              className="rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs"
            >
              <option value="">All types</option>
              <option value="ADVANCE">Salary Advance</option>
              <option value="CHANGE_FLOAT">Change Float</option>
              <option value="EXPENSE_ALLOWANCE">Fuel / Expense Cash</option>
              <option value="BONUS_HANDOUT">Bonus Handout</option>
              <option value="REPAYMENT">Advance Repaid</option>
              <option value="SALARY_DEDUCTION">Salary Deduction</option>
            </select>
            {allowWriteSalary ? (
              <button
                type="button"
                onClick={() => {
                  setCashPartnerId(summary?.items[0]?.deliveryBoyId ?? '');
                  setCashType('ADVANCE');
                  setCashMode('CASH');
                  setCashAmountRs('');
                  setCashDate(getTodayIst());
                  setCashRef('');
                  setCashNotes('');
                  setCashModalOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Cash Note
              </button>
            ) : null}
          </div>
        </div>

        {!cashData || cashData.items.length === 0 ? (
          <EmptyState
            title="No partner cash notes for this month"
            description="Cash handouts, salary advances, and repayments recorded by Super Admin or Finance appear here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-hills-border text-[11px] uppercase tracking-wider text-hills-muted">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3">Partner</th>
                  <th className="py-2 px-3">Type &amp; Mode</th>
                  <th className="py-2 px-3 text-right">Amount</th>
                  <th className="py-2 px-3">Notes</th>
                  <th className="py-2 px-3">Recorded By</th>
                  <th className="py-2 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {cashData.items.map((entry) => {
                  const isReduction =
                    entry.entryType === 'REPAYMENT' ||
                    entry.entryType === 'SALARY_DEDUCTION';
                  return (
                    <tr key={entry.id} className="hover:bg-hills-canvas/40">
                      <td className="py-2.5 pr-3 whitespace-nowrap font-medium text-hills-text">
                        {entry.entryDate}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-semibold text-hills-text">{entry.deliveryBoyName}</p>
                        <p className="text-[11px] text-hills-muted">{entry.deliveryBoyPhone}</p>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusBadge
                          label={entry.entryTypeLabel}
                          tone={isReduction ? 'green' : entry.isRecoverable ? 'amber' : 'blue'}
                        />
                        <p className="mt-0.5 text-[11px] text-hills-muted">
                          {entry.paymentModeLabel}
                          {entry.referenceNo ? ` · Ref: ${entry.referenceNo}` : ''}
                        </p>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right font-bold tabular-nums whitespace-nowrap ${
                          isReduction ? 'text-hills-green' : 'text-hills-text'
                        }`}
                      >
                        {isReduction ? '−' : '+'}
                        {entry.amountFormatted}
                      </td>
                      <td className="py-2.5 px-3 max-w-xs text-xs text-hills-text whitespace-pre-wrap">
                        {entry.notes}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-hills-secondary whitespace-nowrap">
                        {entry.recordedByName}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        {allowEditSalary ? (
                        <button
                          type="button"
                          onClick={() => {
                            setEditNoteTarget(entry);
                            setEditNoteText(entry.notes);
                            setEditNoteRef(entry.referenceNo ?? '');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2 py-1 text-[11px] font-semibold text-hills-text hover:bg-hills-subtle"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit Note
                        </button>
                        ) : (
                          <span className="text-xs text-hills-muted">—</span>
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

      {/* Give Cash / Repayment Modal */}
      {cashModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-hills-text/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveCashEntry}
            className="w-full max-w-md rounded-2xl border border-hills-border bg-white p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-hills-text">
                Record Partner Cash Payout / Note
              </h3>
              <p className="text-xs text-hills-secondary">
                Log cash advance, fuel/expense cash, bonus, or partner advance repayment.
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium">Delivery Partner *</label>
              <select
                required
                value={cashPartnerId}
                onChange={(e) => setCashPartnerId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="">Select partner...</option>
                {(summary?.items ?? []).map((p) => (
                  <option key={p.deliveryBoyId} value={p.deliveryBoyId}>
                    {p.fullName}
                    {(p.outstandingAdvanceMinor ?? 0) > 0
                      ? ` (Advance due: ${formatInrFromMinor(p.outstandingAdvanceMinor ?? 0)})`
                      : ''}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium">Type *</label>
                <select
                  value={cashType}
                  onChange={(e) =>
                    setCashType(
                      e.target.value as Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>,
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="ADVANCE">Salary Advance</option>
                  <option value="CHANGE_FLOAT">Change Float</option>
                  <option value="EXPENSE_ALLOWANCE">Fuel / Expense Cash</option>
                  <option value="BONUS_HANDOUT">Bonus Handout</option>
                  <option value="REPAYMENT">Advance Repaid</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Payment Mode</label>
                <select
                  value={cashMode}
                  onChange={(e) =>
                    setCashMode(
                      e.target.value as Exclude<PartnerCashPaymentMode, 'SALARY_DEDUCTION'>,
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="CASH">Cash</option>
                  <option value="UPI">UPI</option>
                  <option value="BANK_TRANSFER">Bank Transfer</option>
                </select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium">Amount (₹) *</label>
                <input
                  type="text"
                  inputMode="decimal"
                  required
                  value={cashAmountRs}
                  onChange={(e) => setCashAmountRs(e.target.value)}
                  placeholder="e.g. 1500"
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm font-semibold"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Date *</label>
                <input
                  type="date"
                  required
                  value={cashDate}
                  onChange={(e) => setCashDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium">Reference / Voucher # (optional)</label>
              <input
                type="text"
                maxLength={100}
                value={cashRef}
                onChange={(e) => setCashRef(e.target.value)}
                placeholder="e.g. Cash slip #14"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Notes *</label>
              <textarea
                required
                minLength={2}
                maxLength={500}
                rows={3}
                value={cashNotes}
                onChange={(e) => setCashNotes(e.target.value)}
                placeholder="Reason for giving cash or repayment details..."
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setCashModalOpen(false)}
                className="rounded-xl border border-hills-border px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Cash Note'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {/* Edit Note Modal */}
      {editNoteTarget ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-hills-text/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveEditedNote}
            className="w-full max-w-md rounded-2xl border border-hills-border bg-white p-6 shadow-2xl space-y-4"
          >
            <div>
              <h3 className="text-lg font-bold text-hills-text">
                Edit Cash Note — {editNoteTarget.deliveryBoyName}
              </h3>
              <p className="text-xs text-hills-secondary">
                {editNoteTarget.entryDate} · {editNoteTarget.entryTypeLabel} ·{' '}
                {editNoteTarget.amountFormatted}
              </p>
            </div>
            <div>
              <label className="block text-xs font-medium">Reference # (optional)</label>
              <input
                type="text"
                maxLength={100}
                value={editNoteRef}
                onChange={(e) => setEditNoteRef(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium">Notes *</label>
              <textarea
                required
                minLength={2}
                maxLength={500}
                rows={3}
                value={editNoteText}
                onChange={(e) => setEditNoteText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditNoteTarget(null)}
                className="rounded-xl border border-hills-border px-4 py-2 text-sm font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Save Note'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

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
                <div className="flex items-center justify-between gap-1">
                  <label className="block text-xs font-medium">Advance (₹)</label>
                  {adjustTarget.outstandingAdvanceMinor > 0 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setAdjAdvanceRs(
                          (adjustTarget.outstandingAdvanceMinor / 100)
                            .toFixed(2)
                            .replace(/\.00$/, ''),
                        )
                      }
                      className="text-[10px] font-bold text-hills-green hover:underline"
                    >
                      Fill {formatInrFromMinor(adjustTarget.outstandingAdvanceMinor)}
                    </button>
                  ) : null}
                </div>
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
