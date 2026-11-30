'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, LogOut, Save, ShieldCheck } from 'lucide-react';
import { settingsApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { ROLE_LABELS } from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';
import type { OperationalRulesDto } from '@/lib/types';
import { useToast } from '@/components/ui/ToastProvider';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();

  const [rules, setRules] = useState<OperationalRulesDto | null>(null);
  const [cutoffEnabled, setCutoffEnabled] = useState(true);
  const [cutoffHour, setCutoffHour] = useState(19);
  const [cutoffMinute, setCutoffMinute] = useState(0);
  const [loadingRules, setLoadingRules] = useState(true);
  const [savingRules, setSavingRules] = useState(false);

  useEffect(() => {
    const c = new AbortController();
    settingsApi
      .getOperationalRules(c.signal)
      .then((res) => {
        setRules(res);
        setCutoffEnabled(res.cutoffEnabled);
        setCutoffHour(res.cutoffHourIst);
        setCutoffMinute(res.cutoffMinuteIst);
      })
      .catch(() => {})
      .finally(() => setLoadingRules(false));
    return () => c.abort();
  }, []);

  const handleSaveRules = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRules) return;
    setSavingRules(true);
    try {
      const updated = await settingsApi.updateOperationalRules({
        cutoffEnabled,
        cutoffHourIst: cutoffHour,
        cutoffMinuteIst: cutoffMinute,
      });
      setRules(updated);
      showToast(`Daily milk cutoff saved (${updated.cutoffLabel}).`);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update daily cutoff.',
        'error',
      );
    } finally {
      setSavingRules(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Account & Settings
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Daily milk cutoff schedule and signed-in administrator profile
        </p>
      </div>

      {/* 7:00 PM IST Daily Cutoff Rule */}
      <form
        onSubmit={handleSaveRules}
        className="rounded-2xl border border-hills-border bg-hills-surface p-6 shadow-sm space-y-5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-hills-green-soft p-2.5 text-hills-green">
              <Clock className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Daily Milk Order Cutoff Time
              </h2>
              <p className="text-xs text-hills-secondary">
                Customers must update tomorrow&apos;s milk quantity or mark leave before this time.
                After cutoff, tomorrow&apos;s delivery list locks for the vendor and delivery partners.
              </p>
            </div>
          </div>
        </div>

        {loadingRules ? (
          <div className="h-20 animate-pulse rounded-xl bg-hills-subtle" />
        ) : (
          <>
            <label className="flex items-center justify-between rounded-xl border border-hills-border bg-hills-canvas/60 px-4 py-3 text-sm">
              <div>
                <p className="font-medium text-hills-text">Enforce daily cutoff</p>
                <p className="text-xs text-hills-muted">
                  Recommended: ON at 7:00 PM India time
                </p>
              </div>
              <input
                type="checkbox"
                checked={cutoffEnabled}
                onChange={(e) => setCutoffEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green"
              />
            </label>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor="cutoff-hour" className="block text-xs font-medium text-hills-secondary">
                  Cutoff Hour (24-hour clock)
                </label>
                <select
                  id="cutoff-hour"
                  value={cutoffHour}
                  onChange={(e) => setCutoffHour(Number(e.target.value))}
                  disabled={!cutoffEnabled}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm disabled:opacity-60"
                >
                  {Array.from({ length: 24 }, (_, h) => {
                    const label12 =
                      h === 0 ? '12 AM' : h < 12 ? `${h} AM` : h === 12 ? '12 PM' : `${h - 12} PM`;
                    return (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00 ({label12})
                      </option>
                    );
                  })}
                </select>
              </div>
              <div>
                <label htmlFor="cutoff-min" className="block text-xs font-medium text-hills-secondary">
                  Cutoff Minute
                </label>
                <select
                  id="cutoff-min"
                  value={cutoffMinute}
                  onChange={(e) => setCutoffMinute(Number(e.target.value))}
                  disabled={!cutoffEnabled}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm disabled:opacity-60"
                >
                  {[0, 15, 30, 45].map((m) => (
                    <option key={m} value={m}>
                      :{String(m).padStart(2, '0')}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {rules ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/60 px-4 py-2.5 text-xs text-hills-secondary">
                <span>
                  Current India Time: <strong className="text-hills-text">{rules.currentIstTime}</strong>
                </span>
                <span>
                  Tomorrow ({rules.tomorrowDate}):{' '}
                  <strong className={rules.tomorrowLocked ? 'text-amber-700' : 'text-hills-green'}>
                    {rules.tomorrowLocked ? 'Locked for dispatch' : 'Open for customer edits'}
                  </strong>
                </span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={savingRules}
              className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingRules ? 'Saving...' : 'Save Cutoff Schedule'}
            </button>
          </>
        )}
      </form>

      {/* Profile Card */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-4">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-14 w-14 rounded-xl border border-hills-border bg-white object-contain p-1"
          />
          <div>
            <h2 className="text-lg font-semibold text-hills-text">
              {user?.fullName ?? 'Super Admin'}
            </h2>
            <p className="text-sm text-hills-secondary">
              {user ? ROLE_LABELS[user.role] : 'Super Admin'} · {user?.email ?? user?.phone}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-xl border border-hills-border bg-hills-canvas/60 p-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs text-hills-muted">Phone Number</p>
            <p className="font-medium text-hills-text">{user?.phone ?? '—'}</p>
          </div>
          <div>
            <p className="text-xs text-hills-muted">Last Signed In</p>
            <p className="font-medium text-hills-text">
              {formatIstDateTime(user?.lastLoginAt)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-hills-green-soft/60 px-4 py-3 text-xs text-hills-green">
          <ShieldCheck className="h-4 w-4 shrink-0" />
          <span>
            Your session is protected with automatic expiry checks and secure sign-out.
          </span>
        </div>

        <button
          type="button"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-semibold text-hills-danger hover:bg-red-100"
        >
          <LogOut className="h-4 w-4" />
          Sign out of Super Admin
        </button>
      </div>
    </div>
  );
}
