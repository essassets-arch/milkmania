'use client';

import React from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { ROLE_LABELS } from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';

export default function SettingsPage() {
  const { user, logout } = useAuth();
  const router = useRouter();

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Account & Settings
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Signed-in administrator profile and Organic HILLS™ portal details
        </p>
      </div>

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
