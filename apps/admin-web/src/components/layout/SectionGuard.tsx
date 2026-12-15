'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Lock, ArrowLeft } from 'lucide-react';
import { resolveSectionForRoute } from '@milkmania/shared';
import { useAuth } from '@/lib/auth-context';
import { useAuthority } from '@/lib/use-authority';

export function SectionGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { isSuperAdmin, canRead, isViewOnly } = useAuthority();

  if (!user || isSuperAdmin) {
    return <>{children}</>;
  }

  // /authority is strictly Super Admin only
  if (pathname === '/authority' || pathname.startsWith('/authority/')) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-2xl border border-hills-border bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-hills-text">
            Super Admin Access Only
          </h1>
          <p className="mt-2 text-sm text-hills-secondary">
            Panel Authority settings can only be managed by a Super Admin account.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  const matched = resolveSectionForRoute('ADMIN_STAFF', pathname);
  if (matched && !canRead(matched.key)) {
    return (
      <div className="mx-auto max-w-lg py-12">
        <div className="rounded-2xl border border-hills-border bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-800">
            <Lock className="h-6 w-6" />
          </div>
          <h1 className="mt-4 text-lg font-bold text-hills-text">
            Section Access Turned Off
          </h1>
          <p className="mt-2 text-sm text-hills-secondary">
            Viewing <strong>{matched.label}</strong> is currently turned off for your account by your Super Admin.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Overview
          </Link>
        </div>
      </div>
    );
  }

  const readOnly = matched ? isViewOnly(matched.key) : false;

  return (
    <div className="space-y-4">
      {readOnly && matched ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <span className="font-semibold">
            View-Only Mode · {matched.label}
          </span>
          <span className="text-amber-800">
            Your Super Admin has set this section to read-only. Adding, editing, and removing items are disabled.
          </span>
        </div>
      ) : null}
      {children}
    </div>
  );
}
