'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Eye, EyeOff } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';

const LOCK_STORAGE_KEY = 'oh_login_lock_vendor';

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export default function VendorLoginPage() {
  const { status, login } = useAuth();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      // Ignore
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
        setError(null);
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
      router.replace('/');
    }
  }, [status, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || lockSecondsLeft > 0) return;
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      try {
        window.sessionStorage.removeItem(LOCK_STORAGE_KEY);
      } catch {
        // Ignore
      }
      router.replace('/');
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(err.userMessage);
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
      } else {
        setError(err instanceof Error ? err.message : 'Sign in failed. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-hills-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-hills-border bg-white p-8 shadow-sm">
        <div className="flex flex-col items-center text-center">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-16 w-16 rounded-2xl border border-hills-border object-contain p-1"
          />
          <p className="mt-3 text-xs font-bold tracking-wider text-hills-green uppercase">
            Organic HILLS™ • Milk Vendor Portal
          </p>
          <h1 className="mt-1 text-2xl font-bold text-hills-text">Sign in to Vendor Desk</h1>
          <p className="mt-1 text-sm text-hills-secondary">
            Manage daily bulk milk imports, partner dispatch, and 0-0 leakage checks.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {lockSecondsLeft > 0 ? (
            <div className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-3 text-sm text-amber-950">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  Login temporarily paused ({formatCountdown(lockSecondsLeft)})
                </p>
                <p className="text-xs text-amber-900">
                  {error ?? 'Too many incorrect attempts. Please wait for the timer to finish.'}
                </p>
              </div>
            </div>
          ) : error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 space-y-1.5">
              <p>{error}</p>
              {attemptsLeft ? (
                <div className="inline-flex items-center gap-1.5 rounded-full border border-red-300 bg-white px-2.5 py-0.5 text-xs font-bold text-red-800">
                  Attempts left: {attemptsLeft.remaining} of {attemptsLeft.max}
                </div>
              ) : null}
            </div>
          ) : null}

          <div>
            <label htmlFor="vendor-id" className="block text-sm font-medium text-hills-text">
              Email or phone number
            </label>
            <input
              id="vendor-id"
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="vendor@organichills.in"
              className="mt-1 w-full rounded-lg border border-hills-border px-3.5 py-2.5 text-sm focus:border-hills-green focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="vendor-pw" className="block text-sm font-medium text-hills-text">
              Password
            </label>
            <div className="relative mt-1">
              <input
                id="vendor-pw"
                type={showPassword ? 'text' : 'password'}
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full rounded-lg border border-hills-border px-3.5 py-2.5 pr-10 text-sm focus:border-hills-green focus:outline-none"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-hills-secondary hover:text-hills-text"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || lockSecondsLeft > 0}
            className="w-full rounded-lg bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
          >
            {lockSecondsLeft > 0
              ? `Try again in ${formatCountdown(lockSecondsLeft)}`
              : submitting
                ? 'Signing in...'
                : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
