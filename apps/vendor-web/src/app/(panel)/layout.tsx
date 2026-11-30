'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CheckCircle2, Droplets, LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function VendorPanelLayout({ children }: { children: React.ReactNode }) {
  const { status, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-hills-canvas text-sm text-hills-secondary">
        Loading Vendor Portal...
      </div>
    );
  }

  if (status !== 'authenticated' || !user) {
    return null;
  }

  const nav = [
    { href: '/', label: 'Daily Dispatch & Demand', icon: Droplets },
    { href: '/reconciliation', label: '0-0 Sheet & Leakage Proofs', icon: CheckCircle2 },
  ];

  return (
    <div className="flex min-h-screen flex-col md:flex-row bg-hills-canvas">
      <aside className="w-full border-b border-hills-border bg-white md:w-64 md:border-b-0 md:border-r">
        <div className="flex items-center gap-3 border-b border-hills-border p-4">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-10 w-10 rounded-lg border border-hills-border object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-hills-text">Organic HILLS™</p>
            <p className="truncate text-xs text-hills-green font-medium">
              {user.vendorProfile?.companyName ?? 'Milk Vendor'}
            </p>
          </div>
        </div>

        <nav className="space-y-1 p-3">
          {nav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === '/'
                ? pathname === '/' || pathname === '/vendor'
                : pathname.endsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-hills-green text-white'
                    : 'text-hills-text hover:bg-hills-subtle'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-hills-border p-3 md:mt-auto">
          <div className="mb-2 px-2 text-xs text-hills-secondary truncate">{user.fullName}</div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            className="flex w-full items-center gap-2 rounded-lg border border-hills-border px-3 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-5 md:p-8">{children}</main>
    </div>
  );
}
