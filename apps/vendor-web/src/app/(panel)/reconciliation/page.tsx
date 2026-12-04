'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { getTodayIst } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { vendorOpsApi, type VendorReconciliationResponse } from '@/lib/vendor-api';

export default function VendorReconciliationPage() {
  const [date, setDate] = useState(() => getTodayIst());
  const [recon, setRecon] = useState<VendorReconciliationResponse | null>(null);
  const [returnEdits, setReturnEdits] = useState<Record<string, string>>({});
  const [photoUrls, setPhotoUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const loadData = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const r = await vendorOpsApi.getReconciliation(targetDate);
      setRecon(r);
      const ret: Record<string, string> = {};
      for (const s of r.boySheets) {
        ret[s.allocationId] = String(s.returnedPouches);
      }
      setReturnEdits(ret);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not load 0-0 sheet.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(date);
  }, [date, loadData]);

  const loadPhoto = async (claimId: string) => {
    if (photoUrls[claimId]) return;
    try {
      const blob = await vendorOpsApi.fetchLeakagePhoto(claimId);
      const url = URL.createObjectURL(blob);
      setPhotoUrls((prev) => ({ ...prev, [claimId]: url }));
    } catch {
      setError('Could not load leakage proof photo.');
    }
  };

  const handleSaveReturn = async (allocationId: string) => {
    setBusyId(allocationId);
    setMessage(null);
    setError(null);
    try {
      const val = Math.max(0, Math.trunc(Number(returnEdits[allocationId]) || 0));
      await vendorOpsApi.updateReturns(allocationId, val);
      setMessage('Returned pouches updated.');
      await loadData(date);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not update returns.');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewClaim = async (claimId: string, decision: 'APPROVE' | 'REJECT') => {
    setBusyId(claimId);
    setMessage(null);
    setError(null);
    try {
      await vendorOpsApi.reviewLeakage(claimId, decision);
      setMessage(
        decision === 'APPROVE'
          ? 'Leakage claim approved and accounted into 0-0 sheet.'
          : 'Leakage claim rejected.',
      );
      await loadData(date);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : 'Could not review leakage.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-hills-text">0-0 Daily Reconciliation &amp; Leakage Proofs</h1>
          <p className="text-sm text-hills-secondary">
            Assigned = Delivered + Approved Leakage + Returned Unopened (Target Variance: 0).
          </p>
        </div>
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        />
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

      <div className="rounded-2xl border border-hills-border bg-white p-6">
        <h2 className="text-lg font-bold text-hills-text">
          Pending Camera-Verified Leakage Claims ({recon?.pendingClaims.length ?? 0})
        </h2>
        {!recon || recon.pendingClaims.length === 0 ? (
          <p className="mt-2 text-sm text-hills-secondary">
            No pending leakage reports for {date}.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 md:grid-cols-2">
            {recon.pendingClaims.map((claim) => (
              <div
                key={claim.id}
                className="rounded-xl border border-hills-border bg-hills-canvas p-4 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-hills-text">{claim.deliveryBoyName}</p>
                    <p className="text-xs text-hills-secondary">
                      Reported: <strong>{claim.wastedPouches} pouches</strong> · Captured{' '}
                      {new Date(claim.capturedAt).toLocaleTimeString()}
                    </p>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-800">
                    Waiting for check
                  </span>
                </div>
                {claim.notes && <p className="text-sm text-hills-text">{claim.notes}</p>}
                {photoUrls[claim.id] ? (
                  <img
                    src={photoUrls[claim.id]}
                    alt="Leakage proof"
                    className="h-44 w-full rounded-lg border border-hills-border object-cover"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => loadPhoto(claim.id)}
                    className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                  >
                    View Live Camera Proof Photo
                  </button>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() => handleReviewClaim(claim.id, 'APPROVE')}
                    className="flex-1 rounded-lg bg-hills-green px-3 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                  >
                    Approve Leakage
                  </button>
                  <button
                    type="button"
                    disabled={busyId === claim.id}
                    onClick={() => handleReviewClaim(claim.id, 'REJECT')}
                    className="flex-1 rounded-lg border border-red-300 bg-white px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-hills-border bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-hills-text">Partner-Wise 0-0 Sheet</h2>
          {recon && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                recon.totals.isBalanced
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {recon.totals.isBalanced
                ? '0-0 Balanced'
                : `Variance: ${recon.totals.variancePouches} pouches`}
            </span>
          )}
        </div>

        {loading ? (
          <p className="mt-4 text-sm text-hills-secondary">Loading 0-0 reconciliation...</p>
        ) : !recon || recon.boySheets.length === 0 ? (
          <p className="mt-4 text-sm text-hills-secondary">
            No dispatches recorded for {date} yet. Assign pouches on the Daily Dispatch tab first.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase text-hills-secondary">
                  <th className="py-2 pr-3">Partner</th>
                  <th className="py-2 pr-3">Assigned</th>
                  <th className="py-2 pr-3">Delivered</th>
                  <th className="py-2 pr-3">Approved Leak</th>
                  <th className="py-2 pr-3">Returned</th>
                  <th className="py-2 pr-3">Variance</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {recon.boySheets.map((s) => (
                  <tr key={s.allocationId} className="border-b border-hills-border/60">
                    <td className="py-3 pr-3 font-medium text-hills-text">{s.deliveryBoyName}</td>
                    <td className="py-3 pr-3 font-semibold">
                      <span>{((s.allocatedVolumeMl ?? s.allocatedPouches * 1000) / 1000).toFixed(1)} L</span>
                      <span className="ml-1.5 text-xs font-normal text-hills-secondary">
                        ({s.allocatedPouches} pcs)
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-hills-green font-semibold">
                      {s.deliveredPouches}
                    </td>
                    <td className="py-3 pr-3">{s.approvedLeakagePouches}</td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          value={returnEdits[s.allocationId] ?? '0'}
                          onChange={(e) =>
                            setReturnEdits((prev) => ({
                              ...prev,
                              [s.allocationId]: e.target.value,
                            }))
                          }
                          className="w-20 rounded border border-hills-border px-2 py-1 text-xs"
                        />
                        <button
                          type="button"
                          disabled={busyId === s.allocationId}
                          onClick={() => handleSaveReturn(s.allocationId)}
                          className="rounded border border-hills-border px-2 py-1 text-xs font-medium hover:bg-hills-subtle"
                        >
                          Save
                        </button>
                      </div>
                    </td>
                    <td className="py-3 pr-3 font-bold">{s.variancePouches}</td>
                    <td className="py-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          s.isBalanced
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-100 text-amber-800'
                        }`}
                      >
                        {s.isBalanced ? '0-0 OK' : 'Pending'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
