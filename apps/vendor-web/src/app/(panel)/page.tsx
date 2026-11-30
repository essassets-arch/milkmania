'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getTodayIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import {
  vendorOpsApi,
  type VendorDemandResponse,
  type VendorReconciliationResponse,
} from '@/lib/vendor-api';

export default function VendorDispatchPage() {
  const [date, setDate] = useState(() => getTodayIst());
  const [demand, setDemand] = useState<VendorDemandResponse | null>(null);
  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [importPouches, setImportPouches] = useState('3000');
  const [batchNotes, setBatchNotes] = useState('');
  const [allocInputs, setAllocInputs] = useState<Record<string, string>>({});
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
        setBatchNotes(batch.notes ?? '');
      }
      const nextInputs: Record<string, string> = {};
      for (const b of d.deliveryBoys) {
        const existing = r.boySheets.find((s) => s.deliveryBoyId === b.deliveryBoyId);
        nextInputs[b.deliveryBoyId] = existing
          ? String(existing.allocatedPouches)
          : String(b.requiredPouches);
      }
      setAllocInputs(nextInputs);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not load dispatch data.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(date);
  }, [date, loadData]);

  const handleSaveBatchAndDispatch = async () => {
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const totalImported = Math.max(0, Math.trunc(Number(importPouches) || 0));
      const savedBatch = await vendorOpsApi.upsertBatch({
        supplyDate: date,
        totalImportedPouches: totalImported,
        notes: batchNotes || undefined,
      });

      const allocations = (demand?.deliveryBoys ?? []).map((b) => ({
        deliveryBoyId: b.deliveryBoyId,
        allocatedPouches: Math.max(0, Math.trunc(Number(allocInputs[b.deliveryBoyId]) || 0)),
      }));

      await vendorOpsApi.setAllocations(savedBatch.id, allocations);
      setMessage('Bulk milk batch and delivery partner dispatch saved.');
      await loadData(date);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not save dispatch.');
    } finally {
      setSaving(false);
    }
  };

  const totalEnteredAlloc = Object.values(allocInputs).reduce(
    (s, v) => s + Math.max(0, Math.trunc(Number(v) || 0)),
    0,
  );
  const importedNum = Math.max(0, Math.trunc(Number(importPouches) || 0));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-hills-text">Daily Milk Import &amp; Dispatch</h1>
          <p className="text-sm text-hills-secondary">
            Enter total milk pouches received and assign exact quantities to each delivery partner.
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
            {demand?.totalPouches ?? 0} pouches
          </p>
          <p className="text-xs text-hills-secondary">{demand?.totalLitres ?? 0} L total</p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Imported Batch</p>
          <p className="mt-1 text-2xl font-bold text-hills-text">{importedNum} pouches</p>
          <p className="text-xs text-hills-secondary">{recon?.batches[0] ? 'Saved' : 'Not saved yet'}</p>
        </div>
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-secondary">Assigned to Partners</p>
          <p className="mt-1 text-2xl font-bold text-hills-text">{totalEnteredAlloc} pouches</p>
          <p className="text-xs text-hills-secondary">
            Remaining: {importedNum - totalEnteredAlloc} pouches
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
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-hills-text">
              Total Imported Pouches (1L base)
            </label>
            <input
              type="number"
              min={0}
              value={importPouches}
              onChange={(e) => setImportPouches(e.target.value)}
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-hills-text">Batch Notes</label>
            <input
              type="text"
              value={batchNotes}
              onChange={(e) => setBatchNotes(e.target.value)}
              placeholder="Morning tanker batch #1"
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="mt-6 flex items-center justify-between">
          <h2 className="text-lg font-bold text-hills-text">
            2. Distribute to Delivery Partners
          </h2>
          <button
            type="button"
            onClick={() => {
              const filled: Record<string, string> = {};
              for (const b of demand?.deliveryBoys ?? []) {
                filled[b.deliveryBoyId] = String(b.requiredPouches);
              }
              setAllocInputs(filled);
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
                    <td className="py-3 pr-4 font-semibold text-hills-green">
                      {b.requiredPouches} pouches ({(b.requiredVolumeMl / 1000).toFixed(1)} L)
                    </td>
                    <td className="py-3">
                      <input
                        type="number"
                        min={0}
                        value={allocInputs[b.deliveryBoyId] ?? '0'}
                        onChange={(e) =>
                          setAllocInputs((prev) => ({
                            ...prev,
                            [b.deliveryBoyId]: e.target.value,
                          }))
                        }
                        className="w-32 rounded-lg border border-hills-border px-3 py-1.5 text-sm font-semibold"
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={saving || totalEnteredAlloc > importedNum}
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
