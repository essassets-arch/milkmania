'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowRight,
  ArrowUp,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe,
  Headphones,
  Leaf,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  MessageCircle,
  Package,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { formatInrFromMinor, STORE_TRANSLATIONS } from '@milkmania/shared';
import { resolvePublicAsset } from '@/lib/env';
import type { PublicCatalogProduct } from '@/lib/store-api';
import { resolveProductDisplayImage } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { AuthOtpModal } from '@/components/AuthOtpModal';
import { CartCheckoutDrawer } from '@/components/CartCheckoutDrawer';
import { PincodeModal } from '@/components/PincodeModal';

export function FreshnessAnnouncementBar() {
  const { catalog, locale, setLocale, checkedPincode, openPincodeModal } = useStore();
  const cutoff = catalog?.operationalRules.cutoffLabel ?? '7:00 PM IST';
  const freeThreshold = catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;

  const items = [
    freeThreshold > 0
      ? `Free Delivery on Store Orders above ${formatInrFromMinor(freeThreshold)}`
      : 'Free Morning Farm-to-Doorstep Delivery',
    'Fresh Gir Cow A2 Milk Dropped Daily 5:30 AM – 7:30 AM',
    `Pause or Edit Milk Calendar Daily Before ${cutoff}`,
    '100% Pure Single-Origin Farm Produce · Zero Preservatives',
  ];

  const locationLabel = checkedPincode
    ? checkedPincode.serviceable
      ? checkedPincode.areaName || checkedPincode.zoneName || checkedPincode.city || checkedPincode.pincode
      : `${checkedPincode.pincode} (Waitlist)`
    : 'Check Delivery Area';

  return (
    <div className="bg-[#00422B] text-white">
      <div className="mx-auto flex h-9 max-w-[1380px] items-center justify-between gap-4 px-3 sm:px-6">
        {/* Left: Smooth Freshness Ticker */}
        <div className="min-w-0 flex-1 overflow-hidden">
          <div className="animate-oh-marquee flex w-max items-center gap-8 whitespace-nowrap text-[11px] font-medium tracking-wide text-emerald-50/95 sm:text-xs">
            {[...items, ...items].map((msg, idx) => (
              <span key={idx} className="inline-flex items-center gap-3">
                <span>{msg}</span>
                <span className="text-[#F2B84B]" aria-hidden="true">
                  •
                </span>
              </span>
            ))}
          </div>
        </div>

        {/* Right Desktop Utility Strip (Pincode · Help · Language) */}
        <div className="hidden shrink-0 items-center gap-3.5 border-l border-white/15 pl-4 text-[11px] font-semibold lg:flex">
          <button
            type="button"
            onClick={openPincodeModal}
            title="Set or check your delivery pincode"
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-emerald-50 transition hover:bg-white/20"
          >
            <MapPin className="h-3 w-3 shrink-0 text-[#F2B84B]" />
            <span className="max-w-[130px] truncate">{locationLabel}</span>
            <ChevronDown className="h-3 w-3 shrink-0 opacity-75" />
          </button>

          <Link
            href="/support"
            className="inline-flex items-center gap-1 whitespace-nowrap text-emerald-100/90 transition hover:text-white"
          >
            <Headphones className="h-3 w-3" />
            <span>Help Desk</span>
          </Link>

          <button
            type="button"
            onClick={() => setLocale(locale === 'en' ? 'gu' : locale === 'gu' ? 'hi' : 'en')}
            title="Switch language (English / ગુજરાતી / हिन्दी)"
            className="inline-flex items-center gap-1 rounded-full border border-white/20 px-2 py-0.5 text-[11px] font-bold text-white transition hover:bg-white/15"
          >
            <Globe className="h-3 w-3 text-[#F2B84B]" />
            <span>{locale === 'en' ? 'EN' : locale === 'gu' ? 'ગુજ' : 'हिं'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

function PredictiveSearchModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { catalog, cart, adjustCart } = useStore();
  const [query, setQuery] = useState('');

  const matchingProducts = useMemo<PublicCatalogProduct[]>(() => {
    const all = catalog?.products ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 6);
    return all
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryLabel.toLowerCase().includes(q) ||
          p.unitLabel.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q),
      )
      .slice(0, 8);
  }, [catalog?.products, query]);

  const matchingPouches = useMemo(() => {
    const all = catalog?.milkPouches ?? [];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 3);
    return all.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        'milk a2 cow'.includes(q),
    );
  }, [catalog?.milkPouches, query]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#00422B]/50 px-3 pt-16 backdrop-blur-sm sm:pt-24"
      role="dialog"
      aria-modal="true"
      aria-label="Search Organic HILLS store"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-3xl border border-hills-border bg-white shadow-elevated animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-hills-border px-4 py-3.5">
          <Search className="h-5 w-5 shrink-0 text-[#056340]" />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search A2 milk, bilona ghee, vegetables, fruits..."
            aria-label="Search Organic HILLS products"
            className="w-full bg-transparent text-base text-hills-text placeholder:text-hills-muted focus:outline-none sm:text-sm"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="rounded-lg px-2 py-1 text-xs font-semibold text-hills-muted hover:bg-hills-subtle"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="rounded-xl p-1.5 text-hills-muted hover:bg-hills-subtle"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="max-h-[68vh] space-y-5 overflow-y-auto p-4 sm:p-5">
          {matchingPouches.length > 0 ? (
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#056340]">
                Daily Farm Milk Subscriptions
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {matchingPouches.map((pouch) => (
                  <Link
                    key={pouch.id}
                    href="/milk-plan"
                    onClick={onClose}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[#056340]/20 bg-[#FFFFF0] p-3 transition hover:border-[#056340]"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-display text-sm font-semibold italic text-[#056340]">
                        {pouch.name}
                      </p>
                      <p className="text-xs font-bold tabular-nums text-hills-text">
                        {pouch.priceFormatted}
                      </p>
                    </div>
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#A03315] px-3 py-1 text-[11px] font-bold text-white">
                      Milk Plan
                      <ArrowRight className="h-3 w-3" />
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#A03315]">
                {query.trim() ? `Matching Farm Products (${matchingProducts.length})` : 'Popular Farm Essentials'}
              </p>
              <Link
                href={query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop'}
                onClick={onClose}
                className="text-xs font-bold text-[#056340] hover:underline"
              >
                View All in Shop →
              </Link>
            </div>

            {matchingProducts.length === 0 ? (
              <p className="rounded-2xl border border-hills-border bg-hills-subtle/50 p-6 text-center text-sm text-hills-secondary">
                No products matched &ldquo;{query}&rdquo;. Try searching for ghee, paneer, vegetables, or fruits.
              </p>
            ) : (
              <div className="divide-y divide-hills-border/80 rounded-2xl border border-hills-border bg-white">
                {matchingProducts.map((product) => {
                  const imgSrc = resolveProductDisplayImage(product);
                  const qty = cart[product.id] ?? 0;
                  return (
                    <div
                      key={product.id}
                      className="flex items-center justify-between gap-3 p-3 hover:bg-[#FFFFF0]/60"
                    >
                      <Link
                        href={`/shop?q=${encodeURIComponent(product.name)}`}
                        onClick={onClose}
                        className="flex min-w-0 flex-1 items-center gap-3"
                      >
                        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#A03315]/25 bg-[#F5EFE6]">
                          <img
                            src={imgSrc}
                            alt={product.name}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-display text-sm font-semibold italic text-[#056340]">
                            {product.name}
                          </p>
                          <p className="text-xs text-hills-muted">
                            {product.unitLabel} ·{' '}
                            <strong className="tabular-nums text-hills-text">
                              {product.priceFormatted}
                            </strong>
                          </p>
                        </div>
                      </Link>
                      <button
                        type="button"
                        disabled={product.stockQty <= 0}
                        onClick={() =>
                          adjustCart(product.id, product.minOrderQty, product.minOrderQty)
                        }
                        className="btn-terra shrink-0 rounded-xl px-3 py-1.5 text-xs font-bold disabled:opacity-45"
                      >
                        {product.stockQty <= 0
                          ? 'Sold Out'
                          : qty > 0
                            ? `In Cart (${qty})`
                            : 'Add'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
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
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const isShop = pathname.includes('/shop');
  const isMilkPlan = pathname.includes('/milk-plan');
  const isAbout = pathname.includes('/about');
  const isDeliveryAreas = pathname.includes('/delivery-areas');
  const isOrders = pathname.includes('/orders');
  const isReviews = pathname.includes('/reviews');

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    setAccountMenuOpen(false);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const navItems = [
    { href: '/shop', label: 'Shop', active: isShop },
    { href: '/milk-plan', label: 'A2 Milk', active: isMilkPlan },
    { href: '/shop?category=DAIRY', label: 'A2 Ghee', active: false },
    { href: '/about', label: 'About Us', active: isAbout },
    { href: '/delivery-areas', label: 'Delivery Areas', active: isDeliveryAreas },
    { href: '/reviews', label: 'Reviews', active: isReviews },
  ];

  const locationLabel = checkedPincode
    ? checkedPincode.serviceable
      ? `${checkedPincode.areaName || checkedPincode.zoneName || checkedPincode.city || checkedPincode.pincode}`
      : `${checkedPincode.pincode} (Waitlist)`
    : 'Check Area';

  const accountDisplayName = user
    ? user.fullName.trim() === '' || user.fullName === 'Organic HILLS Customer'
      ? 'My Account'
      : user.fullName.trim().split(/\s+/)[0]
    : '';

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-[#E8D9C6] bg-white shadow-[0_2px_14px_rgba(0,66,43,0.05)]">
        <div className="mx-auto flex h-16 max-w-[1380px] items-center justify-between gap-2 px-3 sm:h-[74px] sm:gap-3 sm:px-6">
          {/* Left: Mobile Menu + Brand Lockup */}
          <div className="flex min-w-0 shrink items-center gap-2 sm:shrink-0 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E8D9C6] bg-white text-[#056340] hover:bg-[#FFFFF0] sm:h-10 sm:w-10 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <Link href="/" className="group flex min-w-0 items-center gap-2 sm:shrink-0 sm:gap-2.5">
              <img
                src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
                alt="Organic HILLS"
                className="h-9 w-9 shrink-0 rounded-xl border border-[#E8D9C6] bg-white object-contain p-0.5 shadow-sm transition group-hover:scale-105 sm:h-11 sm:w-11"
              />
              <div className="min-w-0 leading-tight">
                <p className="font-display truncate text-[15px] font-bold tracking-tight text-[#056340] sm:whitespace-nowrap sm:text-[21px]">
                  Organic HILLS™
                </p>
                <p className="hidden text-[9.5px] font-bold tracking-[0.14em] text-[#A03315] sm:block">
                  PURE FARM TO HOME
                </p>
              </div>
            </Link>
          </div>

          {/* Center: Clean, Spacious Desktop Navigation (lg+) — Zero Overflow */}
          <nav
            aria-label="Storefront navigation"
            className="hidden items-center gap-5 lg:flex xl:gap-7"
          >
            {navItems.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`relative whitespace-nowrap py-2 text-[14px] font-semibold tracking-tight transition ${
                  item.active
                    ? 'text-[#A03315] after:absolute after:inset-x-0 after:bottom-0 after:h-[2.5px] after:rounded-full after:bg-[#A03315]'
                    : 'text-[#00422B] hover:text-[#A03315]'
                }`}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          {/* Right: Clean, Minimal Action Cluster (Always 100% Visible) */}
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            {/* Mobile-only Pincode Button (desktop lives cleanly in top green bar) */}
            <button
              type="button"
              onClick={openPincodeModal}
              aria-label="Check delivery pincode"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-[#FFFFF0] text-[#A03315] sm:h-10 sm:w-10 lg:hidden"
            >
              <MapPin className="h-4 w-4" />
            </button>

            {/* Search Button */}
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search products"
              className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full border border-[#E8D9C6] bg-[#FFFFF0]/70 text-xs font-bold text-[#00422B] transition hover:border-[#056340] hover:bg-white hover:text-[#056340] sm:h-10 sm:w-auto sm:px-3 xl:px-4"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="hidden xl:inline">Search</span>
            </button>

            {/* Unified Account + Wallet Dropdown (Signed In) OR Sign In Pill (Guest) */}
            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((o) => !o)}
                  aria-expanded={accountMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#056340]/25 bg-[#E7F4EE] px-1.5 text-xs font-bold text-[#00422B] transition hover:bg-emerald-100 sm:h-10 sm:gap-2 sm:px-3"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#056340] text-[11px] font-extrabold text-white">
                    {(accountDisplayName || 'A').charAt(0).toUpperCase()}
                  </span>
                  <div className="hidden text-left leading-tight sm:block">
                    <p className="max-w-[82px] truncate text-[11px] font-bold text-[#00422B]">
                      {accountDisplayName}
                    </p>
                    {user.customerProfile ? (
                      <p className="text-[10px] font-extrabold tabular-nums text-[#056340]">
                        {formatInrFromMinor(user.customerProfile.balanceMinor)}
                      </p>
                    ) : null}
                  </div>
                  <ChevronDown
                    className={`hidden h-3.5 w-3.5 text-[#056340] transition sm:block ${accountMenuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {accountMenuOpen ? (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setAccountMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="menu"
                      className="absolute right-0 top-12 z-50 w-60 overflow-hidden rounded-2xl border border-[#E8D9C6] bg-white shadow-elevated animate-fade-up"
                    >
                      <div className="border-b border-[#E8D9C6] bg-[#FFFFF0] px-4 py-3">
                        <p className="truncate text-sm font-bold text-[#00422B]">{user.fullName}</p>
                        {user.customerProfile ? (
                          <p className="mt-0.5 flex items-center gap-1.5 text-xs font-bold text-[#056340]">
                            <Wallet className="h-3.5 w-3.5" />
                            Wallet:{' '}
                            <span className="tabular-nums">
                              {formatInrFromMinor(user.customerProfile.balanceMinor)}
                            </span>
                          </p>
                        ) : null}
                      </div>
                      <div className="p-1.5 text-xs font-semibold text-[#101010]">
                        <Link
                          href="/orders"
                          onClick={() => setAccountMenuOpen(false)}
                          className={`flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-[#FFFFF0] ${isOrders ? 'bg-[#E7F4EE] text-[#056340]' : ''}`}
                        >
                          <span className="flex items-center gap-2">
                            <Package className="h-4 w-4 text-[#056340]" />
                            My Orders &amp; Wallet
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
                        </Link>
                        <Link
                          href="/milk-plan"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-[#FFFFF0]"
                        >
                          <span className="flex items-center gap-2">
                            <CalendarDays className="h-4 w-4 text-[#056340]" />
                            Daily Milk Calendar
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
                        </Link>
                        <Link
                          href="/reviews?tab=my"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-[#FFFFF0]"
                        >
                          <span className="flex items-center gap-2">
                            <CheckCircle2 className="h-4 w-4 text-[#056340]" />
                            My Reviews
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
                        </Link>
                        <Link
                          href="/support"
                          onClick={() => setAccountMenuOpen(false)}
                          className="flex items-center justify-between rounded-xl px-3 py-2.5 hover:bg-[#FFFFF0]"
                        >
                          <span className="flex items-center gap-2">
                            <LifeBuoy className="h-4 w-4 text-[#A03315]" />
                            Help &amp; Monthly Bills
                          </span>
                          <ChevronRight className="h-3.5 w-3.5 opacity-40" />
                        </Link>
                      </div>
                      <div className="border-t border-[#E8D9C6] p-1.5">
                        <button
                          type="button"
                          disabled={signingOut}
                          onClick={() => void handleSignOut()}
                          className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-red-700 hover:bg-red-50"
                        >
                          <LogOut className="h-4 w-4" />
                          {signingOut ? 'Signing Out...' : 'Sign Out'}
                        </button>
                      </div>
                    </div>
                  </>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => openAuthModal({ step: 'PHONE' })}
                aria-label={t.signIn}
                className="inline-flex h-9 w-9 items-center justify-center gap-1.5 rounded-full border border-[#056340] bg-white text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white sm:h-10 sm:w-auto sm:px-3.5"
              >
                <User className="h-4 w-4" />
                <span className="hidden sm:inline">{t.signIn}</span>
              </button>
            )}

            {/* Basket CTA Pill (Always Visible & Anchored Right) */}
            <button
              type="button"
              onClick={openCart}
              aria-label="Open farm basket"
              className="relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-[#056340] px-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-[#00422B] sm:h-10 sm:gap-2 sm:px-4"
            >
              <ShoppingBag className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Basket</span>
              {totalCartCount > 0 ? (
                <span className="rounded-full bg-[#A03315] px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-white tabular-nums">
                  {totalCartCount}
                </span>
              ) : null}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Out Menu Drawer */}
      {mobileMenuOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-[#00422B]/50 backdrop-blur-sm lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Storefront menu"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-80 max-w-[85vw] flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-hills-border px-5 py-4">
              <div className="flex items-center gap-2.5">
                <img
                  src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
                  alt="Organic HILLS"
                  className="h-9 w-9 rounded-xl border border-hills-border p-0.5 object-contain"
                />
                <div>
                  <p className="font-display text-base font-bold text-[#056340]">
                    Organic HILLS™
                  </p>
                  <p className="text-[10px] font-semibold text-[#A03315]">PURE FARM TO HOME</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="rounded-xl p-1.5 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-1 overflow-y-auto p-4">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold transition ${
                    item.active
                      ? 'bg-[#FFF0E0] text-[#A03315]'
                      : 'text-[#00422B] hover:bg-hills-subtle'
                  }`}
                >
                  <span>{item.label}</span>
                  <ChevronRight className="h-4 w-4 opacity-50" />
                </Link>
              ))}
              <Link
                href="/support"
                onClick={() => setMobileMenuOpen(false)}
                className="flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-bold text-[#00422B] hover:bg-hills-subtle"
              >
                <span>Help Desk &amp; Monthly Bills</span>
                <ChevronRight className="h-4 w-4 opacity-50" />
              </Link>
            </div>

            <div className="space-y-2.5 border-t border-hills-border bg-[#FFFFF0] p-4">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  openPincodeModal();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#056340]/30 bg-white px-3 py-2.5 text-xs font-bold text-[#056340]"
              >
                <MapPin className="h-4 w-4 text-[#A03315]" />
                Delivering to: {locationLabel}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setLocale(locale === 'en' ? 'gu' : locale === 'gu' ? 'hi' : 'en')
                  }
                  className="flex-1 rounded-xl border border-hills-border bg-white py-2 text-xs font-bold text-[#00422B]"
                >
                  Language: {locale === 'en' ? 'English' : locale === 'gu' ? 'ગુજરાતી' : 'हिन्दी'}
                </button>
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      void handleSignOut();
                    }}
                    className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-hills-danger"
                  >
                    Sign Out
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <PredictiveSearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

export function StoreFooter() {
  const { catalog, openPincodeModal } = useStore();
  const profile = catalog?.businessProfile;
  const [subEmail, setSubEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault();
    if (!subEmail.trim()) return;
    setSubscribed(true);
    setSubEmail('');
  };

  return (
    <footer className="mt-12 bg-[#A2C4ED] text-[#00422B]">
      {/* Top Bento Content Container */}
      <div className="mx-auto max-w-[1380px] px-4 pt-12 sm:px-6 sm:pt-14">
        {/* Top Row: Logo + Newsletter Bar */}
        <div className="flex flex-col items-start justify-between gap-6 pb-8 lg:flex-row lg:items-center">
          <Link href="/" className="flex items-center gap-3">
            <img
              src={resolvePublicAsset('/brand/organic-hills-emblem-square-512.png')}
              alt="Organic HILLS"
              className="h-14 w-14 rounded-2xl border border-white/60 bg-white object-contain p-1 shadow-soft"
            />
            <div>
              <p className="font-display text-2xl font-bold text-[#00422B]">
                {profile?.businessName ?? 'Organic HILLS™'}
              </p>
              <p className="text-xs font-bold tracking-wide text-[#056340]">
                || सर्वे संतु निरामया || · BACK TO PURE LIVING
              </p>
            </div>
          </Link>

          <div className="w-full max-w-lg space-y-2 lg:text-right">
            <p className="text-sm font-semibold text-white drop-shadow-[0_1px_1px_rgba(0,66,43,0.2)]">
              Join our farm family for fresh harvest alerts &amp; seasonal offers.
            </p>
            {subscribed ? (
              <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#056340] shadow-soft">
                <CheckCircle2 className="h-4 w-4 text-[#056340]" />
                Thank you! You&apos;re subscribed to Organic HILLS™ farm updates.
              </div>
            ) : (
              <form
                onSubmit={handleSubscribe}
                className="flex flex-col gap-2 sm:flex-row sm:justify-end"
              >
                <input
                  type="email"
                  required
                  value={subEmail}
                  onChange={(e) => setSubEmail(e.target.value)}
                  placeholder="Enter your email address *"
                  aria-label="Email for newsletter"
                  className="min-h-[44px] flex-1 rounded-full border border-[#00422B] bg-white px-4 py-2 text-sm text-[#101010] placeholder:text-hills-muted focus:outline-none focus:ring-2 focus:ring-[#056340]/30"
                />
                <button
                  type="submit"
                  className="btn-terra min-h-[44px] shrink-0 rounded-full px-6 py-2 text-sm font-bold shadow-soft"
                >
                  Subscribe
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Main 3-Block Bento Row */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Block 1: Dark Forest Green 3-Column Links Card */}
          <div className="grid grid-cols-1 gap-8 rounded-3xl bg-[#056340] p-7 text-white shadow-elevated sm:grid-cols-3 lg:col-span-7 lg:p-9">
            <div className="space-y-3">
              <p className="font-display text-lg font-medium italic text-white">Categories</p>
              <ul className="space-y-2.5 text-sm text-emerald-50/90">
                <li>
                  <Link href="/milk-plan" className="hover:text-amber-200 hover:underline">
                    Fresh A2 Cow Milk
                  </Link>
                </li>
                <li>
                  <Link href="/shop?category=DAIRY" className="hover:text-amber-200 hover:underline">
                    A2 Bilona Ghee &amp; Dairy
                  </Link>
                </li>
                <li>
                  <Link
                    href="/shop?category=VEGETABLES"
                    className="hover:text-amber-200 hover:underline"
                  >
                    Organic Vegetables
                  </Link>
                </li>
                <li>
                  <Link href="/shop?category=FRUITS" className="hover:text-amber-200 hover:underline">
                    Fresh Seasonal Fruits
                  </Link>
                </li>
                <li>
                  <Link href="/#prepaid-packs" className="hover:text-amber-200 hover:underline">
                    Prepaid Saver Packs
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="font-display text-lg font-medium italic text-white">Quick Links</p>
              <ul className="space-y-2.5 text-sm text-emerald-50/90">
                <li>
                  <Link href="/" className="hover:text-amber-200 hover:underline">
                    Home
                  </Link>
                </li>
                <li>
                  <Link href="/shop" className="hover:text-amber-200 hover:underline">
                    Shop All Harvest
                  </Link>
                </li>
                <li>
                  <Link href="/about" className="hover:text-amber-200 hover:underline">
                    About Organic HILLS™
                  </Link>
                </li>
                <li>
                  <Link href="/delivery-areas" className="hover:text-amber-200 hover:underline">
                    Delivery Areas
                  </Link>
                </li>
                <li>
                  <Link href="/reviews" className="hover:text-amber-200 hover:underline">
                    Customer Reviews
                  </Link>
                </li>
                <li>
                  <Link href="/orders" className="hover:text-amber-200 hover:underline">
                    Orders &amp; Wallet
                  </Link>
                </li>
              </ul>
            </div>

            <div className="space-y-3">
              <p className="font-display text-lg font-medium italic text-white">
                Support &amp; Policies
              </p>
              <ul className="space-y-2.5 text-sm text-emerald-50/90">
                <li>
                  <Link href="/support" className="hover:text-amber-200 hover:underline">
                    Help Desk &amp; FAQs
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="hover:text-amber-200 hover:underline">
                    Monthly Milk Bills PDF
                  </Link>
                </li>
                <li>
                  <Link href="/privacy" className="hover:text-amber-200 hover:underline">
                    Privacy &amp; Cookie Policy
                  </Link>
                </li>
                <li>
                  <Link href="/support" className="hover:text-amber-200 hover:underline">
                    Shipping &amp; Return Rules
                  </Link>
                </li>
              </ul>
            </div>
          </div>

          {/* Block 2: White Terracotta-Bordered Farm Contact & FSSAI Card */}
          <div className="flex flex-col justify-between space-y-5 rounded-3xl border border-[#A03315] bg-white p-7 text-[#056340] shadow-soft lg:col-span-4">
            <div className="space-y-3.5 text-sm">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-wider text-[#A03315]">
                  Our Farm Promise
                </p>
                <p className="mt-1 leading-relaxed text-[#00422B]">
                  Single-origin Gir farm milk, traditionally hand-churned A2 Bilona ghee, and clean
                  organic produce chilled within hours of harvest.
                </p>
              </div>
              <div className="space-y-1.5 text-xs font-semibold text-[#00422B]">
                <p className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#A03315]" />
                  <span>Direct Morning Delivery · Gujarat &amp; Partner Cities</span>
                </p>
                <p className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-[#056340]" />
                  <span>Zero Hormones · Zero Adulterants · Zero Middlemen</span>
                </p>
              </div>
            </div>

            <div className="space-y-3 border-t border-hills-border pt-4">
              <button
                type="button"
                onClick={openPincodeModal}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#056340] bg-[#FFFFF0] px-4 py-2 text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
              >
                <MapPin className="h-3.5 w-3.5" />
                Check Your Delivery Pincode
              </button>

              {profile?.fssaiNumber || profile?.gstNumber ? (
                <div className="flex flex-wrap gap-2">
                  {profile.fssaiNumber ? (
                    <span className="rounded-lg border border-[#056340]/25 bg-[#E7F4EE] px-2.5 py-1 text-[11px] font-bold text-[#00422B]">
                      FSSAI: {profile.fssaiNumber}
                    </span>
                  ) : null}
                  {profile.gstNumber ? (
                    <span className="rounded-lg border border-[#056340]/25 bg-[#E7F4EE] px-2.5 py-1 text-[11px] font-bold text-[#00422B]">
                      GSTIN: {profile.gstNumber}
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>

          {/* Block 3: Utility Action Stack (Quick Links + Scroll to Top) */}
          <div className="flex flex-row items-center justify-between gap-3 lg:col-span-1 lg:flex-col">
            <div className="flex flex-row items-center gap-2 rounded-full bg-[#056340] p-2.5 text-white shadow-soft lg:flex-col">
              <Link
                href="/reviews"
                title="Customer Stories & Reviews"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/25"
              >
                <Leaf className="h-4 w-4" />
              </Link>
              <Link
                href="/support"
                title="Customer Support & WhatsApp"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/25"
              >
                <MessageCircle className="h-4 w-4" />
              </Link>
              <Link
                href="/milk-plan"
                title="Daily Milk Calendar"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 transition hover:bg-white/25"
              >
                <CalendarDays className="h-4 w-4" />
              </Link>
            </div>

            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              aria-label="Back to top"
              className="flex h-12 w-12 items-center justify-center rounded-full border border-[#A03315]/40 bg-white text-[#A03315] shadow-soft transition hover:-translate-y-0.5 hover:bg-[#A03315] hover:text-white"
            >
              <ArrowUp className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Seamless Edge-to-Edge Illustrated Farm & Gir Cow Hills Panorama */}
      <div className="relative mt-6 w-full overflow-hidden">
        <div
          className="pointer-events-none absolute inset-x-0 top-0 z-10 h-16 bg-gradient-to-b from-[#A2C4ED] to-transparent"
          aria-hidden="true"
        />
        <img
          src={resolvePublicAsset('/images/footer-farm-panorama.jpg')}
          alt="Organic HILLS Gir cows grazing on sunlit green organic farm hills"
          className="block max-h-[380px] w-full object-cover object-bottom"
        />
        <div className="bg-[#00422B] px-4 py-3 text-center text-[11px] font-medium text-emerald-100/90">
          <div className="mx-auto flex max-w-[1380px] flex-col items-center justify-between gap-1 sm:flex-row">
            <p>
              © {new Date().getFullYear()} {profile?.businessName ?? 'Organic HILLS™'}. All rights
              reserved.
            </p>
            <p>Crafted with purity for honest Indian households.</p>
          </div>
        </div>
      </div>
    </footer>
  );
}

export function FloatingHelpWidget() {
  const { totalCartCount } = useStore();
  return (
    <Link
      href="/support"
      aria-label="Need help? Open Organic HILLS support"
      className={`fixed right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[#25D366] text-white shadow-elevated transition hover:scale-105 active:scale-95 md:bottom-6 md:right-6 md:h-14 md:w-14 ${
        totalCartCount > 0 ? 'bottom-[136px]' : 'bottom-[78px]'
      }`}
    >
      <MessageCircle className="h-6 w-6 fill-current" />
    </Link>
  );
}

export function StickyMobileCartBar() {
  const { totalCartCount, cartSubtotalMinor, openCart } = useStore();
  if (totalCartCount <= 0) return null;

  return (
    <div className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 md:hidden">
      <button
        type="button"
        onClick={openCart}
        className="flex w-full items-center justify-between rounded-2xl bg-[#056340] px-4 py-3 text-white shadow-elevated transition active:scale-[0.99]"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-[#A03315] text-xs font-extrabold tabular-nums">
            {totalCartCount}
          </span>
          <div className="text-left leading-tight">
            <p className="text-xs font-bold">
              {totalCartCount} {totalCartCount === 1 ? 'item' : 'items'} in basket
            </p>
            <p className="text-[11px] text-emerald-100 tabular-nums">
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
      label: 'Home',
      icon: Store,
      active: pathname === '/' || pathname === '/store',
    },
    {
      href: '/shop',
      label: 'Shop',
      icon: ShoppingBag,
      active: pathname.includes('/shop'),
    },
    {
      href: '/milk-plan',
      label: 'A2 Milk',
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
      href: '/support',
      label: 'Help',
      icon: LifeBuoy,
      active:
        pathname.includes('/support') ||
        pathname.includes('/privacy') ||
        pathname.includes('/delivery-areas'),
    },
  ];

  return (
    <nav
      aria-label="Mobile storefront navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-hills-border bg-white/98 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(16,16,16,0.06)] backdrop-blur-md md:hidden"
    >
      <div className="grid w-full grid-cols-5 px-1 py-1.5">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-bold transition ${
                tab.active ? 'text-[#056340]' : 'text-hills-muted'
              }`}
            >
              <span
                className={`flex h-7 w-11 items-center justify-center rounded-full ${
                  tab.active ? 'bg-[#E7F4EE] text-[#056340]' : ''
                }`}
              >
                <Icon className="h-[18px] w-[18px]" strokeWidth={tab.active ? 2.4 : 2} />
              </span>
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
  mainClassName = 'mx-auto w-full max-w-[1380px] flex-1 px-4 py-6 sm:px-6 sm:py-8',
}: {
  children: React.ReactNode;
  mainClassName?: string;
}) {
  const { totalCartCount } = useStore();
  return (
    <div
      className={`flex min-h-screen flex-col bg-white ${
        totalCartCount > 0 ? 'pb-36 md:pb-0' : 'pb-20 md:pb-0'
      }`}
    >
      <FreshnessAnnouncementBar />
      <StoreHeader />
      <main className={mainClassName}>{children}</main>
      <StoreFooter />
      <FloatingHelpWidget />
      <StickyMobileCartBar />
      <MobileBottomNav />
      <AuthOtpModal />
      <CartCheckoutDrawer />
      <PincodeModal />
    </div>
  );
}
