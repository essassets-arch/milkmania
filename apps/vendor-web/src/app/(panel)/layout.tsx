'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BellRing,
  CheckCircle2,
  Droplets,
  History,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { type AuthoritySectionKey } from '@milkmania/shared';
import { useAuth } from '@/lib/auth-context';
import { useAuthority } from '@/lib/use-authority';
import { vendorOpsApi } from '@/lib/vendor-api';
import { VendorSectionGuard } from '@/components/layout/VendorSectionGuard';

export default function VendorPanelLayout({ children }: { children: React.ReactNode }) {
  const { status, user, logout } = useAuth();
  const { canRead } = useAuthority();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [alertBadge, setAlertBadge] = useState<{ total: number; critical: number }>({
    total: 0,
    critical: 0,
  });

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  const fetchAlertCount = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await vendorOpsApi.getAlerts(signal);
      setAlertBadge({ total: res.summary.total, critical: res.summary.critical });
    } catch {
      // Non-fatal sidebar badge fetch
    }
  }, []);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!canRead('vendor_alerts')) {
      setAlertBadge({ total: 0, critical: 0 });
      return;
    }
    const ctrl = new AbortController();
    void fetchAlertCount(ctrl.signal);
    const timer = window.setInterval(() => {
      void fetchAlertCount();
    }, 60_000);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
    };
  }, [status, fetchAlertCount, pathname, canRead]);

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

  const allNav: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    authoritySection: AuthoritySectionKey;
    badge?: number;
    urgent?: boolean;
  }> = [
    { href: '/', label: 'Daily Dispatch & Demand', icon: Droplets, authoritySection: 'vendor_dispatch' },
    {
      href: '/alerts',
      label: 'Alerts',
      icon: BellRing,
      authoritySection: 'vendor_alerts',
      badge: alertBadge.total,
      urgent: alertBadge.critical > 0,
    },
    { href: '/reconciliation', label: '0-0 Sheet & Leakage', icon: CheckCircle2, authoritySection: 'vendor_reconciliation' },
    { href: '/zones', label: 'Delivery Areas (Map)', icon: MapPin, authoritySection: 'vendor_zones' },
    { href: '/customers', label: 'Customers', icon: Users, authoritySection: 'vendor_customers' },
    { href: '/delivery-boys', label: 'Delivery Partners', icon: Truck, authoritySection: 'vendor_delivery_boys' },
    { href: '/owner', label: 'Owner Command Center', icon: LayoutDashboard, authoritySection: 'vendor_owner' },
    { href: '/history', label: 'Previous Data & History', icon: History, authoritySection: 'vendor_history' },
  ];

  const nav = allNav.filter((item) => canRead(item.authoritySection));

  const isNavActive = (href: string) =>
    href === '/' ? pathname === '/' || pathname === '/vendor' : pathname.endsWith(href);

  const currentLabel = nav.find((item) => isNavActive(item.href))?.label ?? 'Vendor Portal';

  const sidebarInner = (
    <div className="flex h-full flex-col justify-between bg-white">
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-2.5 border-b border-hills-border p-4">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-9 w-9 shrink-0 rounded-lg border border-hills-border object-contain p-0.5"
          />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-hills-text">Organic HILLS™</p>
            <p className="truncate text-xs font-medium text-hills-green">
              {user.vendorProfile?.companyName ?? user.fullName ?? 'Milk Vendor'}
            </p>
          </div>
        </div>

        <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto p-3">
          {nav.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-hills-green text-white shadow-sm'
                    : 'text-hills-text hover:bg-hills-subtle'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.badge && item.badge > 0 ? (
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                      active
                        ? 'bg-white/20 text-white'
                        : item.urgent
                          ? 'bg-red-100 text-hills-danger'
                          : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="shrink-0 border-t border-hills-border p-3">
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

      {/* Main Content — Full Edge-to-Edge Width */}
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
          <div className="flex items-center gap-1.5">
            {alertBadge.total > 0 ? (
              <Link
                href="/alerts"
                className="inline-flex items-center gap-1 rounded-lg bg-red-50 px-2 py-1 text-xs font-bold text-hills-danger"
              >
                <BellRing className="h-3.5 w-3.5" />
                {alertBadge.total}
              </Link>
            ) : null}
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
          </div>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
          <VendorSectionGuard>{children}</VendorSectionGuard>
        </main>
      </div>
    </div>
  );
}
