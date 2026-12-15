'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Lock } from 'lucide-react';
import {
  getSectionsForPanel,
  resolveSectionForRoute,
} from '@milkmania/shared';
import { useAuthority } from '@/lib/use-authority';

export function VendorSectionGuard({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { canRead, canWrite, canEdit, canDelete } = useAuthority();
  const matched = resolveSectionForRoute('VENDOR', pathname);

  if (matched && !canRead(matched.key)) {
    const firstAllowed = getSectionsForPanel('VENDOR').find((s) =>
      canRead(s.key),
    );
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
            Viewing <strong>{matched.label}</strong> is currently turned off for your vendor account by your Super Admin.
          </p>
          {firstAllowed ? (
            <Link
              href={firstAllowed.routes[0] ?? '/'}
              className="mt-5 inline-flex items-center rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover"
            >
              Open {firstAllowed.label}
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  const supportsMutation = Boolean(
    matched &&
      (matched.supported.write ||
        matched.supported.edit ||
        matched.supported.delete),
  );
  const readOnly = Boolean(
    matched &&
      supportsMutation &&
      !canWrite(matched.key) &&
      !canEdit(matched.key) &&
      !canDelete(matched.key),
  );

  return (
    <div className="space-y-4">
      {readOnly && matched ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
          <span className="font-semibold">
            View-Only Mode · {matched.label}
          </span>
          <span className="text-amber-800">
            Super Admin has set this section to read-only. Adding, editing, and removing items are disabled.
          </span>
        </div>
      ) : null}
      {children}
    </div>
  );
}
