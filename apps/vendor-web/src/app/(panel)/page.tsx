'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Clock, Lock, RefreshCw, Sparkles } from 'lucide-react';
import { getTodayIst, getTomorrowIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  vendorOpsApi,
  type CustomMilkDemandChange,
  type DemandBoyRow,
  type DemandDailyBreakdownRow,
  type VendorDemandResponse,
  type VendorReconciliationResponse,
} from '@/lib/vendor-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { DateRangeControl } from '@/components/ui/DateRangeControl';
import { NumberStepper } from '@/components/ui/NumberStepper';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function formatLitres(litres: number): string {
  return Number.isFinite(litres) ? litres.toFixed(1).replace(/\.0$/, '.0') : '0.0';
}

function formatMlToLitres(ml: number): string {
  const litres = ml / 1000;
  return Number.isInteger(litres) ? `${litres} L` : `${litres.toFixed(1)} L`;
}

function mlToLitresInput(ml: number): string {
  const litres = ml / 1000;
  return Number.isInteger(litres) ? String(litres) : litres.toFixed(2).replace(/0$/, '');
}

function VendorDispatchInner() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { canWrite, canEdit } = useAuthority();
  const allowSaveDispatch = canWrite('vendor_dispatch') || canEdit('vendor_dispatch');
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);

  const initialDate = useMemo(() => {
    const q = searchParams.get('date');
    return q && /^\d{4}-\d{2}-\d{2}$/.test(q) ? q : todayIst;
  }, [searchParams, todayIst]);

  const [fromDate, setFromDate] = useState(initialDate);
  const [toDate, setToDate] = useState(initialDate);

  useEffect(() => {
    const q = searchParams.get('date');
    if (q && /^\d{4}-\d{2}-\d{2}$/.test(q)) {
      setFromDate(q);
      setToDate(q);
    }
  }, [searchParams]);

  const isSingleDay = fromDate === toDate;

  const [demand, setDemand] = useState<VendorDemandResponse | null>(null);
  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [importLitres, setImportLitres] = useState('0');
  const [importPouches, setImportPouches] = useState('0');
  const [batchNotes, setBatchNotes] = useState('');
  const [allocLitreInputs, setAllocLitreInputs] = useState<Record<string, string>>({});
  const [allocPouchInputs, setAllocPouchInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (start: string, end: string) => {
    setLoading(true);
    setError(null);
    try {
      const single = start === end;
      const [d, r] = await Promise.all([
        single
          ? vendorOpsApi.getDemand({ date: start })
          : vendorOpsApi.getDemand({ fromDate: start, toDate: end }),
        single
          ? vendorOpsApi.getReconciliation({ date: start })
          : vendorOpsApi.getReconciliation({ fromDate: start, toDate: end }),
      ]);
      setDemand(d);
      setRecon(r);

      if (single) {
        const batch = r.batches[0];
        if (batch) {
          setImportPouches(String(batch.totalImportedPouches));
          setImportLitres(mlToLitresInput(batch.totalImportedVolumeMl));
          setBatchNotes(batch.notes ?? '');
        } else {
          setImportPouches(String(d.totalPouches));
          setImportLitres(mlToLitresInput(d.totalVolumeMl));
          setBatchNotes('');
        }

        const nextLitres: Record<string, string> = {};
        const nextPouches: Record<string, string> = {};
        for (const b of d.deliveryBoys) {
          const existing = r.boySheets.find((s) => s.deliveryBoyId === b.deliveryBoyId);
          if (existing) {
            const existingMl = existing.allocatedVolumeMl ?? existing.allocatedPouches * 1000;
            nextLitres[b.deliveryBoyId] = mlToLitresInput(existingMl);
            nextPouches[b.deliveryBoyId] = String(existing.allocatedPouches);
          } else {
            nextLitres[b.deliveryBoyId] = mlToLitresInput(b.requiredVolumeMl);
            nextPouches[b.deliveryBoyId] = String(b.requiredPouches);
          }
        }
        setAllocLitreInputs(nextLitres);
        setAllocPouchInputs(nextPouches);
      }
    } catch (err) {
      setError(
        err instanceof ApiClientError ? err.userMessage : 'Could not load dispatch data.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(fromDate, toDate);
  }, [fromDate, toDate, loadData]);

  const handleSaveBatchAndDispatch = async () => {
    if (!isSingleDay || saving) return;
    setSaving(true);
    setError(null);
    try {
      const totalImportedPouches = Math.max(0, Math.trunc(Number(importPouches) || 0));
      const totalImportedVolumeMl = Math.max(
        0,
        Math.round((Number(importLitres) || 0) * 1000),
      );
      const savedBatch = await vendorOpsApi.upsertBatch({
        supplyDate: fromDate,
        totalImportedPouches,
        totalImportedVolumeMl,
        notes: batchNotes || undefined,
      });

      const allocations = (demand?.deliveryBoys ?? []).map((b) => ({
        deliveryBoyId: b.deliveryBoyId,
        allocatedPouches: Math.max(
          0,
          Math.trunc(Number(allocPouchInputs[b.deliveryBoyId]) || 0),
        ),
        allocatedVolumeMl: Math.max(
          0,
          Math.round((Number(allocLitreInputs[b.deliveryBoyId]) || 0) * 1000),
        ),
      }));

      await vendorOpsApi.setAllocations(savedBatch.id, allocations);
      showToast('Bulk milk batch and delivery partner dispatch saved.');
      await loadData(fromDate, toDate);
    } catch (err) {
      const msg = err instanceof ApiClientError ? err.userMessage : 'Could not save dispatch.';
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  const totalAssignedLitres = Object.values(allocLitreInputs).reduce(
    (s, v) => s + Math.max(0, Number(v) || 0),
    0,
  );
  const totalAssignedPouches = Object.values(allocPouchInputs).reduce(
    (s, v) => s + Math.max(0, Math.trunc(Number(v) || 0)),
    0,
  );
  const importedLitresNum = Math.max(0, Number(importLitres) || 0);
  const importedPouchesNum = Math.max(0, Math.trunc(Number(importPouches) || 0));
  const exceedsBatch =
    isSingleDay &&
    (totalAssignedLitres > importedLitresNum + 0.001 ||
      totalAssignedPouches > importedPouchesNum);

  const customChanges = demand?.customDemandChanges ?? [];
  const totalPouchBreakdown = demand?.pouchBreakdown ?? [];
  const extraCount = demand?.extraRequestCount ?? 0;
  const extraVolumeMl = demand?.extraVolumeMl ?? 0;
  const baselineLitres = demand?.baselineLitres ?? 0;
  const deltaLitres = demand?.deltaLitres ?? 0;

  const periodLabel = isSingleDay
    ? fromDate === tomorrowIst
      ? 'Tomorrow'
      : fromDate === todayIst
        ? 'Today'
        : fromDate
    : `${fromDate} to ${toDate}`;

  const partnerColumns: TableColumn<DemandBoyRow>[] = [
    {
      key: 'partner',
      header: 'Delivery Partner',
      sortValue: (b) => b.fullName,
      render: (b) => (
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-hills-text">{b.fullName}</span>
            {b.coveringForAbsentBoy ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                Cover route
              </span>
            ) : null}
            {(b.extraRequestCount ?? 0) > 0 ? (
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                +{formatMlToLitres(b.extraVolumeMl ?? 0)} Extra
              </span>
            ) : null}
          </div>
          <p className="text-xs text-hills-muted">
            {b.phone}
            {b.employeeCode ? ` · ${b.employeeCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'stops',
      header: 'Active Stops',
      align: 'right',
      sortValue: (b) => b.activeCustomerCount,
      render: (b) => (
        <span className="font-medium tabular-nums text-hills-secondary">
          {b.activeCustomerCount}
        </span>
      ),
    },
    {
      key: 'demand',
      header: 'Customer Demand',
      sortValue: (b) => b.requiredVolumeMl,
      render: (b) => (
        <div>
          <p className="font-semibold text-hills-green tabular-nums">
            {(b.requiredVolumeMl / 1000).toFixed(1)} L · {b.requiredPouches}{' '}
            {b.requiredPouches === 1 ? 'pouch' : 'pouches'}
          </p>
          {b.pouchBreakdown && b.pouchBreakdown.length > 0 ? (
            <div className="mt-1 flex flex-wrap gap-1">
              {b.pouchBreakdown.map((pb) => (
                <span
                  key={`${b.deliveryBoyId}-${pb.pouchName}`}
                  className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-hills-green"
                >
                  {pb.quantity}× {pb.pouchName}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ),
    },
    ...(isSingleDay
      ? ([
          {
            key: 'assignedLitres',
            header: 'Assigned Litres (L)',
            sortValue: (b: DemandBoyRow) => Number(allocLitreInputs[b.deliveryBoyId]) || 0,
            render: (b: DemandBoyRow) => (
              <NumberStepper
                compact
                step={0.5}
                min={0}
                suffix="L"
                ariaLabel={`Assigned litres for ${b.fullName}`}
                value={allocLitreInputs[b.deliveryBoyId] ?? '0'}
                onChange={(val) =>
                  setAllocLitreInputs((prev) => ({ ...prev, [b.deliveryBoyId]: val }))
                }
              />
            ),
          },
          {
            key: 'assignedPouches',
            header: 'Assigned Pouches',
            sortValue: (b: DemandBoyRow) => Number(allocPouchInputs[b.deliveryBoyId]) || 0,
            render: (b: DemandBoyRow) => (
              <NumberStepper
                compact
                step={1}
                min={0}
                suffix="pcs"
                ariaLabel={`Assigned pouches for ${b.fullName}`}
                value={allocPouchInputs[b.deliveryBoyId] ?? '0'}
                onChange={(val) =>
                  setAllocPouchInputs((prev) => ({ ...prev, [b.deliveryBoyId]: val }))
                }
              />
            ),
          },
        ] as TableColumn<DemandBoyRow>[])
      : []),
  ];

  const customChangeColumns: TableColumn<CustomMilkDemandChange>[] = [
    ...(isSingleDay
      ? []
      : ([
          {
            key: 'date',
            header: 'Date',
            sortValue: (item: CustomMilkDemandChange) => item.date ?? '',
            render: (item: CustomMilkDemandChange) => (
              <span className="font-semibold tabular-nums text-hills-text">
                {item.date ?? fromDate}
              </span>
            ),
          },
        ] as TableColumn<CustomMilkDemandChange>[])),
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (item) => item.fullName,
      render: (item) => (
        <div>
          <p className="font-semibold text-hills-text">{item.fullName}</p>
          <p className="text-xs text-hills-secondary">
            <a href={`tel:${item.phone}`} className="hover:underline">
              {item.phone}
            </a>
            {item.pincode ? ` · ${item.pincode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'partner',
      header: 'Area & Partner',
      sortValue: (item) => item.deliveryBoyName ?? null,
      render: (item) => (
        <div>
          <p className="font-medium text-hills-text">
            {item.deliveryBoyName ?? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                Unassigned
              </span>
            )}
          </p>
          {item.zoneName ? (
            <p className="text-xs text-hills-muted">{item.zoneName}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'requested',
      header: 'Regular → Requested',
      sortValue: (item) => item.requestedVolumeMl,
      render: (item) => {
        const isExtra = item.changeType === 'EXTRA';
        const isSkipped = item.changeType === 'SKIPPED';
        return (
          <div className="whitespace-nowrap text-xs">
            <span className="text-hills-secondary">
              {formatMlToLitres(item.baselineVolumeMl)}
            </span>
            <span className="mx-1.5 text-hills-muted">→</span>
            <span className="font-bold text-hills-text">
              {formatMlToLitres(item.requestedVolumeMl)}
            </span>
            <span
              className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                isExtra
                  ? 'bg-sky-100 text-sky-800'
                  : isSkipped
                    ? 'bg-stone-200 text-stone-700'
                    : 'bg-amber-100 text-amber-800'
              }`}
            >
              {isExtra
                ? `+${formatMlToLitres(item.deltaVolumeMl)} Extra`
                : isSkipped
                  ? 'Skipped'
                  : formatMlToLitres(item.deltaVolumeMl)}
            </span>
          </div>
        );
      },
    },
    {
      key: 'pouches',
      header: 'Pouches',
      sortValue: (item) => item.requestedPouches,
      render: (item) => (
        <div className="flex flex-wrap gap-1">
          {item.pouchBreakdown.length > 0 ? (
            item.pouchBreakdown.map((pb) => (
              <span
                key={`${item.customerId}-${item.date ?? ''}-${pb.pouchName}`}
                className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-hills-green"
              >
                {pb.quantity}× {pb.pouchName}
              </span>
            ))
          ) : (
            <span className="text-xs text-hills-muted">0 pouches</span>
          )}
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Est. Value',
      align: 'right',
      sortValue: (item) => item.estimatedAmountMinor,
      render: (item) => (
        <span className="font-bold tabular-nums text-hills-text">
          {item.estimatedAmountFormatted}
        </span>
      ),
    },
  ];

  const dailyRangeColumns: TableColumn<DemandDailyBreakdownRow>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (r) => r.date,
      render: (r) => <span className="font-semibold tabular-nums text-hills-text">{r.date}</span>,
    },
    {
      key: 'customers',
      header: 'Active Customers',
      align: 'right',
      sortValue: (r) => r.activeCustomerCount,
      render: (r) => <span className="tabular-nums">{r.activeCustomerCount}</span>,
    },
    {
      key: 'paused',
      header: 'Paused / Leave',
      align: 'right',
      sortValue: (r) => r.pausedCount,
      render: (r) => <span className="tabular-nums text-hills-secondary">{r.pausedCount}</span>,
    },
    {
      key: 'pouches',
      header: 'Total Pouches',
      align: 'right',
      sortValue: (r) => r.totalPouches,
      render: (r) => <span className="font-semibold tabular-nums">{r.totalPouches}</span>,
    },
    {
      key: 'litres',
      header: 'Total Milk (L)',
      align: 'right',
      sortValue: (r) => r.totalVolumeMl,
      render: (r) => (
        <span className="font-bold tabular-nums text-hills-green">
          {formatLitres(r.totalLitres)} L
        </span>
      ),
    },
    {
      key: 'extra',
      header: 'Extra / Bulk',
      align: 'right',
      sortValue: (r) => r.extraVolumeMl,
      render: (r) =>
        r.extraRequestCount > 0 ? (
          <span className="font-semibold text-sky-700 tabular-nums">
            +{formatMlToLitres(r.extraVolumeMl)} ({r.extraRequestCount})
          </span>
        ) : (
          <span className="text-xs text-hills-muted">—</span>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={() => {
            setFromDate(r.date);
            setToDate(r.date);
          }}
          className="rounded-lg border border-hills-border bg-white px-2.5 py-1 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
        >
          Open Day
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-hills-text">Daily Milk Import &amp; Dispatch</h1>
            {isSingleDay && demand?.cutoff ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  demand.cutoff.isLockedForDate
                    ? 'bg-stone-200 text-stone-800'
                    : 'bg-sky-100 text-sky-900'
                }`}
              >
                {demand.cutoff.isLockedForDate ? (
                  <>
                    <Lock className="h-3 w-3" />
                    Finalized for dispatch
                  </>
                ) : (
                  <>
                    <Clock className="h-3 w-3" />
                    Live · Open until {demand.cutoff.cutoffLabel}
                  </>
                )}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Review regular &amp; bulk customer demand for any day or date range, adjust quantities with + / − steppers, and dispatch to delivery partners.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DateRangeControl
            fromDate={fromDate}
            toDate={toDate}
            onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
              setFromDate(nextFrom);
              setToDate(nextTo);
            }}
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(fromDate, toDate)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error ? <ErrorBanner message={error} onRetry={() => void loadData(fromDate, toDate)} /> : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">
            Customer Demand ({periodLabel})
          </p>
          <p className="mt-1 text-2xl font-bold text-hills-green tabular-nums">
            {formatLitres(demand?.totalLitres ?? 0)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {demand?.totalPouches ?? 0} pouches · Regular {formatLitres(baselineLitres)} L
            {deltaLitres !== 0 ? (
              <span
                className={`ml-1 font-bold ${
                  deltaLitres > 0 ? 'text-sky-700' : 'text-amber-700'
                }`}
              >
                ({deltaLitres > 0 ? '+' : ''}
                {formatLitres(deltaLitres)} L)
              </span>
            ) : null}
          </p>
        </div>

        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Extra / Bulk Requests</p>
          <p className="mt-1 text-2xl font-bold text-sky-700 tabular-nums">
            {extraCount > 0 ? `+${formatMlToLitres(extraVolumeMl)}` : '0 L'}
          </p>
          <p className="text-xs text-hills-secondary">
            {extraCount} {extraCount === 1 ? 'extra request' : 'extra requests'} ·{' '}
            {demand?.pausedCount ?? 0} paused
          </p>
        </div>

        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">
            {isSingleDay ? 'Imported Batch' : 'Total Imported in Range'}
          </p>
          <p className="mt-1 text-2xl font-bold text-hills-text tabular-nums">
            {isSingleDay
              ? `${formatLitres(importedLitresNum)} L`
              : `${formatLitres(recon?.totals.totalImportedLitres ?? 0)} L`}
          </p>
          <p className="text-xs text-hills-secondary">
            {isSingleDay
              ? `${importedPouchesNum} pouches · ${recon?.batches[0] ? 'Saved' : 'Draft (auto-matched)'}`
              : `${recon?.totals.totalImportedPouches ?? 0} pouches across ${recon?.batches.length ?? 0} batches`}
          </p>
        </div>

        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">
            {isSingleDay ? 'Assigned to Partners' : 'Total Dispatched in Range'}
          </p>
          <p className="mt-1 text-2xl font-bold text-hills-text tabular-nums">
            {isSingleDay
              ? `${formatLitres(totalAssignedLitres)} L`
              : `${formatLitres(recon?.totals.allocatedLitres ?? 0)} L`}
          </p>
          <p className="text-xs text-hills-secondary">
            {isSingleDay
              ? `${totalAssignedPouches} pouches assigned`
              : `${recon?.totals.allocatedPouches ?? 0} pouches · ${recon?.totals.deliveredPouches ?? 0} delivered`}
          </p>
        </div>
      </div>

      {/* Total Pouch-Wise Packing Strip */}
      {totalPouchBreakdown.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-hills-border bg-white px-4 py-3 text-xs">
          <span className="font-bold text-hills-text">
            Total Pouches to Pack ({periodLabel}):
          </span>
          {totalPouchBreakdown.map((pb) => (
            <span
              key={pb.milkPouchId ?? pb.pouchName}
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-hills-green"
            >
              <span>{pb.pouchName}</span>
              <span className="font-extrabold">× {pb.quantity}</span>
              <span className="text-hills-secondary">
                ({formatMlToLitres(pb.totalVolumeMl ?? pb.volumeMl * pb.quantity)})
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {/* Range Day-by-Day Table when viewing multi-day range */}
      {!isSingleDay && demand?.dailyBreakdown ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-hills-text">
              Day-by-Day Milk Demand ({demand.dayCount ?? demand.dailyBreakdown.length} Days)
            </h2>
            <span className="text-xs text-hills-secondary">
              Click &ldquo;Open Day&rdquo; on any date to record or edit that day&apos;s batch &amp; partner dispatch
            </span>
          </div>
          <DataTable
            columns={dailyRangeColumns}
            rows={demand.dailyBreakdown}
            rowKey={(r) => r.date}
            defaultSort={{ key: 'date', order: 'asc' }}
            clientPagination
            defaultPageSize={10}
          />
        </section>
      ) : null}

      {/* Bulk Milk Import & Partner Distribution */}
      <div className="rounded-2xl border border-hills-border bg-white p-5 sm:p-6 space-y-6">
        {isSingleDay ? (
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-bold text-hills-text">1. Total Bulk Milk Imported</h2>
              <button
                type="button"
                onClick={() => {
                  if (!demand) return;
                  setImportLitres(mlToLitresInput(demand.totalVolumeMl));
                  setImportPouches(String(demand.totalPouches));
                }}
                className="rounded-lg border border-hills-border px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
              >
                Match Live Demand ({formatLitres(demand?.totalLitres ?? 0)} L)
              </button>
            </div>

            <div className="mt-4 grid gap-4 md:grid-cols-3">
              <div>
                <label
                  htmlFor="import-litres"
                  className="mb-1 block text-sm font-medium text-hills-text"
                >
                  Total Imported Litres (L)
                </label>
                <NumberStepper
                  id="import-litres"
                  step={0.5}
                  min={0}
                  suffix="L"
                  ariaLabel="Total Imported Litres"
                  value={importLitres}
                  onChange={setImportLitres}
                />
              </div>
              <div>
                <label
                  htmlFor="import-pouches"
                  className="mb-1 block text-sm font-medium text-hills-text"
                >
                  Total Imported Pouches
                </label>
                <NumberStepper
                  id="import-pouches"
                  step={1}
                  min={0}
                  suffix="pcs"
                  ariaLabel="Total Imported Pouches"
                  value={importPouches}
                  onChange={setImportPouches}
                />
              </div>
              <div>
                <label
                  htmlFor="batch-notes"
                  className="mb-1 block text-sm font-medium text-hills-text"
                >
                  Batch Notes
                </label>
                <input
                  id="batch-notes"
                  type="text"
                  value={batchNotes}
                  onChange={(e) => setBatchNotes(e.target.value)}
                  placeholder="Morning tanker batch #1"
                  className="h-10 w-full rounded-lg border border-hills-border px-3.5 text-sm"
                />
              </div>
            </div>
          </div>
        ) : null}

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-hills-text">
                {isSingleDay
                  ? '2. Distribute to Delivery Partners'
                  : `Partner-Wise Demand Summary (${periodLabel})`}
              </h2>
              <p className="text-xs text-hills-secondary">
                {isSingleDay
                  ? 'Use the − / + buttons or type exact Litres (L) and Pouches for each partner'
                  : 'Combined scheduled demand per delivery partner across your selected date range'}
              </p>
            </div>
            {isSingleDay ? (
              <button
                type="button"
                onClick={() => {
                  const filledL: Record<string, string> = {};
                  const filledP: Record<string, string> = {};
                  for (const b of demand?.deliveryBoys ?? []) {
                    filledL[b.deliveryBoyId] = mlToLitresInput(b.requiredVolumeMl);
                    filledP[b.deliveryBoyId] = String(b.requiredPouches);
                  }
                  setAllocLitreInputs(filledL);
                  setAllocPouchInputs(filledP);
                }}
                className="rounded-lg border border-hills-border px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
              >
                Auto-fill from Demand
              </button>
            ) : null}
          </div>

          {loading && !demand ? (
            <TableSkeleton rows={4} cols={isSingleDay ? 5 : 3} />
          ) : !demand || demand.deliveryBoys.length === 0 ? (
            <EmptyState
              title="No active delivery partners found"
              description="Add delivery partners in the Delivery Partners section to assign daily milk routes."
            />
          ) : (
            <DataTable
              columns={partnerColumns}
              rows={demand.deliveryBoys}
              rowKey={(b) => b.deliveryBoyId}
              defaultSort={{ key: 'demand', order: 'desc' }}
              clientPagination
              defaultPageSize={25}
            />
          )}

          {isSingleDay ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/60 px-4 py-3">
              <div className="flex flex-wrap items-center gap-4 text-xs font-bold">
                <span className="text-hills-text">Total Assigned to Partners:</span>
                <span
                  className={
                    totalAssignedLitres > importedLitresNum + 0.001
                      ? 'text-hills-danger tabular-nums'
                      : 'text-hills-green tabular-nums'
                  }
                >
                  {formatLitres(totalAssignedLitres)} L / {formatLitres(importedLitresNum)} L
                </span>
                <span
                  className={
                    totalAssignedPouches > importedPouchesNum
                      ? 'text-hills-danger tabular-nums'
                      : 'text-hills-text tabular-nums'
                  }
                >
                  {totalAssignedPouches} / {importedPouchesNum} pcs
                </span>
              </div>

              {allowSaveDispatch ? (
                <button
                  type="button"
                  disabled={saving || exceedsBatch}
                  onClick={handleSaveBatchAndDispatch}
                  className="rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Batch & Dispatch'}
                </button>
              ) : (
                <span className="rounded-lg bg-amber-100 px-3 py-1.5 text-xs font-semibold text-amber-900">
                  View Only
                </span>
              )}
            </div>
          ) : null}

          {exceedsBatch ? (
            <p className="text-xs font-semibold text-hills-danger">
              Assigned litres or pouches exceed the Total Bulk Milk Imported batch. Increase the imported batch above to save.
            </p>
          ) : null}
        </div>
      </div>

      {/* Extra / Bulk Milk & Custom Schedule Changes Table */}
      {customChanges.length > 0 ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-sky-700" />
              <h2 className="text-base font-bold text-hills-text">
                Extra / Bulk Milk &amp; Custom Requests ({customChanges.length})
              </h2>
            </div>
            {extraVolumeMl > 0 ? (
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900">
                +{formatMlToLitres(extraVolumeMl)} extra milk requested
              </span>
            ) : null}
          </div>
          <DataTable
            columns={customChangeColumns}
            rows={customChanges}
            rowKey={(item) => `${item.date ?? fromDate}_${item.customerId}`}
            defaultSort={{ key: 'requested', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        </section>
      ) : null}
    </div>
  );
}

export default function VendorDispatchPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={5} />}>
      <VendorDispatchInner />
    </Suspense>
  );
}
