'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { ROLE_LABELS } from '@/lib/copy';
import { resolveAdminAsset } from '@/lib/env';
import { useAuth } from '@/lib/auth-context';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const { user, status, authError, logout, refreshUser } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    if (status === 'unauthenticated') {
      const next = pathname && pathname !== '/' ? `?next=${encodeURIComponent(pathname)}` : '';
      router.replace(`/login${next}`);
    }
  }, [status, pathname, router]);

  if (status === 'loading' || status === 'unauthenticated') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-hills-canvas p-6">
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-hills-border bg-hills-surface px-8 py-7 shadow-sm">
          <img
            src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
            alt="Organic HILLS"
            className="h-14 w-14 rounded-xl object-contain"
          />
          <div className="text-center">
            <p className="text-sm font-semibold text-hills-text">Organic HILLS™</p>
            <p className="mt-1 text-xs text-hills-muted">Checking your session...</p>
          </div>
          <div className="h-1.5 w-36 overflow-hidden rounded-full bg-hills-subtle">
            <div className="h-full w-1/2 animate-pulse rounded-full bg-hills-green" />
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-hills-canvas p-4">
        <div className="w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-6 text-center shadow-sm">
          <img
            src={resolveAdminAsset('/brand/organic-hills-emblem-square-512.png')}
            alt="Organic HILLS"
            className="mx-auto h-14 w-14 rounded-xl object-contain"
          />
          <h1 className="mt-4 text-lg font-semibold text-hills-text">
            Could not verify your session
          </h1>
          <p className="mt-2 text-sm text-hills-secondary">
            {authError ?? 'Too many requests or a temporary connection issue. Please try again.'}
          </p>
          <button
            type="button"
            disabled={retrying}
            onClick={async () => {
              setRetrying(true);
              try {
                await refreshUser();
              } finally {
                setRetrying(false);
              }
            }}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
            {retrying ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      </div>
    );
  }

  if (status === 'wrong_role' && user) {
    const roleName = ROLE_LABELS[user.role] ?? 'another account';
    return (
      <div className="flex min-h-screen items-center justify-center bg-hills-canvas p-4">
        <div className="w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-6 text-center shadow-lg">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-semibold text-hills-text">
            Super Admin Portal Only
          </h1>
          <p className="mt-2 text-sm text-hills-secondary">
            You are currently signed in as <strong>{user.fullName}</strong> ({roleName}). This portal is only for Super Admin team members.
          </p>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-hills-green px-4 py-2.5 text-sm font-medium text-white hover:bg-hills-green-hover"
          >
            <LogOut className="h-4 w-4" />
            Sign out & switch account
          </button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
