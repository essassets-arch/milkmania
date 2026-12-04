'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getTodayIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  vendorOpsApi,
  type VendorDemandResponse,
  type VendorReconciliationResponse,
} from '@/lib/vendor-api';

function formatLitres(litres: number): string {
  return Number.isFinite(litres) ? litres.toFixed(1).replace(/\.0$/, '.0') : '0.0';
}

function mlToLitresInput(ml: number): string {
  const litres = ml / 1000;
  return Number.isInteger(litres) ? String(litres) : litres.toFixed(2).replace(/0$/, '');
}

export default function VendorDispatchPage() {
  const [date, setDate] = useState(() => getTodayIst());
  const [demand, setDemand] = useState<VendorDemandResponse | null>(null);
  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [importLitres, setImportLitres] = useState('3000');
  const [importPouches, setImportPouches] = useState('3000');
  const [batchNotes, setBatchNotes] = useState('');
  const [allocLitreInputs, setAllocLitreInputs] = useState<Record<string, string>>({});
  const [allocPouchInputs, setAllocPouchInputs] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const [d, r] = await Promise.all([
        vendorOpsApi.getDemand(targetDate),
        vendorOpsApi.getReconciliation(targetDate),
      ]);
      setDemand(d);
      setRecon(r);
      const batch = r.batches[0];
      if (batch) {
        setImportPouches(String(batch.totalImportedPouches));
        setImportLitres(mlToLitresInput(batch.totalImportedVolumeMl));
        setBatchNotes(batch.notes ?? '');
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
  }, []);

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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-hills-text">Daily Milk Import &amp; Dispatch</h1>
          <p className="text-sm text-hills-secondary">
            Enter total milk received in litres &amp; pouches and assign exact quantities to each delivery partner.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label htmlFor="dispatch-date" className="text-sm font-medium text-hills-text">
            Date:
          </label>
          <input
            id="dispatch-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
          />
        </div>
      </div>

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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Customer Demand (Post-7 PM)</p>
          <p className="mt-1 text-2xl font-bold text-hills-green">
            {formatLitres(demand?.totalLitres ?? 0)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {demand?.totalPouches ?? 0} pouches total
          </p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Imported Batch</p>
          <p className="mt-1 text-2xl font-bold text-hills-text">
            {formatLitres(importedLitresNum)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {importedPouchesNum} pouches · {recon?.batches[0] ? 'Saved' : 'Not saved yet'}
          </p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Assigned to Partners</p>
          <p className="mt-1 text-2xl font-bold text-hills-text">
            {formatLitres(totalAssignedLitres)} L
          </p>
          <p className="text-xs text-hills-secondary">
            {totalAssignedPouches} pouches · Left:{' '}
            {formatLitres(Math.max(0, importedLitresNum - totalAssignedLitres))} L
          </p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Pending Leakage Checks</p>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {recon?.pendingClaims.length ?? 0}
          </p>
          <p className="text-xs text-hills-secondary">Review in 0-0 Sheet</p>
        </div>
      </div>

      <div className="rounded-2xl border border-hills-border bg-white p-6">
        <h2 className="text-lg font-bold text-hills-text">1. Total Bulk Milk Imported</h2>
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
                              className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-hills-green"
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
                        <span className="border-l border-hills-border bg-hills-canvas px-2 py-1.5 text-xs font-medium text-hills-secondary">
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
