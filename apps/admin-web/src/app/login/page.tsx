'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Clock, Eye, EyeOff, Loader2, Lock } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { resolveAdminAsset } from '@/lib/env';
import { sanitizeNextPath } from '@/lib/format';
import { ApiClientError } from '@/lib/api-client';

const LOCK_STORAGE_KEY = 'oh_login_lock_admin';

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function LoginFormInner() {
  const { status, login } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = sanitizeNextPath(searchParams.get('next'));

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [mfaRequired, setMfaRequired] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLockOn, setCapsLockOn] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [attemptsLeft, setAttemptsLeft] = useState<{ remaining: number; max: number } | null>(null);
  const [lockedUntilMs, setLockedUntilMs] = useState<number>(0);
  const [lockSecondsLeft, setLockSecondsLeft] = useState<number>(0);

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem(LOCK_STORAGE_KEY);
      if (stored) {
        const until = Number.parseInt(stored, 10);
        if (Number.isFinite(until) && until > Date.now()) {
          setLockedUntilMs(until);
          setLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
        } else {
          window.sessionStorage.removeItem(LOCK_STORAGE_KEY);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (lockedUntilMs <= Date.now()) {
      setLockSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((lockedUntilMs - Date.now()) / 1000);
      if (left <= 0) {
        setLockSecondsLeft(0);
        setLockedUntilMs(0);
        setErrorMsg(null);
        try {
          window.sessionStorage.removeItem(LOCK_STORAGE_KEY);
        } catch {
          // Ignore
        }
      } else {
        setLockSecondsLeft(left);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockedUntilMs]);

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace(nextPath);
    }
  }, [status, nextPath, router]);

  const handleKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    setCapsLockOn(e.getModifierState('CapsLock'));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || lockSecondsLeft > 0) return;
    const trimmedId = identifier.trim();
    if (!trimmedId || !password) {
      setErrorMsg('Please enter your phone or email and password.');
      return;
    }

    if (mfaRequired && !totpCode.trim()) {
      setErrorMsg('Please enter the 6-digit code from your authenticator app or a backup code.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await login(trimmedId, password, mfaRequired ? totpCode.trim() : undefined);
      try {
        window.sessionStorage.removeItem(LOCK_STORAGE_KEY);
      } catch {
        // Ignore
      }
      router.replace(nextPath);
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'MFA_REQUIRED' || err.code === 'MFA_INVALID_CODE') {
          setMfaRequired(true);
        }
        setErrorMsg(err.userMessage);
        if (typeof err.attemptsRemaining === 'number' && err.attemptsRemaining > 0) {
          setAttemptsLeft({
            remaining: err.attemptsRemaining,
            max: err.maxAttempts ?? 5,
          });
        } else {
          setAttemptsLeft(null);
        }
        if (err.retryAfterSeconds && err.retryAfterSeconds > 0) {
          const until = err.lockedUntil
            ? Date.parse(err.lockedUntil)
            : Date.now() + err.retryAfterSeconds * 1000;
          if (Number.isFinite(until) && until > Date.now()) {
            setLockedUntilMs(until);
            setLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
            try {
              window.sessionStorage.setItem(LOCK_STORAGE_KEY, String(until));
            } catch {
              // Ignore
            }
          }
        }
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Could not sign in right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-hills-canvas lg:flex-row">
      {/* Brand Panel */}
      <div className="flex flex-col justify-between border-b border-hills-border bg-white px-6 py-8 lg:w-[46%] lg:border-b-0 lg:border-r lg:px-12 lg:py-12">
        <div className="mx-auto flex w-full max-w-md flex-col items-center text-center lg:my-auto">
          <img
            src={resolveAdminAsset('/brand/organic-hills-banner.png')}
            alt="Organic HILLS — Gaay Mata logo and motto"
            className="h-44 w-auto object-contain sm:h-56"
          />
          <h1 className="mt-4 text-2xl font-bold tracking-tight text-hills-text sm:text-3xl">
            Milk Mania · Super Admin
          </h1>
          <p className="mt-2 text-sm font-medium text-hills-green">
            || सर्वे संतु निरामया ||
          </p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-hills-secondary">
            Manage delivery areas on the map, approve customers, update milk sizes, track daily supply, and review payments cleanly in one place.
          </p>
        </div>

        <div className="mt-8 hidden overflow-hidden rounded-xl border border-hills-border/60 lg:block">
          <img
            src={resolveAdminAsset('/brand/organic-hills-horizon.png')}
            alt="Organic HILLS rolling hills"
            className="h-20 w-full object-cover object-center"
          />
        </div>
      </div>

      {/* Login Form Card */}
      <div className="flex flex-1 items-center justify-center px-4 py-10 sm:px-8">
        <div className="w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <img
              src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS emblem"
              className="h-11 w-11 rounded-xl border border-hills-border bg-white object-contain p-0.5 lg:hidden"
            />
            <div>
              <h2 className="text-xl font-bold text-hills-text">
                Sign in to Super Admin
              </h2>
              <p className="mt-0.5 text-sm text-hills-secondary">
                Use your Organic HILLS™ administrator account
              </p>
            </div>
          </div>

          {lockSecondsLeft > 0 ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950"
            >
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Login temporarily paused ({formatCountdown(lockSecondsLeft)})
                </p>
                <p className="text-xs text-amber-900">
                  {errorMsg ?? 'Too many incorrect attempts. Please wait for the timer to finish before trying again.'}
                </p>
              </div>
            </div>
          ) : errorMsg ? (
            <div
              role="alert"
              className="mt-5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900 space-y-1.5"
            >
              <p>{errorMsg}</p>
              {attemptsLeft ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-xs font-bold text-red-800">
                  Attempts left: {attemptsLeft.remaining} of {attemptsLeft.max}
                </div>
              ) : null}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label
                htmlFor="login-identifier"
                className="block text-sm font-medium text-hills-text"
              >
                Email or phone number
              </label>
              <input
                id="login-identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="admin@organichills.in"
                className="mt-1.5 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
              />
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label
                  htmlFor="login-password"
                  className="block text-sm font-medium text-hills-text"
                >
                  Password
                </label>
                {capsLockOn ? (
                  <span className="text-xs font-medium text-amber-700">
                    Caps Lock is on
                  </span>
                ) : null}
              </div>
              <div className="relative mt-1.5">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  onKeyUp={handleKeyEvent}
                  onKeyDown={handleKeyEvent}
                  placeholder="Enter your password"
                  className="w-full rounded-xl border border-hills-border bg-white py-2.5 pl-3.5 pr-11 text-sm text-hills-text placeholder:text-hills-muted focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  aria-pressed={showPassword}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-hills-muted transition hover:bg-hills-subtle hover:text-hills-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hills-green"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {mfaRequired ? (
              <div className="rounded-xl border border-emerald-200 bg-hills-green-soft/40 p-3.5">
                <label
                  htmlFor="login-totp"
                  className="block text-sm font-medium text-hills-text"
                >
                  Two-Step Verification Code
                </label>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  Enter the 6-digit code from your authenticator app or one of your backup codes.
                </p>
                <input
                  id="login-totp"
                  name="totpCode"
                  type="text"
                  inputMode="text"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  placeholder="123456 or ABCD-EFGH"
                  className="mt-2 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm font-mono tracking-wider text-hills-text placeholder:font-sans placeholder:tracking-normal placeholder:text-hills-muted focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
                />
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting || lockSecondsLeft > 0}
              className="mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-hills-green-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hills-green focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-65"
            >
              {lockSecondsLeft > 0 ? (
                <>
                  <Clock className="h-4 w-4" />
                  Try again in {formatCountdown(lockSecondsLeft)}
                </>
              ) : submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Signing in...
                </>
              ) : (
                <>
                  <Lock className="h-4 w-4" />
                  Sign in
                </>
              )}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-hills-muted">
            Need help signing in? Contact your Organic HILLS™ system owner to reset your account access.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-hills-canvas text-sm text-hills-secondary">
          Loading sign-in screen...
        </div>
      }
    >
      <LoginFormInner />
    </Suspense>
  );
}
