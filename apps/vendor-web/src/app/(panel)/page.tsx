'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  Lock,
  Phone,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import { getTodayIst, getTomorrowIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  vendorOpsApi,
  type VendorDemandResponse,
  type VendorReconciliationResponse,
} from '@/lib/vendor-api';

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

export default function VendorDispatchPage() {
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);

  const [date, setDate] = useState(() => getTodayIst());
  const [demand, setDemand] = useState<VendorDemandResponse | null>(null);
  const [tomorrowPreview, setTomorrowPreview] = useState<VendorDemandResponse | null>(null);
  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [importLitres, setImportLitres] = useState('0');
  const [importPouches, setImportPouches] = useState('0');
  const [batchNotes, setBatchNotes] = useState('');
  const [allocLitreInputs, setAllocLitreInputs] = useState<Record<string, string>>({});
  const [allocPouchInputs, setAllocPouchInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(
    async (targetDate: string) => {
      setLoading(true);
      setError(null);
      try {
        const [d, r, tmw] = await Promise.all([
          vendorOpsApi.getDemand(targetDate),
          vendorOpsApi.getReconciliation(targetDate),
          targetDate === tomorrowIst
            ? Promise.resolve<VendorDemandResponse | null>(null)
            : vendorOpsApi.getDemand(tomorrowIst).catch(() => null),
        ]);
        setDemand(d);
        setRecon(r);
        setTomorrowPreview(targetDate === tomorrowIst ? d : tmw);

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
            const existingMl =
              existing.allocatedVolumeMl ?? existing.allocatedPouches * 1000;
            nextLitres[b.deliveryBoyId] = mlToLitresInput(existingMl);
            nextPouches[b.deliveryBoyId] = String(existing.allocatedPouches);
          } else {
            nextLitres[b.deliveryBoyId] = mlToLitresInput(b.requiredVolumeMl);
            nextPouches[b.deliveryBoyId] = String(b.requiredPouches);
          }
        }
        setAllocLitreInputs(nextLitres);
        setAllocPouchInputs(nextPouches);
      } catch (err) {
        setError(err instanceof ApiClientError ? err.userMessage : 'Could not load dispatch data.');
      } finally {
        setLoading(false);
      }
    },
    [tomorrowIst],
  );

  useEffect(() => {
    void loadData(date);
  }, [date, loadData]);

  const handleSaveBatchAndDispatch = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const totalImportedPouches = Math.max(0, Math.trunc(Number(importPouches) || 0));
      const totalImportedVolumeMl = Math.max(
        0,
        Math.round((Number(importLitres) || 0) * 1000),
      );
      const savedBatch = await vendorOpsApi.upsertBatch({
        supplyDate: date,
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
      setMessage('Bulk milk batch (Litres & Pouches) and delivery partner dispatch saved.');
      await loadData(date);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not save dispatch.');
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
    totalAssignedLitres > importedLitresNum + 0.001 ||
    totalAssignedPouches > importedPouchesNum;

  const customChanges = demand?.customDemandChanges ?? [];
  const unassigned = demand?.unassignedDemand;
  const totalPouchBreakdown = demand?.pouchBreakdown ?? [];
  const extraCount = demand?.extraRequestCount ?? 0;
  const extraVolumeMl = demand?.extraVolumeMl ?? 0;
  const baselineLitres = demand?.baselineLitres ?? 0;
  const deltaLitres = demand?.deltaLitres ?? 0;

  const tomorrowHasAlert =
    date !== tomorrowIst &&
    tomorrowPreview !== null &&
    ((tomorrowPreview.extraRequestCount ?? 0) > 0 ||
      (tomorrowPreview.unassignedDemand?.customerCount ?? 0) > 0 ||
      tomorrowPreview.totalVolumeMl > (demand?.totalVolumeMl ?? 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-hills-text">Daily Milk Import &amp; Dispatch</h1>
            {demand?.cutoff ? (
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
            Review regular + bulk/extra customer milk demand, enter total milk imported, and assign exact quantities to delivery partners.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Quick date switcher"
            className="inline-flex rounded-xl border border-hills-border bg-white p-1"
          >
            <button
              type="button"
              onClick={() => setDate(todayIst)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                date === todayIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDate(tomorrowIst)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                date === tomorrowIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              <span>Tomorrow</span>
              {(tomorrowPreview?.extraRequestCount ?? 0) > 0 ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    date === tomorrowIst
                      ? 'bg-white/20 text-white'
                      : 'bg-sky-100 text-sky-800'
                  }`}
                >
                  +{formatMlToLitres(tomorrowPreview?.extraVolumeMl ?? 0)}
                </span>
              ) : null}
            </button>
          </div>
          <input
            id="dispatch-date"
            aria-label="Dispatch date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-sm font-medium"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData(date)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {/* Tomorrow Bulk / Extra Milk Alert Banner when currently viewing Today */}
      {tomorrowHasAlert && tomorrowPreview ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
            <div>
              <p className="text-sm font-bold text-sky-950">
                Tomorrow ({tomorrowIst}) Milk Demand: {formatLitres(tomorrowPreview.totalLitres)} L (
                {tomorrowPreview.totalPouches} pouches)
                {(tomorrowPreview.extraRequestCount ?? 0) > 0
                  ? ` · +${formatMlToLitres(tomorrowPreview.extraVolumeMl ?? 0)} Extra / Bulk from ${tomorrowPreview.extraRequestCount} ${tomorrowPreview.extraRequestCount === 1 ? 'customer' : 'customers'}`
                  : ''}
              </p>
              <p className="text-xs text-sky-800">
                {(tomorrowPreview.unassignedDemand?.customerCount ?? 0) > 0
                  ? `${tomorrowPreview.unassignedDemand!.customerCount} customer (${formatLitres(tomorrowPreview.unassignedDemand!.requiredLitres)} L) also needs a delivery partner assigned in Super Admin.`
                  : 'Switch to Tomorrow to review customer bulk requests and prepare the morning tanker & pouch packing.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDate(tomorrowIst)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800"
          >
            Open Tomorrow&apos;s Dispatch
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">
            Customer Demand ({date === tomorrowIst ? 'Tomorrow' : date === todayIst ? 'Today' : date})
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
          <p className="text-xs font-medium text-hills-secondary">Imported Batch</p>
          <p className="mt-1 text-2xl font-bold text-hills-text tabular-nums">
            {formatLitres(importedLitresNum)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {importedPouchesNum} pouches · {recon?.batches[0] ? 'Saved' : 'Draft (auto-matched)'}
          </p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Assigned to Partners</p>
          <p className="mt-1 text-2xl font-bold text-hills-text tabular-nums">
            {formatLitres(totalAssignedLitres)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {totalAssignedPouches} pouches · Pending leaks: {recon?.pendingClaims.length ?? 0}
          </p>
        </div>
      </div>

      {/* Total Dairy Pouch-Wise Packing Strip */}
      {totalPouchBreakdown.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-hills-border bg-white px-4 py-3 text-xs">
          <span className="font-bold text-hills-text">
            Total Pouches to Pack ({date}):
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

      {/* Unassigned Customer Demand Warning */}
      {unassigned && unassigned.customerCount > 0 ? (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <h2 className="text-sm font-bold text-amber-950">
                {unassigned.customerCount}{' '}
                {unassigned.customerCount === 1 ? 'Customer' : 'Customers'} Need a Delivery Partner (
                {formatLitres(unassigned.requiredLitres)} L · {unassigned.requiredPouches} pouches)
              </h2>
              <p className="text-xs text-amber-900">
                This milk is already included in your Total Customer Demand above so you procure enough milk. Ask Super Admin to assign a delivery partner before morning dispatch.
              </p>
            </div>
          </div>
          <div className="grid gap-2 md:grid-cols-2">
            {unassigned.customers.map((c) => (
              <div
                key={c.customerId}
                className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white px-3 py-2.5 text-xs"
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-hills-text">
                    {c.fullName}{' '}
                    <span className="font-semibold text-hills-green">
                      · {formatMlToLitres(c.requiredVolumeMl)} ({c.requiredPouches} pcs)
                    </span>
                  </p>
                  <p className="truncate text-hills-secondary">
                    {c.phone}
                    {c.zoneName ? ` · ${c.zoneName}` : ''}
                    {c.pincode ? ` · ${c.pincode}` : ''}
                  </p>
                </div>
                <a
                  href={`tel:${c.phone}`}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-hills-border px-2.5 py-1.5 font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  <Phone className="h-3 w-3 text-hills-green" />
                  Call
                </a>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Extra / Bulk Milk & Custom Schedule Changes */}
      {customChanges.length > 0 ? (
        <div className="rounded-2xl border border-sky-200 bg-white p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-sky-700" />
              <div>
                <h2 className="text-base font-bold text-hills-text">
                  Extra / Bulk Milk &amp; Custom Requests ({customChanges.length})
                </h2>
                <p className="text-xs text-hills-secondary">
                  Customers who changed their regular milk quantity for {date}
                </p>
              </div>
            </div>
            {extraVolumeMl > 0 ? (
              <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-bold text-sky-900">
                +{formatMlToLitres(extraVolumeMl)} extra milk requested
              </span>
            ) : null}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase text-hills-secondary">
                  <th className="py-2 pr-3">Customer</th>
                  <th className="py-2 pr-3">Area &amp; Partner</th>
                  <th className="py-2 pr-3">Regular → Requested</th>
                  <th className="py-2 pr-3">Pouches</th>
                  <th className="py-2 text-right">Est. Value</th>
                </tr>
              </thead>
              <tbody>
                {customChanges.map((item) => {
                  const isExtra = item.changeType === 'EXTRA';
                  const isSkipped = item.changeType === 'SKIPPED';
                  return (
                    <tr key={item.customerId} className="border-b border-hills-border/60">
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-hills-text">{item.fullName}</p>
                        <p className="text-xs text-hills-secondary">
                          <a href={`tel:${item.phone}`} className="hover:underline">
                            {item.phone}
                          </a>
                          {item.pincode ? ` · ${item.pincode}` : ''}
                        </p>
                      </td>
                      <td className="py-2.5 pr-3">
                        <p className="font-medium text-hills-text">
                          {item.deliveryBoyName ?? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                              Needs Delivery Partner
                            </span>
                          )}
                        </p>
                        {item.zoneName ? (
                          <p className="text-xs text-hills-secondary">{item.zoneName}</p>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">
                        <span className="text-hills-secondary">
                          {formatMlToLitres(item.baselineVolumeMl)}
                        </span>
                        <span className="mx-1.5 text-hills-secondary">→</span>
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
                              : `${formatMlToLitres(item.deltaVolumeMl)}`}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3">
                        <div className="flex flex-wrap gap-1">
                          {item.pouchBreakdown.length > 0 ? (
                            item.pouchBreakdown.map((pb) => (
                              <span
                                key={`${item.customerId}-${pb.pouchName}`}
                                className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-hills-green"
                              >
                                {pb.quantity}× {pb.pouchName}
                              </span>
                            ))
                          ) : (
                            <span className="text-xs text-hills-secondary">0 pouches</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 text-right font-bold tabular-nums text-hills-text">
                        {item.estimatedAmountFormatted}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Bulk Milk Import & Partner Distribution */}
      <div className="rounded-2xl border border-hills-border bg-white p-6">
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
            <label htmlFor="import-litres" className="block text-sm font-medium text-hills-text">
              Total Imported Litres (L)
            </label>
            <input
              id="import-litres"
              type="number"
              min={0}
              step="0.5"
              value={importLitres}
              onChange={(e) => setImportLitres(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label htmlFor="import-pouches" className="block text-sm font-medium text-hills-text">
              Total Imported Pouches
            </label>
            <input
              id="import-pouches"
              type="number"
              min={0}
              value={importPouches}
              onChange={(e) => setImportPouches(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm font-semibold"
            />
          </div>
          <div>
            <label htmlFor="batch-notes" className="block text-sm font-medium text-hills-text">
              Batch Notes
            </label>
            <input
              id="batch-notes"
              type="text"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder="Morning tanker batch #1"
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-hills-text">
              2. Distribute to Delivery Partners
            </h2>
            <p className="text-xs text-hills-secondary">
              Assign milk by <strong>Litres (L)</strong> with exact <strong>Pouches</strong> side-by-side
            </p>
          </div>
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
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-hills-secondary">Loading delivery partners...</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase text-hills-secondary">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 pr-4">Active Stops</th>
                  <th className="py-2.5 pr-4">Customer Demand</th>
                  <th className="py-2.5 pr-4">Assigned Litres (L)</th>
                  <th className="py-2.5">Assigned Pouches</th>
                </tr>
              </thead>
              <tbody>
                {(demand?.deliveryBoys ?? []).map((b) => (
                  <tr key={b.deliveryBoyId} className="border-b border-hills-border/60">
                    <td className="py-3 pr-4 font-medium text-hills-text">
                      {b.fullName}
                      {b.coveringForAbsentBoy && (
                        <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          Covering leave route
                        </span>
                      )}
                      {(b.extraRequestCount ?? 0) > 0 && (
                        <span className="ml-2 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-800">
                          +{formatMlToLitres(b.extraVolumeMl ?? 0)} Extra
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-hills-secondary">{b.activeCustomerCount}</td>
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-hills-green">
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
                    </td>
                    <td className="py-3 pr-4">
                      <div className="inline-flex items-center overflow-hidden rounded-lg border border-hills-border bg-white focus-within:border-hills-green">
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          aria-label={`Assigned litres for ${b.fullName}`}
                          value={allocLitreInputs[b.deliveryBoyId] ?? '0'}
                          onChange={(e) =>
                            setAllocLitreInputs((prev) => ({
                              ...prev,
                              [b.deliveryBoyId]: e.target.value,
                            }))
                          }
                          className="w-24 px-3 py-1.5 text-sm font-semibold focus:outline-none"
                        />
                        <span className="border-l border-hills-border bg-hills-canvas px-2.5 py-1.5 text-xs font-semibold text-hills-secondary">
                          L
                        </span>
                      </div>
                    </td>
                    <td className="py-3">
                      <div className="inline-flex items-center overflow-hidden rounded-lg border border-hills-border bg-white focus-within:border-hills-green">
                        <input
                          type="number"
                          min={0}
                          aria-label={`Assigned pouches for ${b.fullName}`}
                          value={allocPouchInputs[b.deliveryBoyId] ?? '0'}
                          onChange={(e) =>
                            setAllocPouchInputs((prev) => ({
                              ...prev,
                              [b.deliveryBoyId]: e.target.value,
                            }))
                          }
                          className="w-24 px-3 py-1.5 text-sm font-semibold focus:outline-none"
                        />
                        <span className="border-l border-hills-border bg-hills-canvas px-2.5 py-1.5 text-xs font-medium text-hills-secondary">
                          pcs
                        </span>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="bg-hills-canvas/60 text-xs font-bold text-hills-text">
                  <td colSpan={3} className="py-2.5 pr-4">
                    Total Assigned to Partners
                  </td>
                  <td className="py-2.5 pr-4">
                    <span
                      className={
                        totalAssignedLitres > importedLitresNum + 0.001
                          ? 'text-red-700'
                          : 'text-hills-green'
                      }
                    >
                      {formatLitres(totalAssignedLitres)} L / {formatLitres(importedLitresNum)} L
                    </span>
                  </td>
                  <td className="py-2.5">
                    <span
                      className={
                        totalAssignedPouches > importedPouchesNum
                          ? 'text-red-700'
                          : 'text-hills-text'
                      }
                    >
                      {totalAssignedPouches} / {importedPouchesNum} pcs
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {exceedsBatch ? (
          <p className="mt-3 text-xs font-semibold text-red-700">
            Assigned litres or pouches exceed the Total Bulk Milk Imported batch. Increase the imported batch above to save.
          </p>
        ) : null}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={saving || exceedsBatch}
            onClick={handleSaveBatchAndDispatch}
            className="rounded-lg bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save Batch & Dispatch'}
          </button>
        </div>
      </div>
    </div>
  );
}
