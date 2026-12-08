'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock,
  Globe,
  Leaf,
  LifeBuoy,
  LogOut,
  MapPin,
  Package,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Truck,
  User,
  Wallet,
} from 'lucide-react';
import { formatInrFromMinor, STORE_TRANSLATIONS } from '@milkmania/shared';
import { resolvePublicAsset } from '@/lib/env';
import { useStore } from '@/components/StoreContext';
import { AuthOtpModal } from '@/components/AuthOtpModal';
import { CartCheckoutDrawer } from '@/components/CartCheckoutDrawer';
import { PincodeModal } from '@/components/PincodeModal';

export function FreshnessAnnouncementBar() {
  const { catalog } = useStore();
  const cutoff = catalog?.operationalRules.cutoffLabel ?? '7:00 PM IST';
  const freeThreshold = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;

  return (
    <div className="bg-hills-forest text-emerald-50">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-center gap-x-5 gap-y-1 px-3 py-2 text-[11px] font-medium sm:justify-between sm:px-5 sm:text-xs">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          <span>Farm-fresh morning doorstep drop · 5:30 AM – 7:30 AM</span>
        </div>
        <div className="hidden items-center gap-4 md:flex">
          <span className="inline-flex items-center gap-1 text-amber-200">
            <Clock className="h-3.5 w-3.5" />
            Edit milk plan daily before {cutoff}
          </span>
          {freeThreshold > 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-200">
              <Truck className="h-3.5 w-3.5" />
              Free store delivery above {formatInrFromMinor(freeThreshold)}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function StoreHeader() {
  const pathname = usePathname();
  const {
    user,
    locale,
    setLocale,
    checkedPincode,
    totalCartCount,
    openCart,
    openAuthModal,
    openPincodeModal,
    signOut,
  } = useStore();

  const t = STORE_TRANSLATIONS[locale];
  const isHome = pathname === '/' || pathname === '/store';
  const isMilkPlan = pathname.includes('/milk-plan');
  const isOrders = pathname.includes('/orders');
  const isReviews = pathname.includes('/reviews');
  const isSupport = pathname.includes('/support');

  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const ordersNavLabel =
    locale === 'gu' ? 'ઓર્ડર અને વોલેટ' : locale === 'hi' ? 'ऑर्डर और वॉलेट' : 'Orders & Wallet';
  const reviewsNavLabel =
    locale === 'gu' ? 'રિવ્યુ' : locale === 'hi' ? 'रिव्यू' : 'Reviews';

  const navItems = [
    { href: '/', label: t.farmStore, active: isHome },
    { href: '/milk-plan', label: t.milkCalendar, active: isMilkPlan },
    { href: '/orders', label: ordersNavLabel, active: isOrders },
    { href: '/reviews', label: reviewsNavLabel, active: isReviews },
    { href: '/support', label: t.billsHelp, active: isSupport },
  ];

  const locationLabel = checkedPincode
    ? checkedPincode.serviceable
      ? `${checkedPincode.areaName || checkedPincode.zoneName || checkedPincode.city || checkedPincode.pincode}`
      : `${checkedPincode.pincode} (Waitlist)`
    : 'Check Area';

  const accountDisplayName = user
    ? user.fullName.trim() === '' || user.fullName === 'Organic HILLS Customer'
      ? 'Account'
      : user.fullName.trim().split(/\s+/)[0]
    : '';

  return (
    <header className="sticky top-0 z-30 border-b border-hills-border/80 bg-hills-canvas/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-3 sm:h-[72px] sm:gap-3 sm:px-4">
        {/* Brand + Pincode Location Pill */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          <Link href="/" className="flex shrink-0 items-center gap-2 group sm:gap-2.5">
            <img
              src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS"
              className="h-8 w-8 shrink-0 rounded-xl border border-hills-border bg-white object-contain p-0.5 shadow-soft transition group-hover:scale-105 sm:h-10 sm:w-10"
            />
            <div className="min-w-0 leading-tight">
              <p className="font-display whitespace-nowrap text-[14px] font-bold tracking-tight text-hills-brown sm:text-lg">
                Organic HILLS™
              </p>
              <p className="hidden text-[10px] font-semibold text-hills-green sm:block">
                || सर्वे संतु निरामया ||
              </p>
            </div>
          </Link>

          <button
            type="button"
            onClick={openPincodeModal}
            title="Set or check your delivery pincode"
            className={`hidden shrink-0 items-center gap-1 rounded-full border px-2.5 py-1.5 text-xs font-semibold transition sm:inline-flex ${
              checkedPincode?.serviceable
                ? 'border-emerald-200 bg-hills-green-soft/80 text-hills-forest hover:bg-hills-green-soft'
                : 'border-hills-border bg-white text-hills-secondary hover:border-hills-green/50 hover:text-hills-text'
            }`}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0 text-hills-green" />
            <span className="max-w-[96px] truncate">{locationLabel}</span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-60" />
          </button>
        </div>

        {/* Center Desktop Navigation (xl+ single-line, zero wrap) */}
        <nav
          aria-label="Storefront navigation"
          className="hidden shrink-0 items-center gap-0.5 xl:flex"
        >
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-semibold transition ${
                item.active
                  ? 'bg-hills-green-soft text-hills-forest'
                  : 'text-hills-secondary hover:bg-hills-subtle/70 hover:text-hills-text'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Right Utility Actions */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          {/* Compact mobile pincode trigger */}
          <button
            type="button"
            onClick={openPincodeModal}
            aria-label="Check delivery pincode"
            className="inline-flex items-center justify-center rounded-xl border border-hills-border bg-white p-1.5 text-hills-green hover:bg-hills-subtle sm:hidden"
          >
            <MapPin className="h-4 w-4" />
          </button>

          {/* Language Switcher */}
          <button
            type="button"
            onClick={() => setLocale(locale === 'en' ? 'gu' : locale === 'gu' ? 'hi' : 'en')}
            title="Switch language (English / ગુજરાતી / हिन्दी)"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-hills-border bg-white px-2 py-1.5 text-[11px] font-bold text-hills-brown transition hover:bg-hills-subtle sm:px-2.5 sm:text-xs"
          >
            <Globe className="hidden h-3.5 w-3.5 text-hills-green sm:inline" />
            <span>{locale === 'en' ? 'EN' : locale === 'gu' ? 'ગુજ' : 'हिं'}</span>
          </button>

          {/* Wallet Pill */}
          {user?.customerProfile ? (
            <Link
              href="/orders"
              title="Wallet Balance & Payments"
              className="hidden shrink-0 items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-bold text-emerald-900 transition hover:bg-emerald-100 md:inline-flex"
            >
              <Wallet className="h-3.5 w-3.5 text-hills-green" />
              <span className="whitespace-nowrap tabular-nums">
                {formatInrFromMinor(user.customerProfile.balanceMinor)}
              </span>
            </Link>
          ) : null}

          {/* Basket Button */}
          <button
            type="button"
            onClick={openCart}
            aria-label="Open farm basket"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-hills-border bg-white px-2 py-1.5 text-xs font-bold text-hills-text shadow-soft transition hover:border-hills-green/50 hover:bg-hills-green-soft/40 sm:px-3 sm:text-xs"
          >
            <ShoppingBag className="h-4 w-4 shrink-0 text-hills-green" />
            <span className="hidden whitespace-nowrap min-[440px]:inline">{t.cart}</span>
            {totalCartCount > 0 ? (
              <span className="rounded-full bg-hills-green px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-white tabular-nums">
                {totalCartCount}
              </span>
            ) : null}
          </button>

          {/* Auth Controls */}
          {user ? (
            <div className="flex shrink-0 items-center gap-1">
              <Link
                href="/orders"
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green-soft px-2.5 py-1.5 text-xs font-bold text-hills-forest transition hover:bg-emerald-100"
              >
                <User className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                <span className="max-w-[68px] truncate whitespace-nowrap">
                  {accountDisplayName}
                </span>
              </Link>
              <button
                type="button"
                disabled={signingOut}
                onClick={() => void handleSignOut()}
                title="Sign out"
                aria-label="Sign out"
                className="inline-flex items-center justify-center rounded-xl border border-hills-border bg-white p-1.5 text-hills-secondary transition hover:border-red-200 hover:bg-red-50 hover:text-hills-danger disabled:opacity-50"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal({ step: 'PHONE' })}
              className="whitespace-nowrap rounded-xl bg-hills-green px-2.5 py-1.5 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover sm:px-3.5"
            >
              {t.signIn}
            </button>
          )}
        </div>
      </div>

      {/* Tablet / Compact Laptop Nav Row (visible md..xl when center nav is hidden) */}
      <div className="hidden border-t border-hills-border/60 bg-white/75 px-4 py-1.5 md:flex xl:hidden">
        <div className="mx-auto flex max-w-6xl items-center justify-center gap-2">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`whitespace-nowrap rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                item.active
                  ? 'bg-hills-green-soft text-hills-forest'
                  : 'text-hills-secondary hover:bg-hills-subtle/70'
              }`}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </div>
    </header>
  );
}

export function StoreFooter() {
  const { catalog, openPincodeModal } = useStore();
  const profile = catalog?.businessProfile;
  const cutoff = catalog?.operationalRules.cutoffLabel ?? '7:00 PM IST';

  return (
    <footer className="mt-12 bg-hills-forest text-emerald-50/90">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:py-14">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="space-y-3.5">
            <div className="flex items-center gap-3">
              <img
                src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
                alt="Organic HILLS"
                className="h-11 w-11 rounded-2xl bg-white p-1 object-contain shadow-sm"
              />
              <div>
                <p className="font-display text-lg font-bold text-white">
                  {profile?.businessName ?? 'Organic HILLS™'}
                </p>
                <p className="text-[11px] font-semibold text-amber-300">
                  || सर्वे संतु निरामया ||
                </p>
              </div>
            </div>
            <p className="text-xs leading-relaxed text-emerald-100/80">
              Pure single-origin Gir farm milk, traditionally churned A2 bilona ghee, and seasonal
              organic produce delivered chilled from our farms to your doorstep every morning.
            </p>
            <button
              type="button"
              onClick={openPincodeModal}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
            >
              <MapPin className="h-3.5 w-3.5 text-amber-300" />
              Check Your Delivery Pincode
            </button>
          </div>

          {/* Explore */}
          <div className="space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Explore Farm Store
            </p>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/#milk-pouches" className="hover:text-white hover:underline">
                  Daily Farm Milk Pouches
                </Link>
              </li>
              <li>
                <Link href="/#prepaid-packs" className="hover:text-white hover:underline">
                  Prepaid Milk Saver Packs
                </Link>
              </li>
              <li>
                <Link href="/#farm-catalog" className="hover:text-white hover:underline">
                  Desi Ghee &amp; Organic Produce
                </Link>
              </li>
              <li>
                <Link href="/milk-plan" className="hover:text-white hover:underline">
                  Interactive Milk Calendar
                </Link>
              </li>
              <li>
                <Link href="/reviews" className="hover:text-white hover:underline">
                  Customer Reviews &amp; Stories
                </Link>
              </li>
            </ul>
          </div>

          {/* Customer Care */}
          <div className="space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Account &amp; Support
            </p>
            <ul className="space-y-2 text-xs">
              <li>
                <Link href="/orders" className="hover:text-white hover:underline">
                  Track Orders &amp; Invoices
                </Link>
              </li>
              <li>
                <Link href="/orders" className="hover:text-white hover:underline">
                  Wallet Balance &amp; Vouchers
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-white hover:underline">
                  Monthly Milk Statement PDF
                </Link>
              </li>
              <li>
                <Link href="/support" className="hover:text-white hover:underline">
                  Help Desk &amp; Store Rules
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-white hover:underline">
                  Privacy, Cookies &amp; Permissions
                </Link>
              </li>
            </ul>
          </div>

          {/* Farm Promise & Compliance */}
          <div className="space-y-3">
            <p className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Our Morning Promise
            </p>
            <div className="space-y-2 text-xs text-emerald-100/85">
              <p className="flex items-start gap-2">
                <Leaf className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>Zero preservatives, zero hormones, zero middlemen.</span>
              </p>
              <p className="flex items-start gap-2">
                <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>Pause or edit tomorrow&apos;s milk before {cutoff}.</span>
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" />
                <span>Transparent monthly billing with instant PDF statements.</span>
              </p>
            </div>
            {(profile?.fssaiNumber || profile?.gstNumber) ? (
              <div className="pt-2 flex flex-wrap gap-2">
                {profile.fssaiNumber ? (
                  <span className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-100">
                    FSSAI: {profile.fssaiNumber}
                  </span>
                ) : null}
                {profile.gstNumber ? (
                  <span className="rounded-lg border border-white/15 bg-white/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-100">
                    GSTIN: {profile.gstNumber}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-10 flex flex-col items-center justify-between gap-2 border-t border-white/15 pt-6 text-[11px] text-emerald-200/75 sm:flex-row">
          <p>
            © {new Date().getFullYear()} {profile?.businessName ?? 'Organic HILLS™'}. All rights
            reserved.
          </p>
          <p>Crafted for pure, honest Indian households.</p>
        </div>
      </div>
    </footer>
  );
}

export function StickyMobileCartBar() {
  const { totalCartCount, cartSubtotalMinor, openCart } = useStore();
  if (totalCartCount <= 0) return null;

  return (
    <div className="fixed inset-x-3 bottom-[68px] z-30 md:hidden">
      <button
        type="button"
        onClick={openCart}
        className="flex w-full items-center justify-between rounded-2xl bg-hills-forest px-4 py-3 text-white shadow-elevated transition active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-hills-green text-xs font-extrabold tabular-nums">
            {totalCartCount}
          </span>
          <div className="text-left leading-tight">
            <p className="text-xs font-bold">
              {totalCartCount} {totalCartCount === 1 ? 'item' : 'items'} in basket
            </p>
            <p className="text-[11px] text-emerald-200 tabular-nums">
              {formatInrFromMinor(cartSubtotalMinor)}
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 rounded-xl bg-white/15 px-3 py-1.5 text-xs font-bold">
          View Basket
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      </button>
    </div>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const tabs = [
    {
      href: '/',
      label: 'Store',
      icon: Store,
      active: pathname === '/' || pathname === '/store',
    },
    {
      href: '/milk-plan',
      label: 'Milk Plan',
      icon: CalendarDays,
      active: pathname.includes('/milk-plan'),
    },
    {
      href: '/orders',
      label: 'Orders',
      icon: Package,
      active: pathname.includes('/orders'),
    },
    {
      href: '/reviews',
      label: 'Reviews',
      icon: Star,
      active: pathname.includes('/reviews'),
    },
    {
      href: '/support',
      label: 'Help',
      icon: LifeBuoy,
      active: pathname.includes('/support') || pathname.includes('/privacy'),
    },
  ];

  return (
    <nav
      aria-label="Mobile storefront navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-hills-border bg-white/95 backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 px-1.5 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 text-[11px] font-bold transition ${
                tab.active
                  ? 'bg-hills-green-soft text-hills-forest'
                  : 'text-hills-secondary hover:text-hills-text'
              }`}
            >
              <Icon className={`h-4 w-4 ${tab.active ? 'text-hills-green' : ''}`} />
              <span className="truncate">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

export function StoreShell({
  children,
  mainClassName = 'mx-auto w-full max-w-6xl flex-1 px-3 py-6 sm:px-4 sm:py-8',
}: {
  children: React.ReactNode;
  mainClassName?: string;
}) {
  const { totalCartCount } = useStore();
  return (
    <div
      className={`min-h-screen flex flex-col ${
        totalCartCount > 0 ? 'pb-36 md:pb-0' : 'pb-20 md:pb-0'
      }`}
    >
      <FreshnessAnnouncementBar />
      <StoreHeader />
      <main className={mainClassName}>{children}</main>
      <StoreFooter />
      <StickyMobileCartBar />
      <MobileBottomNav />
      <AuthOtpModal />
      <CartCheckoutDrawer />
      <PincodeModal />
    </div>
  );
}
