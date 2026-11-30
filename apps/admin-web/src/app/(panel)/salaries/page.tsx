'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CalendarClock, CheckCircle2, Plus, Trash2, Wallet } from 'lucide-react';
import { formatInrFromMinor as formatPaise, getTodayIst } from '@milkmania/shared';
import { deliveryBoysApi, salaryApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type {
  DeliveryBoyDto,
  LeaveSubstitutionDto,
  SalarySummaryResponseDto,
} from '@/lib/types';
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

  const handleCancelSub = async (id: string) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.cancelSubstitution(id);
      showToast('Leave cover cancelled.');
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
      showToast(`Monthly salary statements generated for ${month}.`);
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

  const handleMarkPaid = async (statementId: string, name: string) => {
    if (busyAction) return;
    setBusyAction(true);
    try {
      await salaryApi.markPaid(statementId, 'Paid via Admin panel');
      showToast(`Marked salary paid for ${name}.`);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Partner Salaries & Leave Route Cover
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Per-litre or percentage salary calculation with automatic credit when a substitute covers a leave route
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            aria-label="Salary month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleGenerate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <Wallet className="h-4 w-4" />
            Lock Month Statements
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} /> : null}

      {/* Monthly Salary Table */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-hills-text">
            Monthly Delivery Earnings ({summary?.periodMonth ?? month})
          </h2>
          {summary ? (
            <p className="text-sm font-semibold text-hills-green">
              Total: {summary.totalLitres} L · {formatPaise(summary.totalSalaryMinor)}
            </p>
          ) : null}
        </div>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : !summary || summary.items.length === 0 ? (
          <EmptyState
            title="No salary records yet"
            description="As delivery partners mark milk deliveries completed, their per-litre earnings calculate here automatically."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3">Rate Rule</th>
                  <th className="py-2.5 px-3 text-right">Own Litres</th>
                  <th className="py-2.5 px-3 text-right">Substitute Litres</th>
                  <th className="py-2.5 px-3 text-right">Gross Salary</th>
                  <th className="py-2.5 pl-3 text-right">Status</th>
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
                        : `${formatPaise(row.ratePerLitreMinor)} / litre`}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {(row.ownVolumeMl / 1000).toFixed(1)} L
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-hills-green font-medium">
                      {(row.substituteVolumeMl / 1000).toFixed(1)} L
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-bold text-hills-text">
                      {formatPaise(row.grossSalaryMinor)}
                    </td>
                    <td className="py-3 pl-3 text-right">
                      {row.statementStatus === 'PAID' ? (
                        <StatusBadge label="Paid" tone="green" />
                      ) : row.statementId ? (
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => void handleMarkPaid(row.statementId!, row.fullName)}
                          className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Mark Paid
                        </button>
                      ) : (
                        <StatusBadge label="Live Meter" tone="neutral" />
                      )}
                    </td>
                  </tr>
                ))}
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
          <h2 className="text-base font-semibold text-hills-text">
            Active Leave Substitutions ({subs.length})
          </h2>
          {subs.length === 0 ? (
            <EmptyState
              title="No active leave covers"
              description="All delivery partners are currently running their own regular routes."
            />
          ) : (
            <div className="space-y-3">
              {subs.map((s) => (
                <div
                  key={s.id}
                  className="flex items-start justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/40 p-3.5"
                >
                  <div>
                    <p className="text-sm font-semibold text-hills-text">
                      {s.substituteDeliveryBoyName} covering for {s.absentDeliveryBoyName}
                    </p>
                    <p className="text-xs text-hills-secondary">
                      {s.startDate} to {s.endDate}
                      {s.reason ? ` · ${s.reason}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleCancelSub(s.id)}
                    aria-label="Cancel substitution"
                    className="rounded-lg border border-red-200 bg-red-50 p-1.5 text-hills-danger hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
