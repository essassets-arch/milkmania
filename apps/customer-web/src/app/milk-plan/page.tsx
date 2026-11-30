'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Calendar, Clock, Save } from 'lucide-react';
import { getTomorrowIst } from '@milkmania/shared';
import {
  storeApi,
  type PublicCatalogResponse,
  type StoreUser,
} from '@/lib/store-api';

export default function MilkPlanPage() {
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [leaveStart, setLeaveStart] = useState(() => getTomorrowIst());
  const [leaveEnd, setLeaveEnd] = useState(() => getTomorrowIst());
  const [leaveReason, setLeaveReason] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      storeApi.getCatalog(),
      storeApi.getMe().catch(() => null),
      storeApi.getMyMilkPlan().catch(() => null),
    ]).then(([cat, me, plan]) => {
      setCatalog(cat);
      if (me?.user) setUser(me.user);
      if (plan?.items) {
        const map: Record<string, number> = {};
        for (const i of plan.items) map[i.milkPouchId] = i.quantity;
        setQuantities(map);
      }
    });
  }, []);

  const handleSavePlan = async () => {
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const items = Object.entries(quantities)
        .filter(([, q]) => q > 0)
        .map(([milkPouchId, quantity]) => ({ milkPouchId, quantity }));
      await storeApi.saveMyMilkPlan(items);
      setStatusMsg('Your daily milk plan has been saved and synced to your mobile app.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not save milk plan.');
    } finally {
      setBusy(false);
    }
  };

  const handleMarkLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      await storeApi.createLeave({
        startDate: leaveStart,
        endDate: leaveEnd,
        reason: leaveReason.trim() || undefined,
      });
      setStatusMsg(`No-delivery leave saved from ${leaveStart} to ${leaveEnd}.`);
      setLeaveReason('');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not save leave dates.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-hills-green hover:underline"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Organic HILLS Store
        </Link>
        {user ? (
          <span className="text-xs font-medium text-hills-secondary">
            Signed in as <strong>{user.fullName}</strong>
          </span>
        ) : null}
      </div>

      <div>
        <h1 className="text-2xl font-bold text-hills-text">Daily Milk Calendar &amp; Leave</h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Set your everyday 1L pouch quantity or mark out-of-town dates — synced live with your mobile app
        </p>
      </div>

      <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-800">
        <Clock className="h-4 w-4 shrink-0" />
        <span>
          Changes or leave for tomorrow must be saved before{' '}
          <strong>{catalog?.operationalRules.cutoffLabel ?? '19:00 IST'}</strong> today.
        </span>
      </div>

      {statusMsg ? (
        <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-sm font-medium text-hills-green">
          {statusMsg}
        </div>
      ) : null}

      {!user ? (
        <div className="rounded-2xl border border-hills-border bg-white p-6 text-center space-y-3">
          <p className="text-sm text-hills-secondary">
            Sign in with your Mobile Number (OTP) on the homepage to edit your synced daily milk calendar.
          </p>
          <Link
            href="/"
            className="inline-block rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white"
          >
            Sign In with OTP
          </Link>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-hills-border bg-white p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-5 w-5 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">Everyday Milk Quantity</h2>
            </div>
            <div className="space-y-3">
              {(catalog?.milkPouches ?? []).map((pouch) => {
                const qty = quantities[pouch.id] ?? 0;
                return (
                  <div
                    key={pouch.id}
                    className="flex items-center justify-between rounded-xl border border-hills-border p-3.5"
                  >
                    <div>
                      <p className="font-semibold text-hills-text">{pouch.name}</p>
                      <p className="text-xs text-hills-muted">{pouch.priceFormatted} / pouch</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                          }))
                        }
                        className="rounded-lg border border-hills-border px-3 py-1 text-sm font-bold"
                      >
                        −
                      </button>
                      <span className="min-w-[24px] text-center font-bold">{qty}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setQuantities((prev) => ({
                            ...prev,
                            [pouch.id]: (prev[pouch.id] ?? 0) + 1,
                          }))
                        }
                        className="rounded-lg bg-hills-green px-3 py-1 text-sm font-bold text-white"
                      >
                        +
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSavePlan()}
              className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-5 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {busy ? 'Saving...' : 'Save Daily Plan'}
            </button>
          </div>

          <form
            onSubmit={handleMarkLeave}
            className="rounded-2xl border border-hills-border bg-white p-5 space-y-4"
          >
            <h2 className="text-base font-bold text-hills-text">
              Mark Out-of-Town Leave (Pause Milk)
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="lv-start" className="block text-xs font-medium">
                  From Date
                </label>
                <input
                  id="lv-start"
                  type="date"
                  required
                  value={leaveStart}
                  onChange={(e) => setLeaveStart(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="lv-end" className="block text-xs font-medium">
                  To Date
                </label>
                <input
                  id="lv-end"
                  type="date"
                  required
                  value={leaveEnd}
                  onChange={(e) => setLeaveEnd(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            </div>
            <input
              type="text"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              placeholder="Reason (optional, e.g. Out of town)"
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
            >
              Pause Milk for Selected Dates
            </button>
          </form>
        </>
      )}
    </div>
  );
}
