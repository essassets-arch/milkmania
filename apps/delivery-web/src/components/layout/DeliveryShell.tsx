'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  ClipboardList,
  LogOut,
  MapPin,
  ShoppingBag,
  Truck,
  UserCircle,
  UserPlus,
} from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { deliveryApi } from '@/lib/delivery-api';

const NAV = [
  { href: '/', label: "Today's Route", short: 'Route', icon: Truck },
  {
    href: '/other-orders',
    label: 'Other Products Orders',
    short: 'Orders',
    icon: ShoppingBag,
    showOrderBadge: true,
  },
  { href: '/add-customer', label: 'Add Customer', short: 'Add', icon: UserPlus },
  { href: '/submissions', label: 'My Requests', short: 'Requests', icon: ClipboardList },
  { href: '/account', label: 'Earnings & Profile', short: 'Account', icon: UserCircle },
];

export function DeliveryShell({ children }: { children: React.ReactNode }) {
  const { status, user, authError, logout, refreshUser } = useAuth();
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
    void loadOrderBadge();
    const timer = window.setInterval(() => {
      void loadOrderBadge();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [status, pathname, loadOrderBadge]);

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
          className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white"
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
            {NAV.map((item) => {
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

      {/* Main Content — Full Edge-to-Edge Width */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Mobile Top Bar */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-hills-border bg-white/95 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-hills-green" />
            <div>
              <p className="text-sm font-extrabold leading-tight text-hills-brown">
                Organic HILLS Delivery
              </p>
              <p className="text-[11px] font-medium leading-tight text-hills-secondary">
                {user.fullName}
                {user.deliveryBoyProfile?.employeeCode
                  ? ` (${user.deliveryBoyProfile.employeeCode})`
                  : ''}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void logout().then(() => router.replace('/login'))}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border px-2.5 py-1.5 text-xs font-semibold text-hills-secondary hover:text-hills-danger"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </header>

        <main className="w-full min-w-0 flex-1 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Delivery partner navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-hills-border bg-white/95 backdrop-blur md:hidden"
      >
        <div className="grid w-full grid-cols-5 px-1.5 py-1.5">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-hills-green-soft text-hills-green'
                    : 'text-hills-secondary'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.short}</span>
                {item.showOrderBadge && activeOtherOrdersCount > 0 ? (
                  <span className="absolute right-2 top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-amber-600 px-1 text-[9px] font-bold text-white">
                    {activeOtherOrdersCount > 9 ? '9+' : activeOtherOrdersCount}
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
