'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function VendorLoginPage() {
  const { status, login } = useAuth();
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (status === 'authenticated') {
      router.replace('/');
    }
  }, [status, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier.trim(), password);
      router.replace('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed. Please try again.');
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
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
              {error}
            </div>
          )}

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
            disabled={submitting}
            className="w-full rounded-lg bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
          >
            {submitting ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
