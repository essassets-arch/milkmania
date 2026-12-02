'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { CheckCircle2, Droplets, History, LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';

export default function VendorPanelLayout({ children }: { children: React.ReactNode }) {
  const { status, user, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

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
    { href: '/owner', label: 'Owner Command Center', icon: LayoutDashboard },
    { href: '/history', label: 'Previous Data & History', icon: History },
  ];

  const currentLabel =
    nav.find((item) =>
      item.href === '/' ? pathname === '/' || pathname === '/vendor' : pathname.endsWith(item.href),
    )?.label ?? 'Vendor Portal';

  const sidebarInner = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div>
        <div className="flex items-center gap-2.5 border-b border-hills-border p-4">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-9 w-9 shrink-0 rounded-lg border border-hills-border object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-hills-text">Organic HILLS™</p>
            <p className="truncate text-xs font-medium text-hills-green">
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
                className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-hills-green text-white'
                    : 'text-hills-text hover:bg-hills-subtle'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="border-t border-hills-border p-3">
        <div className="mb-2 truncate px-2 text-xs text-hills-secondary">{user.fullName}</div>
        <button
          type="button"
          onClick={async () => {
            await logout();
            router.replace('/login');
          }}
          className="flex w-full items-center gap-2 rounded-xl border border-hills-border px-3 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen overflow-x-clip bg-hills-canvas">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-hills-border bg-white md:block">
        <div className="sticky top-0 h-screen">{sidebarInner}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Vendor navigation menu"
        >
          <div
            className="fixed inset-0 bg-hills-text/40"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-72 max-w-[85vw] border-r border-hills-border bg-white shadow-2xl">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-3 rounded-lg p-1.5 text-hills-muted hover:bg-hills-subtle"
            >
              <X className="h-5 w-5" />
            </button>
            {sidebarInner}
          </div>
        </div>
      ) : null}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-hills-border bg-white/95 px-3 backdrop-blur md:hidden">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex shrink-0 rounded-lg border border-hills-border p-1.5 text-hills-text hover:bg-hills-subtle"
            >
              <Menu className="h-5 w-5" />
            </button>
            <img
              src="/brand/organic-hills-emblem-square-512.png"
              alt="Organic HILLS"
              className="h-7 w-7 shrink-0 rounded-lg border border-hills-border bg-white object-contain p-0.5"
            />
            <span className="truncate text-sm font-bold text-hills-text">{currentLabel}</span>
          </div>
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/login');
            }}
            aria-label="Sign out"
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-hills-border px-2.5 py-1.5 text-xs font-medium text-hills-secondary hover:bg-hills-subtle"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </header>

        <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 px-3 py-4 sm:px-6 sm:py-6 md:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
