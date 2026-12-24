'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Eye, EyeOff, KeyRound, LogOut, Save, ShieldCheck } from 'lucide-react';
import { rupeesToPaise } from '@milkmania/shared';
import { authApi, settingsApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { ROLE_LABELS } from '@/lib/copy';
import { resolveAdminAsset } from '@/lib/env';
import { formatIstDateTime } from '@/lib/format';
import type { OperationalRulesDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { useToast } from '@/components/ui/ToastProvider';
import { ErrorBanner } from '@/components/ui/UiStates';

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const router = useRouter();
  const { showToast } = useToast();

  const [rules, setRules] = useState<OperationalRulesDto | null>(null);
  const [cutoffEnabled, setCutoffEnabled] = useState(true);
  const [cutoffHour, setCutoffHour] = useState(19);
  const [cutoffMinute, setCutoffMinute] = useState(0);
  const [businessName, setBusinessName] = useState('Organic HILLS™');
  const [gstNumber, setGstNumber] = useState('');
  const [fssaiNumber, setFssaiNumber] = useState('');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [defaultGstPct, setDefaultGstPct] = useState('5');
  const [defaultDeliveryFeeRs, setDefaultDeliveryFeeRs] = useState('25');
  const [freeDeliveryThresholdRs, setFreeDeliveryThresholdRs] = useState('500');
  const [globalCodLimitRs, setGlobalCodLimitRs] = useState('15000');
  const [loadingRules, setLoadingRules] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [savingRules, setSavingRules] = useState(false);
  const [confirmMaintOpen, setConfirmMaintOpen] = useState(false);

  // Change Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPwd, setShowCurrentPwd] = useState(false);
  const [showNewPwd, setShowNewPwd] = useState(false);
  const [showConfirmPwd, setShowConfirmPwd] = useState(false);
  const [changingPwd, setChangingPwd] = useState(false);

  // Two-Step Verification (Authenticator App)
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaSetup, setMfaSetup] = useState<{
    secret: string;
    otpauthUrl: string;
    backupCodes: string[];
  } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaDisablePassword, setMfaDisablePassword] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');

  const loadRules = useCallback(async (signal?: AbortSignal) => {
    setLoadingRules(true);
    setLoadError(null);
    try {
      const res = await settingsApi.getOperationalRules(signal);
      setRules(res);
      setCutoffEnabled(res.cutoffEnabled);
      setCutoffHour(res.cutoffHourIst);
      setCutoffMinute(res.cutoffMinuteIst);
      setBusinessName(res.businessName ?? 'Organic HILLS™');
      setGstNumber(res.gstNumber ?? '');
      setFssaiNumber(res.fssaiNumber ?? '');
      setMaintenanceMode(Boolean(res.maintenanceMode));
      setDefaultGstPct(
        String(((res.defaultGstBps ?? 500) / 100).toFixed(2).replace(/\.00$/, '')),
      );
      setDefaultDeliveryFeeRs(
        String(((res.defaultDeliveryFeeMinor ?? 2500) / 100).toFixed(2).replace(/\.00$/, '')),
      );
      setFreeDeliveryThresholdRs(
        String(((res.freeDeliveryThresholdMinor ?? 50000) / 100).toFixed(2).replace(/\.00$/, '')),
      );
      setGlobalCodLimitRs(
        String(((res.globalCodCashLimitMinor ?? 1500000) / 100).toFixed(2).replace(/\.00$/, '')),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setLoadError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load current settings. Please retry before making changes.',
      );
    } finally {
      setLoadingRules(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadRules(c.signal);
    return () => c.abort();
  }, [loadRules]);

  const executeSaveRules = async () => {
    if (savingRules || loadError) return;
    let deliveryFeeMinor: number;
    let freeThresholdMinor: number;
    let codLimitMinor: number;
    try {
      deliveryFeeMinor = rupeesToPaise(defaultDeliveryFeeRs.trim() || '0');
      freeThresholdMinor = rupeesToPaise(freeDeliveryThresholdRs.trim() || '0');
      codLimitMinor = rupeesToPaise(globalCodLimitRs.trim() || '0');
    } catch {
      showToast('Please enter valid rupee amounts (up to 2 decimal places).', 'error');
      return;
    }

    const parsedGstPct = Number(defaultGstPct);
    if (!Number.isFinite(parsedGstPct) || parsedGstPct < 0 || parsedGstPct > 28) {
      showToast('Default GST (%) must be between 0 and 28.', 'error');
      return;
    }

    setSavingRules(true);
    try {
      const updated = await settingsApi.updateOperationalRules({
        cutoffEnabled,
        cutoffHourIst: cutoffHour,
        cutoffMinuteIst: cutoffMinute,
        businessName: businessName.trim() || 'Organic HILLS™',
        gstNumber: gstNumber.trim() || null,
        fssaiNumber: fssaiNumber.trim() || null,
        maintenanceMode,
        defaultGstBps: Math.round(parsedGstPct * 100),
        defaultDeliveryFeeMinor: deliveryFeeMinor,
        freeDeliveryThresholdMinor: freeThresholdMinor,
        globalCodCashLimitMinor: codLimitMinor,
      });
      setRules(updated);
      setConfirmMaintOpen(false);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(
          new CustomEvent('oh-maintenance-updated', {
            detail: { maintenanceMode: updated.maintenanceMode },
          }),
        );
      }
      showToast(
        `Settings saved (Cutoff ${updated.cutoffLabel}${updated.maintenanceMode ? ' · Maintenance ON' : ''}).`,
      );
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update settings.',
        'error',
      );
    } finally {
      setSavingRules(false);
    }
  };

  const handleSaveRules = (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRules || loadError) return;
    // Ask confirmation when turning Maintenance Mode ON from OFF
    if (maintenanceMode && !rules?.maintenanceMode) {
      setConfirmMaintOpen(true);
      return;
    }
    void executeSaveRules();
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (changingPwd) return;
    if (newPassword.length < 8) {
      showToast('New password must be at least 8 characters long.', 'error');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      showToast('New password and confirmation do not match.', 'error');
      return;
    }
    setChangingPwd(true);
    try {
      const res = await authApi.changePassword({
        currentPassword,
        newPassword,
      });
      showToast(res.message || 'Password updated successfully.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update your password right now.',
        'error',
      );
    } finally {
      setChangingPwd(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Account &amp; Settings
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Daily milk cutoff schedule, tax &amp; business profile, and signed-in administrator account
        </p>
      </div>

      {loadError && user?.role === 'SUPER_ADMIN' ? (
        <ErrorBanner message={loadError} onRetry={() => void loadRules()} />
      ) : null}

      {/* Daily Cutoff & Business Settings (Super Admin only) */}
      {user?.role === 'SUPER_ADMIN' ? (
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
            <label
              htmlFor="set-cutoff-enabled"
              className="flex items-center justify-between rounded-xl border border-hills-border bg-hills-canvas/60 px-4 py-3 text-sm"
            >
              <div>
                <p className="font-medium text-hills-text">Enforce daily cutoff</p>
                <p className="text-xs text-hills-muted">
                  Recommended: ON at 7:00 PM India time
                </p>
              </div>
              <input
                id="set-cutoff-enabled"
                name="cutoffEnabled"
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

            <div className="border-t border-hills-border pt-4 space-y-4">
              <h3 className="text-sm font-semibold text-hills-text">
                Business Profile, Tax, Delivery &amp; Maintenance
              </h3>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="set-business-name" className="block text-xs font-medium text-hills-secondary">
                    Business Name
                  </label>
                  <input
                    id="set-business-name"
                    type="text"
                    value={businessName}
                    onChange={(e) => setBusinessName(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-gst-number" className="block text-xs font-medium text-hills-secondary">
                    GST Number
                  </label>
                  <input
                    id="set-gst-number"
                    type="text"
                    value={gstNumber}
                    onChange={(e) => setGstNumber(e.target.value)}
                    placeholder="24AAAAA0000A1Z5"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-fssai-number" className="block text-xs font-medium text-hills-secondary">
                    FSSAI License No.
                  </label>
                  <input
                    id="set-fssai-number"
                    type="text"
                    value={fssaiNumber}
                    onChange={(e) => setFssaiNumber(e.target.value)}
                    placeholder="10724000000000"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div>
                  <label htmlFor="set-default-gst" className="block text-xs font-medium text-hills-secondary">
                    Default GST (%)
                  </label>
                  <input
                    id="set-default-gst"
                    type="number"
                    step="0.5"
                    min="0"
                    max="28"
                    value={defaultGstPct}
                    onChange={(e) => setDefaultGstPct(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-delivery-fee" className="block text-xs font-medium text-hills-secondary">
                    Delivery Fee (₹)
                  </label>
                  <input
                    id="set-delivery-fee"
                    type="number"
                    step="0.01"
                    min="0"
                    value={defaultDeliveryFeeRs}
                    onChange={(e) => setDefaultDeliveryFeeRs(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-free-threshold" className="block text-xs font-medium text-hills-secondary">
                    Free Delivery Above (₹)
                  </label>
                  <input
                    id="set-free-threshold"
                    type="number"
                    step="0.01"
                    min="0"
                    value={freeDeliveryThresholdRs}
                    onChange={(e) => setFreeDeliveryThresholdRs(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="set-cod-limit" className="block text-xs font-medium text-hills-secondary">
                    Global COD Limit (₹)
                  </label>
                  <input
                    id="set-cod-limit"
                    type="number"
                    step="0.01"
                    min="0"
                    value={globalCodLimitRs}
                    onChange={(e) => setGlobalCodLimitRs(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <label
                htmlFor="set-maintenance-mode"
                className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-amber-900">Maintenance Mode</p>
                  <p className="text-xs text-amber-700">
                    Temporarily pause customer storefront &amp; app orders while keeping Admin, Finance, Vendors &amp; Delivery Partners online
                  </p>
                </div>
                <input
                  id="set-maintenance-mode"
                  name="maintenanceMode"
                  type="checkbox"
                  checked={maintenanceMode}
                  onChange={(e) => setMaintenanceMode(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-300 text-amber-600"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingRules || Boolean(loadError)}
              className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {savingRules ? 'Saving...' : 'Save Settings'}
            </button>
          </>
        )}
      </form>
      ) : null}

      {/* Profile Card */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-4">
          <img
            src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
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

        {/* Change Password Form */}
        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-hills-border bg-hills-canvas/50 p-4 space-y-3"
        >
          <input
            type="text"
            name="username"
            autoComplete="username"
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            value={user?.email ?? user?.phone ?? ''}
            className="sr-only"
          />
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-hills-green" />
            <h3 className="text-sm font-semibold text-hills-text">Change Account Password</h3>
          </div>
          <p className="text-xs text-hills-secondary">
            Updating your password automatically signs out any other open sessions on other devices.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="pwd-current" className="block text-xs font-medium text-hills-secondary">
                Current Password *
              </label>
              <div className="relative mt-1">
                <input
                  id="pwd-current"
                  type={showCurrentPwd ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full rounded-xl border border-hills-border bg-white py-2 pl-3 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrentPwd((v) => !v)}
                  aria-label="Toggle current password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-hills-muted hover:text-hills-text"
                >
                  {showCurrentPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="pwd-new" className="block text-xs font-medium text-hills-secondary">
                New Password (8+ chars) *
              </label>
              <div className="relative mt-1">
                <input
                  id="pwd-new"
                  type={showNewPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-hills-border bg-white py-2 pl-3 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPwd((v) => !v)}
                  aria-label="Toggle new password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-hills-muted hover:text-hills-text"
                >
                  {showNewPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div>
              <label htmlFor="pwd-confirm" className="block text-xs font-medium text-hills-secondary">
                Confirm New Password *
              </label>
              <div className="relative mt-1">
                <input
                  id="pwd-confirm"
                  name="confirmNewPassword"
                  type={showConfirmPwd ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full rounded-xl border border-hills-border bg-white py-2 pl-3 pr-9 text-sm"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPwd((v) => !v)}
                  aria-label="Toggle confirm new password visibility"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-hills-muted hover:text-hills-text"
                >
                  {showConfirmPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={changingPwd}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {changingPwd ? 'Updating Password...' : 'Update Password'}
          </button>
        </form>

        {/* Two-Step Verification (Authenticator App) */}
        {user?.role === 'SUPER_ADMIN' ? (
          <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-hills-green" />
                <h3 className="text-sm font-semibold text-hills-text">
                  Two-Step Verification (Authenticator App)
                </h3>
              </div>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  user.totpEnabled
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {user.totpEnabled ? 'Active' : 'Not Turned On'}
              </span>
            </div>
            <p className="text-xs text-hills-secondary">
              Protect your Super Admin account with a 6-digit code from Google Authenticator, Authy, or any authenticator app when signing in.
            </p>

            {!user.totpEnabled && !mfaSetup ? (
              <button
                type="button"
                disabled={mfaBusy}
                onClick={async () => {
                  setMfaBusy(true);
                  try {
                    const res = await authApi.setupMfa();
                    setMfaSetup(res);
                    setMfaVerifyCode('');
                  } catch (err) {
                    showToast(
                      err instanceof ApiClientError
                        ? err.userMessage
                        : 'Could not start two-step setup right now.',
                      'error',
                    );
                  } finally {
                    setMfaBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {mfaBusy ? 'Preparing Setup...' : 'Set Up Two-Step Verification'}
              </button>
            ) : null}

            {!user.totpEnabled && mfaSetup ? (
              <div className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
                <div>
                  <p className="text-xs font-semibold text-hills-text">
                    1. Add this setup key to your Authenticator App
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    <code className="rounded-lg bg-hills-subtle px-3 py-1.5 font-mono text-xs font-semibold tracking-wider text-hills-text">
                      {mfaSetup.secret}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(mfaSetup.secret);
                        showToast('Setup key copied.', 'success');
                      }}
                      className="rounded-lg border border-hills-border px-2.5 py-1 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      Copy Key
                    </button>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-hills-text">
                    2. Save these one-time backup codes in a safe place
                  </p>
                  <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {mfaSetup.backupCodes.map((code) => (
                      <code
                        key={code}
                        className="rounded-md border border-hills-border bg-hills-canvas px-2 py-1 text-center font-mono text-xs text-hills-text"
                      >
                        {code}
                      </code>
                    ))}
                  </div>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!mfaVerifyCode.trim() || mfaBusy) return;
                    setMfaBusy(true);
                    try {
                      await authApi.verifyMfaSetup(mfaVerifyCode.trim());
                      setMfaSetup(null);
                      setMfaVerifyCode('');
                      await refreshUser();
                      showToast('Two-step verification is now active on your account.', 'success');
                    } catch (err) {
                      showToast(
                        err instanceof ApiClientError
                          ? err.userMessage
                          : 'Could not verify code. Please try again.',
                        'error',
                      );
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                  className="flex flex-wrap items-end gap-2 pt-1"
                >
                  <div className="min-w-[180px] flex-1">
                    <label
                      htmlFor="mfa-verify-code"
                      className="block text-xs font-semibold text-hills-text"
                    >
                      3. Enter 6-digit code to activate
                    </label>
                    <input
                      id="mfa-verify-code"
                      type="text"
                      inputMode="numeric"
                      required
                      value={mfaVerifyCode}
                      onChange={(e) => setMfaVerifyCode(e.target.value)}
                      placeholder="123456"
                      className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 font-mono text-sm tracking-wider"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={mfaBusy}
                    className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                  >
                    {mfaBusy ? 'Verifying...' : 'Confirm & Turn On'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaSetup(null);
                      setMfaVerifyCode('');
                    }}
                    className="rounded-xl border border-hills-border px-3 py-2 text-xs font-medium text-hills-secondary hover:bg-hills-subtle"
                  >
                    Cancel
                  </button>
                </form>
              </div>
            ) : null}

            {user.totpEnabled ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!mfaDisablePassword || !mfaDisableCode.trim() || mfaBusy) return;
                  setMfaBusy(true);
                  try {
                    await authApi.disableMfa(mfaDisablePassword, mfaDisableCode.trim());
                    setMfaDisablePassword('');
                    setMfaDisableCode('');
                    await refreshUser();
                    showToast('Two-step verification turned off.', 'success');
                  } catch (err) {
                    showToast(
                      err instanceof ApiClientError
                        ? err.userMessage
                        : 'Could not turn off two-step verification.',
                      'error',
                    );
                  } finally {
                    setMfaBusy(false);
                  }
                }}
                className="grid grid-cols-1 gap-2.5 rounded-xl border border-hills-border bg-white p-3.5 sm:grid-cols-3 sm:items-end"
              >
                <div>
                  <label htmlFor="mfa-dis-pwd" className="block text-xs font-medium text-hills-secondary">
                    Current Password
                  </label>
                  <input
                    id="mfa-dis-pwd"
                    type="password"
                    required
                    value={mfaDisablePassword}
                    onChange={(e) => setMfaDisablePassword(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="mfa-dis-code" className="block text-xs font-medium text-hills-secondary">
                    6-Digit App or Backup Code
                  </label>
                  <input
                    id="mfa-dis-code"
                    type="text"
                    required
                    value={mfaDisableCode}
                    onChange={(e) => setMfaDisableCode(e.target.value)}
                    placeholder="123456"
                    className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 font-mono text-xs"
                  />
                </div>
                <button
                  type="submit"
                  disabled={mfaBusy}
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-60"
                >
                  {mfaBusy ? 'Turning Off...' : 'Turn Off Two-Step'}
                </button>
              </form>
            ) : null}
          </div>
        ) : null}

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

      <ConfirmDialog
        open={confirmMaintOpen}
        title="Enable Customer Maintenance Mode?"
        description="Customers will see a maintenance notice and won't be able to place new orders or edit milk plans until you turn this off. Super Admin, Finance, Vendors, and Delivery Partners stay online."
        confirmLabel="Turn ON Maintenance Mode"
        tone="amber"
        isSubmitting={savingRules}
        onClose={() => setConfirmMaintOpen(false)}
        onConfirm={() => void executeSaveRules()}
      />
    </div>
  );
}
