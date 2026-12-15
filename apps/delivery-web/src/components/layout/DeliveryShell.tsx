'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ClipboardList,
  LogOut,
  ShoppingBag,
  Truck,
  UserCircle,
  UserPlus,
} from 'lucide-react';
import { type AuthoritySectionKey } from '@milkmania/shared';
import { useAuth } from '@/lib/auth-context';
import { useAuthority } from '@/lib/use-authority';
import { deliveryApi } from '@/lib/delivery-api';
import { DeliverySectionGuard } from './DeliverySectionGuard';

const NAV: Array<{
  href: string;
  label: string;
  short: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  authoritySection: AuthoritySectionKey;
  showOrderBadge?: boolean;
}> = [
  { href: '/', label: "Today's Route", short: 'Route', icon: Truck, authoritySection: 'delivery_route' },
  {
    href: '/other-orders',
    label: 'Other Products Orders',
    short: 'Orders',
    icon: ShoppingBag,
    authoritySection: 'delivery_other_orders',
    showOrderBadge: true,
  },
  { href: '/add-customer', label: 'Add Customer', short: 'Add', icon: UserPlus, authoritySection: 'delivery_add_customer' },
  { href: '/submissions', label: 'My Requests', short: 'Requests', icon: ClipboardList, authoritySection: 'delivery_submissions' },
  { href: '/account', label: 'Earnings & Profile', short: 'Account', icon: UserCircle, authoritySection: 'delivery_account' },
];

export function DeliveryShell({ children }: { children: React.ReactNode }) {
  const { status, user, authError, logout, refreshUser } = useAuth();
  const { canRead } = useAuthority();
  const pathname = usePathname();
  const router = useRouter();
  const [activeOtherOrdersCount, setActiveOtherOrdersCount] = useState(0);

  const loadOrderBadge = useCallback(async () => {
    try {
      const res = await deliveryApi.listOtherOrders({ status: 'ACTIVE', limit: 1 });
      setActiveOtherOrdersCount(res.summary.activeCount);
    } catch {
      // Non-fatal sidebar count refresh
    }
  }, []);

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.replace('/login');
    }
  }, [status, router]);

  useEffect(() => {
    if (status !== 'authenticated') return;
    if (!canRead('delivery_other_orders')) {
      setActiveOtherOrdersCount(0);
      return;
    }
    void loadOrderBadge();
    const timer = window.setInterval(() => {
      void loadOrderBadge();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [status, pathname, loadOrderBadge, canRead]);

  if (status === 'loading') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-hills-canvas text-sm text-hills-secondary">
        Loading Delivery Partner Portal...
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-hills-canvas p-6 text-center">
        <p className="text-sm font-medium text-hills-danger">
          {authError ?? 'Could not connect to the server.'}
        </p>
        <button
          type="button"
          onClick={() => void refreshUser()}
          className="rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (status !== 'authenticated' || !user) {
    return null;
  }

  const isActive = (href: string) =>
    href === '/'
      ? pathname === '/' || pathname === '/delivery'
      : pathname.endsWith(href);

  const visibleNav = NAV.filter((item) => canRead(item.authoritySection));
  const currentNavItem = NAV.find((item) => isActive(item.href)) ?? visibleNav[0] ?? NAV[0]!;

  return (
    <div className="flex min-h-screen overflow-x-clip bg-hills-canvas">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-hills-border bg-white md:block">
        <div className="sticky top-0 flex h-screen flex-col">
          <div className="flex shrink-0 items-center gap-3 border-b border-hills-border px-5 py-4">
            <img
              src="/delivery/brand/organic-hills-emblem-square-512.png"
              onError={(e) => {
                e.currentTarget.src = '/brand/organic-hills-emblem-square-512.png';
              }}
              alt="Organic HILLS"
              className="h-10 w-10 rounded-xl border border-hills-border object-contain p-0.5"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold text-hills-brown">
                Organic HILLS™
              </p>
              <p className="truncate text-[11px] font-semibold text-hills-green">
                Delivery Partner
              </p>
            </div>
          </div>

          <nav className="no-scrollbar flex-1 space-y-1 overflow-y-auto p-3">
            {visibleNav.map((item) => {
              const Icon = item.icon;
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold transition ${
                    active
                      ? 'bg-hills-green text-white shadow-sm'
                      : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon className="h-4 w-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.showOrderBadge && activeOtherOrdersCount > 0 ? (
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-amber-100 text-amber-900'
                      }`}
                    >
                      {activeOtherOrdersCount > 99 ? '99+' : activeOtherOrdersCount}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>

          <div className="shrink-0 space-y-2.5 border-t border-hills-border p-4">
            <div className="text-xs">
              <p className="truncate font-bold text-hills-text">{user.fullName}</p>
              <p className="truncate text-hills-muted">
                {user.deliveryBoyProfile?.employeeCode ?? user.phone}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void logout().then(() => router.replace('/login'))}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-hills-border px-3 py-2 text-xs font-semibold text-hills-secondary hover:bg-red-50 hover:text-hills-danger"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content — Mobile App Viewport & Desktop Edge-to-Edge */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0">
        {/* Native-Style Mobile App Top Bar */}
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-hills-border/90 bg-white/95 px-3.5 py-2.5 shadow-[0_1px_4px_rgba(35,26,19,0.05)] backdrop-blur md:hidden">
          <div className="flex min-w-0 items-center gap-2.5">
            <img
              src="/delivery/brand/organic-hills-emblem-square-512.png"
              onError={(e) => {
                e.currentTarget.src = '/brand/organic-hills-emblem-square-512.png';
              }}
              alt="Organic HILLS"
              className="h-9 w-9 shrink-0 rounded-xl border border-hills-border bg-white object-contain p-0.5"
            />
            <div className="min-w-0">
              <p className="truncate text-[15px] font-extrabold leading-tight text-hills-text">
                {currentNavItem.label}
              </p>
              <p className="truncate text-[11px] font-medium leading-tight text-hills-secondary">
                {user.fullName}
                {user.deliveryBoyProfile?.employeeCode
                  ? ` · ${user.deliveryBoyProfile.employeeCode}`
                  : ''}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void logout().then(() => router.replace('/login'))}
            aria-label="Sign out"
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-hills-border bg-hills-canvas/60 px-2.5 text-xs font-semibold text-hills-secondary active:scale-95"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Exit</span>
          </button>
        </header>

        <main className="w-full min-w-0 flex-1 px-3 py-3.5 sm:px-6 sm:py-6 lg:px-8">
          <DeliverySectionGuard>{children}</DeliverySectionGuard>
        </main>
      </div>

      {/* Native-Style Mobile Bottom Tab Bar */}
      <nav
        aria-label="Delivery partner navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-hills-border bg-white/98 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(35,26,19,0.06)] backdrop-blur md:hidden"
      >
        <div
          className="grid w-full px-1 py-1.5"
          style={{ gridTemplateColumns: `repeat(${Math.max(1, visibleNav.length)}, minmax(0, 1fr))` }}
        >
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[10px] font-bold tracking-tight transition active:scale-95 ${
                  active ? 'text-hills-green' : 'text-hills-muted'
                }`}
              >
                <span
                  className={`relative flex h-7 w-11 items-center justify-center rounded-full transition ${
                    active ? 'bg-hills-green-soft text-hills-green' : ''
                  }`}
                >
                  <Icon className="h-[18px] w-[18px]" strokeWidth={active ? 2.4 : 2} />
                  {item.showOrderBadge && activeOtherOrdersCount > 0 ? (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-extrabold text-white shadow-sm">
                      {activeOtherOrdersCount > 9 ? '9+' : activeOtherOrdersCount}
                    </span>
                  ) : null}
                </span>
                <span className="truncate">{item.short}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
