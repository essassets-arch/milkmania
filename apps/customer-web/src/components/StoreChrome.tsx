'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, Globe, LifeBuoy, ShoppingBag, Store, User, Wallet } from 'lucide-react';
import { formatInrFromMinor, STORE_TRANSLATIONS, type StoreLocale } from '@milkmania/shared';
import type { StoreUser } from '@/lib/store-api';

interface StoreHeaderProps {
  user?: StoreUser | null;
  cartCount?: number;
  locale?: StoreLocale;
  onLocaleChange?: (next: StoreLocale) => void;
  onOpenCart?: () => void;
  onOpenAuth?: () => void;
}

export function StoreHeader({
  user,
  cartCount = 0,
  locale = 'en',
  onLocaleChange,
  onOpenCart,
  onOpenAuth,
}: StoreHeaderProps) {
  const pathname = usePathname();
  const t = STORE_TRANSLATIONS[locale];
  const isHome = pathname === '/' || pathname === '/store';
  const isMilkPlan = pathname.includes('/milk-plan');
  const isSupport = pathname.includes('/support');

  return (
    <header className="sticky top-0 z-30 border-b border-hills-border bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-3 sm:h-16 sm:gap-3 sm:px-4">
        <Link href="/" className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-2.5">
          <img
            src="/brand/organic-hills-emblem-square-512.png"
            alt="Organic HILLS"
            className="h-8 w-8 shrink-0 rounded-lg border border-hills-border bg-white object-contain p-0.5 sm:h-10 sm:w-10 sm:rounded-xl"
          />
          <div className="min-w-0 leading-tight">
            <p className="whitespace-nowrap text-sm font-extrabold tracking-tight text-hills-brown sm:text-base">
              Organic HILLS™
            </p>
            <p className="hidden text-[10px] font-semibold text-hills-green sm:block">
              || सर्वे संतु निरामया ||
            </p>
          </div>
        </Link>

        <nav className="hidden items-center gap-6 text-sm font-medium text-hills-secondary md:flex">
          <Link
            href="/"
            className={isHome ? 'font-semibold text-hills-green' : 'hover:text-hills-green'}
          >
            Farm Store
          </Link>
          <Link
            href="/milk-plan"
            className={isMilkPlan ? 'font-semibold text-hills-green' : 'hover:text-hills-green'}
          >
            Daily Milk Calendar
          </Link>
          <Link
            href="/support"
            className={isSupport ? 'font-semibold text-hills-green' : 'hover:text-hills-green'}
          >
            Help, Bills &amp; Rules
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          {onLocaleChange ? (
            <button
              type="button"
              onClick={() =>
                onLocaleChange(locale === 'en' ? 'gu' : locale === 'gu' ? 'hi' : 'en')
              }
              title="Switch language (English / ગુજરાતી / हिन्दी)"
              className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2 py-1.5 text-[11px] font-bold text-hills-brown hover:bg-hills-subtle sm:px-2.5 sm:text-xs"
            >
              <Globe className="h-3.5 w-3.5 text-hills-green" />
              <span>{locale === 'en' ? 'EN' : locale === 'gu' ? 'ગુજ' : 'हिं'}</span>
            </button>
          ) : null}

          {user?.customerProfile ? (
            <Link
              href="/milk-plan"
              title="Prepaid Wallet Balance"
              className="hidden items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-800 sm:inline-flex"
            >
              <Wallet className="h-3.5 w-3.5" />
              <span className="tabular-nums">
                {formatInrFromMinor(user.customerProfile.balanceMinor)}
              </span>
            </Link>
          ) : null}

          {onOpenCart ? (
            <button
              type="button"
              onClick={onOpenCart}
              aria-label="Open shopping cart"
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle sm:gap-2 sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <ShoppingBag className="h-4 w-4 shrink-0 text-hills-green" />
              <span className="hidden min-[390px]:inline">{t.cart}</span>
              {cartCount > 0 ? (
                <span className="rounded-full bg-hills-green px-1.5 py-0.5 text-[11px] font-bold leading-none text-white sm:px-2 sm:text-xs">
                  {cartCount}
                </span>
              ) : null}
            </button>
          ) : null}

          {user ? (
            <Link
              href="/milk-plan"
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green-soft px-2.5 py-1.5 text-xs font-semibold text-hills-green sm:px-3.5 sm:py-2 sm:text-sm"
            >
              <User className="h-4 w-4 shrink-0" />
              <span className="max-w-[78px] truncate sm:max-w-[120px]">
                {user.fullName.split(' ')[0]}
              </span>
            </Link>
          ) : onOpenAuth ? (
            <button
              type="button"
              onClick={onOpenAuth}
              className="whitespace-nowrap rounded-xl bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover sm:px-4 sm:py-2 sm:text-sm"
            >
              Sign In
            </button>
          ) : (
            <Link
              href="/"
              className="whitespace-nowrap rounded-xl bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover sm:px-4 sm:py-2 sm:text-sm"
            >
              Sign In
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const tabs = [
    {
      href: '/',
      label: 'Farm Store',
      icon: Store,
      active: pathname === '/' || pathname === '/store',
    },
    {
      href: '/milk-plan',
      label: 'Milk Calendar',
      icon: CalendarDays,
      active: pathname.includes('/milk-plan'),
    },
    {
      href: '/support',
      label: 'Bills & Help',
      icon: LifeBuoy,
      active: pathname.includes('/support') || pathname.includes('/privacy'),
    },
  ];

  return (
    <nav
      aria-label="Mobile storefront navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-hills-border bg-white/95 backdrop-blur md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-3 px-2 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-semibold transition ${
                tab.active
                  ? 'bg-hills-green-soft text-hills-green'
                  : 'text-hills-secondary hover:text-hills-text'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
