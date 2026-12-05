'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Minus,
  Plus,
  ShoppingBag,
  Tag,
  User,
  X,
} from 'lucide-react';
import {
  formatInrFromMinor,
  PRODUCT_CATEGORY_LABELS,
  STORE_TRANSLATIONS,
  type CheckoutQuoteResult,
  type PaymentMethod,
  type ProductCategory,
  type StoreLocale,
} from '@milkmania/shared';
import {
  storeApi,
  StoreApiError,
  type PublicCatalogProduct,
  type PublicCatalogResponse,
  type StoreUser,
} from '@/lib/store-api';
import {
  loadSavedPincode,
  loadStoredCart,
  saveStoredCart,
  type SavedPincodeInfo,
} from '@/lib/store-storage';
import { resolveStoreMediaUrl } from '@/lib/env';
import { MobileBottomNav, StoreHeader } from '@/components/StoreChrome';
import {
  CustomerReviewsSection,
  PincodeServiceabilityBar,
  PrepaidSaverPacksSection,
  ProductDetailModal,
} from '@/components/StoreV3Widgets';

export default function CustomerStorefrontPage() {
  const [catalog, setCatalog] = useState<PublicCatalogResponse | null>(null);
  const [user, setUser] = useState<StoreUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'DISCOUNT'>('DEFAULT');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [locale, setLocale] = useState<StoreLocale>('en');
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [detailProduct, setDetailProduct] = useState<PublicCatalogProduct | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [packNotice, setPackNotice] = useState<string | null>(null);

  // Cart & checkout state
  const [cart, setCart] = useState<Record<string, number>>({});
  const [cartHydrated, setCartHydrated] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkedPincodeInfo, setCheckedPincodeInfo] = useState<SavedPincodeInfo | null>(null);
  const [couponCode, setCouponCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('CASHFREE_ONLINE');
  const [quote, setQuote] = useState<CheckoutQuoteResult | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState<{
    orderNumber: string;
    totalAmountFormatted: string;
    paymentMethodLabel: string;
    gatewayPaymentSessionId: string | null;
  } | null>(null);

  // Order-time OTP + Google Maps Pin onboarding modal
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authStep, setAuthStep] = useState<'PHONE' | 'OTP' | 'PROFILE'>('PHONE');
  const [phoneInput, setPhoneInput] = useState('');
  const [otpInput, setOtpInput] = useState('');
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [fullNameInput, setFullNameInput] = useState('');
  const [addressInput, setAddressInput] = useState('');
  const [pincodeInput, setPincodeInput] = useState('');
  const [latInput, setLatInput] = useState<number | undefined>(undefined);
  const [lngInput, setLngInput] = useState<number | undefined>(undefined);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authAttemptsLeft, setAuthAttemptsLeft] = useState<number | null>(null);
  const [authLockedUntilMs, setAuthLockedUntilMs] = useState(0);
  const [authLockSecondsLeft, setAuthLockSecondsLeft] = useState(0);

  const formatLockCountdown = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  useEffect(() => {
    try {
      const stored = window.sessionStorage.getItem('oh_login_lock_store');
      if (stored) {
        const until = Number.parseInt(stored, 10);
        if (Number.isFinite(until) && until > Date.now()) {
          setAuthLockedUntilMs(until);
          setAuthLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
        } else {
          window.sessionStorage.removeItem('oh_login_lock_store');
        }
      }
    } catch {
      // Ignore
    }
  }, []);

  useEffect(() => {
    if (authLockedUntilMs <= Date.now()) {
      setAuthLockSecondsLeft(0);
      return;
    }
    const tick = () => {
      const left = Math.ceil((authLockedUntilMs - Date.now()) / 1000);
      if (left <= 0) {
        setAuthLockSecondsLeft(0);
        setAuthLockedUntilMs(0);
        setAuthError(null);
        try {
          window.sessionStorage.removeItem('oh_login_lock_store');
        } catch {
          // Ignore
        }
      } else {
        setAuthLockSecondsLeft(left);
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [authLockedUntilMs]);

  useEffect(() => {
    const stored = loadStoredCart();
    setCart(stored);
    setCartHydrated(true);

    const savedPin = loadSavedPincode();
    if (savedPin) {
      setCheckedPincodeInfo(savedPin);
      if (savedPin.serviceable) {
        setPincodeInput((prev) => prev || savedPin.pincode);
      }
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('openCart') === '1') {
        setCartOpen(true);
      } else if (params.get('signIn') === '1') {
        setAuthStep('PHONE');
        setAuthModalOpen(true);
      }
    }

    Promise.all([
      storeApi.getCatalog(),
      storeApi.getMe().catch(() => null),
    ])
      .then(([cat, me]) => {
        setCatalog(cat);
        // Prune any stored cart product IDs that are no longer in the active catalog
        const validIds = new Set(cat.products.map((p) => p.id));
        setCart((prev) => {
          const pruned: Record<string, number> = {};
          let changed = false;
          for (const [id, qty] of Object.entries(prev)) {
            if (validIds.has(id) && qty > 0) {
              pruned[id] = qty;
            } else {
              changed = true;
            }
          }
          if (changed) saveStoredCart(pruned);
          return changed ? pruned : prev;
        });
        if (me?.user?.role === 'CONSUMER') setUser(me.user);
      })
      .catch((err) => {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load storefront.');
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!cartHydrated) return;
    saveStoredCart(cart);
  }, [cart, cartHydrated]);

  // Auto-refresh live catalog when switching back to this tab (so Admin edits appear immediately)
  useEffect(() => {
    let lastRefreshMs = Date.now();
    const refreshCatalog = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastRefreshMs < 4000) return;
      lastRefreshMs = now;
      storeApi
        .getCatalog()
        .then((cat) => setCatalog(cat))
        .catch(() => undefined);
    };
    window.addEventListener('focus', refreshCatalog);
    document.addEventListener('visibilitychange', refreshCatalog);
    return () => {
      window.removeEventListener('focus', refreshCatalog);
      document.removeEventListener('visibilitychange', refreshCatalog);
    };
  }, []);

  const cartItems = useMemo(
    () =>
      Object.entries(cart)
        .filter(([, qty]) => qty > 0)
        .map(([addonProductId, quantity]) => ({ addonProductId, quantity })),
    [cart],
  );

  const totalCartCount = useMemo(
    () => cartItems.reduce((sum, i) => sum + i.quantity, 0),
    [cartItems],
  );

  // Refresh live checkout quote whenever cart, paymentMethod, or coupon changes
  useEffect(() => {
    if (cartItems.length === 0) {
      setQuote(null);
      setQuoteErr(null);
      return;
    }
    const timer = setTimeout(() => {
      storeApi
        .getCheckoutQuote({
          items: cartItems,
          paymentMethod,
          couponCode: couponCode.trim() || undefined,
        })
        .then((res) => {
          setQuote(res);
          setQuoteErr(null);
        })
        .catch((err) => {
          setQuoteErr(err instanceof Error ? err.message : 'Could not calculate total.');
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [cartItems, paymentMethod, couponCode]);

  const filteredProducts = useMemo(() => {
    let list = catalog?.products ?? [];
    if (selectedCategory !== 'ALL') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (inStockOnly) {
      list = list.filter((p) => p.stockQty > 0);
    }
    if (sortBy === 'PRICE_ASC') return [...list].sort((a, b) => a.priceMinor - b.priceMinor);
    if (sortBy === 'PRICE_DESC') return [...list].sort((a, b) => b.priceMinor - a.priceMinor);
    if (sortBy === 'DISCOUNT') {
      return [...list].sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    }
    return list;
  }, [catalog, selectedCategory, inStockOnly, sortBy]);

  const handleToggleWishlist = async (productId: string) => {
    if (!user) {
      setAuthStep('PHONE');
      setAuthModalOpen(true);
      return;
    }
    try {
      const res = await storeApi.toggleWishlist(productId);
      setWishlistIds((prev) =>
        res.wishlisted ? Array.from(new Set([...prev, productId])) : prev.filter((id) => id !== productId),
      );
    } catch {
      // Non-blocking wishlist toggle
    }
  };

  const t = STORE_TRANSLATIONS[locale];
  const banners = catalog?.banners ?? [];
  const activeBanner = banners[activeBannerIdx % Math.max(1, banners.length)];

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveBannerIdx((idx) => (idx + 1) % banners.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  const adjustCart = (productId: string, delta: number, minQty = 1) => {
    setCart((prev) => {
      const curr = prev[productId] ?? 0;
      const next =
        curr === 0 && delta > 0
          ? Math.max(minQty, delta)
          : Math.max(0, curr + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[productId];
        return copy;
      }
      return { ...prev, [productId]: next };
    });
  };

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await storeApi.requestOtp(phoneInput);
      setDevOtpHint(res.devOtp ?? null);
      setAuthStep('OTP');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not send OTP.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy || authLockSecondsLeft > 0) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await storeApi.verifyOtp(phoneInput, otpInput);
      try {
        window.sessionStorage.removeItem('oh_login_lock_store');
      } catch {
        // Ignore
      }
      setUser(res.user);
      if (res.needsProfileOnboarding) {
        setFullNameInput(
          res.user.fullName === 'Organic HILLS Customer' ? '' : res.user.fullName,
        );
        setAddressInput(res.user.customerProfile?.addressLine ?? '');
        setPincodeInput(
          res.user.customerProfile?.pincode ||
            (checkedPincodeInfo?.serviceable ? checkedPincodeInfo.pincode : '') ||
            '',
        );
        setAuthStep('PROFILE');
      } else {
        setAuthModalOpen(false);
      }
    } catch (err) {
      if (err instanceof StoreApiError) {
        if (typeof err.attemptsRemaining === 'number' && err.attemptsRemaining > 0) {
          setAuthAttemptsLeft(err.attemptsRemaining);
        } else {
          setAuthAttemptsLeft(null);
        }
      }
      if (err instanceof StoreApiError && err.retryAfterSeconds && err.retryAfterSeconds > 0) {
        const until = err.lockedUntil
          ? Date.parse(err.lockedUntil)
          : Date.now() + err.retryAfterSeconds * 1000;
        if (Number.isFinite(until) && until > Date.now()) {
          setAuthLockedUntilMs(until);
          setAuthLockSecondsLeft(Math.ceil((until - Date.now()) / 1000));
          try {
            window.sessionStorage.setItem('oh_login_lock_store', String(until));
          } catch {
            // Ignore
          }
        }
      }
      setAuthError(err instanceof Error ? err.message : 'Invalid verification code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleUseBrowserGps = () => {
    if (!navigator.geolocation) {
      setAuthError('Location access is not available in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatInput(Number(pos.coords.latitude.toFixed(6)));
        setLngInput(Number(pos.coords.longitude.toFixed(6)));
      },
      () => {
        setAuthError('Could not read GPS location. You can still enter your full address.');
      },
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await storeApi.completeOnboarding({
        fullName: fullNameInput.trim(),
        addressLine: addressInput.trim(),
        pincode: pincodeInput.trim() || undefined,
        latitude: latInput,
        longitude: lngInput,
      });
      const me = await storeApi.getMe();
      setUser(me.user);
      setAuthModalOpen(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not save delivery details.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (cartItems.length === 0 || placing) return;
    if (!user) {
      setAuthStep('PHONE');
      setAuthError(null);
      setAuthModalOpen(true);
      return;
    }
    if (!user.customerProfile?.addressLine) {
      setAuthStep('PROFILE');
      setAuthModalOpen(true);
      return;
    }
    setPlacing(true);
    setQuoteErr(null);
    try {
      const created = await storeApi.placeOrder({
        items: cartItems,
        paymentMethod,
        couponCode: couponCode.trim() || undefined,
        deliveryAddress: user.customerProfile.addressLine,
      });
      setOrderSuccess({
        orderNumber: created.orderNumber,
        totalAmountFormatted: created.totalAmountFormatted,
        paymentMethodLabel: created.paymentMethodLabel,
        gatewayPaymentSessionId: created.gatewayPaymentSessionId,
      });
      setCart({});
    } catch (err) {
      setQuoteErr(err instanceof Error ? err.message : 'Could not place order.');
    } finally {
      setPlacing(false);
    }
  };

  const categories: Array<{ id: string; label: string }> = [
    { id: 'ALL', label: 'All Farm Products' },
    ...(['DAIRY', 'VEGETABLES', 'FRUITS', 'SEASONAL'] as ProductCategory[]).map(
      (c) => ({ id: c, label: PRODUCT_CATEGORY_LABELS[c] ?? c }),
    ),
  ];

  return (
    <div className="min-h-screen flex flex-col pb-16 md:pb-0">
      <StoreHeader
        user={user}
        cartCount={totalCartCount}
        locale={locale}
        onLocaleChange={setLocale}
        onOpenCart={() => setCartOpen(true)}
        onOpenAuth={() => {
          setAuthStep('PHONE');
          setAuthModalOpen(true);
        }}
        onSignedOut={() => {
          setUser(null);
          setWishlistIds([]);
        }}
      />

      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-4 sm:py-6 space-y-7 sm:space-y-8">
        {catalog?.businessProfile?.maintenanceMode ? (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5 text-xs font-semibold text-amber-950 shadow-sm sm:text-sm">
            Scheduled Maintenance in Progress — You can browse our farm catalog right now. New
            orders and milk plan changes will reopen shortly. Scheduled morning milk deliveries
            continue as normal.
          </div>
        ) : null}

        {/* Pincode Serviceability Check + Waitlist */}
        <PincodeServiceabilityBar
          locale={locale}
          onPincodeChecked={(info) => {
            setCheckedPincodeInfo(info);
            if (info.serviceable) {
              setPincodeInput(info.pincode);
            }
          }}
        />

        {/* Dynamic Hero Banner Carousel + 7:00 PM Cutoff Card */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-hills-green via-emerald-800 to-hills-brown p-6 text-white shadow-lg sm:p-8">
          {activeBanner?.imageUrl ? (
            <>
              <img
                src={resolveStoreMediaUrl(activeBanner.imageUrl) ?? activeBanner.imageUrl}
                alt={activeBanner.title}
                className="pointer-events-none absolute inset-0 h-full w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/75 via-emerald-950/60 to-black/45" />
            </>
          ) : null}
          <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-xl space-y-3">
              <span className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs font-bold uppercase tracking-wider">
                Direct From Farm · Zero Middlemen
              </span>
              <h1 className="text-2xl font-black leading-tight sm:text-4xl">
                {activeBanner?.title ??
                  'Fresh Daily 1L Cow Milk, Desi Ghee & Seasonal Harvest'}
              </h1>
              <p className="text-sm text-emerald-50/90">
                {activeBanner?.subtitle ??
                  'Browse freely without signing up. Verify your mobile number with OTP only when you place your order.'}
              </p>
              <div className="flex flex-wrap gap-3 pt-1">
                {activeBanner?.targetProductId ? (
                  <button
                    type="button"
                    onClick={() => {
                      const target = catalog?.products.find(
                        (p) => p.id === activeBanner.targetProductId,
                      );
                      if (target) setDetailProduct(target);
                    }}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-hills-brown shadow-sm hover:bg-amber-300"
                  >
                    View Featured Offer
                  </button>
                ) : null}
                <Link
                  href="/milk-plan"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-hills-green shadow-sm hover:bg-emerald-50"
                >
                  <Calendar className="h-4 w-4" />
                  {t.setMilkPlan}
                </Link>
                <a
                  href="#farm-catalog"
                  className="inline-flex items-center gap-2 rounded-xl bg-white/15 px-5 py-2.5 text-sm font-semibold text-white hover:bg-white/25"
                >
                  {t.browseSpecials}
                </a>
              </div>
              {banners.length > 1 ? (
                <div className="flex items-center gap-1.5 pt-2">
                  {banners.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-label={`Show banner ${idx + 1}`}
                      onClick={() => setActiveBannerIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeBannerIdx % banners.length
                          ? 'w-6 bg-white'
                          : 'w-2 bg-white/40 hover:bg-white/70'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            <div className="rounded-2xl border border-white/20 bg-white/10 p-4 backdrop-blur sm:w-64">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-amber-200">
                <Clock className="h-4 w-4" />
                {t.dailyCutoff}
              </div>
              <p className="mt-1 text-2xl font-black">
                {catalog?.operationalRules.cutoffLabel ?? '19:00 IST'}
              </p>
              <p className="mt-1 text-xs text-emerald-50/90">
                Update tomorrow&apos;s milk litres or mark out-of-town leave before{' '}
                {catalog?.operationalRules.cutoffLabel ?? '19:00 IST'} today.
              </p>
            </div>
          </div>
        </section>

        {packNotice ? (
          <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft p-4 text-sm font-semibold text-hills-green">
            {packNotice}
          </div>
        ) : null}

        {/* Prepaid Milk Saver Packs (e.g., 30L ₹4,500 -> ₹4,200, Save ₹300!) */}
        <PrepaidSaverPacksSection
          packs={catalog?.prepaidPacks ?? []}
          user={user}
          locale={locale}
          onRequireAuth={() => {
            setAuthStep('PHONE');
            setAuthModalOpen(true);
          }}
          onPurchased={(msg, newBalanceMinor) => {
            setPackNotice(msg);
            setUser((prev) =>
              prev && prev.customerProfile
                ? {
                    ...prev,
                    customerProfile: { ...prev.customerProfile, balanceMinor: newBalanceMinor },
                  }
                : prev,
            );
          }}
        />

        {errorMsg ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-hills-danger">
            {errorMsg}
          </div>
        ) : null}

        {/* Daily Milk Pouches */}
        {catalog && catalog.milkPouches.length > 0 ? (
          <section className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-bold text-hills-text sm:text-xl">Daily Milk Pouches</h2>
                <p className="text-xs text-hills-secondary sm:text-sm">
                  Choose your daily litres on the calendar — monthly postpaid billing
                </p>
              </div>
              <Link
                href="/milk-plan"
                className="shrink-0 text-sm font-semibold text-hills-green hover:underline"
              >
                Open Milk Calendar →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {catalog.milkPouches.map((pouch) => (
                <div
                  key={pouch.id}
                  className="flex flex-col justify-between overflow-hidden rounded-2xl border border-hills-border bg-white shadow-sm"
                >
                  {pouch.imageUrl ? (
                    <div className="aspect-[4/3] w-full overflow-hidden border-b border-hills-border bg-hills-canvas">
                      <img
                        src={resolveStoreMediaUrl(pouch.imageUrl) ?? pouch.imageUrl}
                        alt={pouch.name}
                        className="h-full w-full object-cover transition-transform duration-300 hover:scale-[1.03]"
                      />
                    </div>
                  ) : null}
                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <span className="inline-block rounded-full bg-hills-green-soft px-2.5 py-0.5 text-xs font-semibold text-hills-green">
                        {(pouch.volumeMl / 1000).toFixed(1).replace(/\.0$/, '')} Litre
                      </span>
                      <h3 className="mt-2 text-lg font-bold text-hills-text">{pouch.name}</h3>
                      {pouch.description ? (
                        <p className="mt-1 text-xs text-hills-secondary">{pouch.description}</p>
                      ) : null}
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-hills-border pt-3">
                      <span className="text-lg font-extrabold text-hills-brown">
                        {pouch.priceFormatted}
                      </span>
                      <Link
                        href="/milk-plan"
                        className="rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                      >
                        Schedule Daily
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* Seasonal & Farm Extras Catalog */}
        <section id="farm-catalog" className="space-y-4">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-bold text-hills-text">
                Ghee, Farm Vegetables &amp; Seasonal Produce
              </h2>
              <p className="text-sm text-hills-secondary">
                100% synced with your Organic HILLS mobile app
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    selectedCategory === cat.id
                      ? 'bg-hills-green text-white'
                      : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
              <label className="inline-flex items-center gap-1.5 rounded-full border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded text-hills-green"
                />
                In Stock
              </label>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'DISCOUNT')
                }
                aria-label="Sort products"
                className="rounded-full border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text"
              >
                <option value="DEFAULT">Sort: Featured</option>
                <option value="PRICE_ASC">Price: Low to High</option>
                <option value="PRICE_DESC">Price: High to Low</option>
                <option value="DISCOUNT">Best Discount</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-56 animate-pulse rounded-2xl bg-hills-subtle" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-hills-border bg-white p-10 text-center text-sm text-hills-muted">
              No products available in this category right now.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {filteredProducts.map((product) => {
                const qty = cart[product.id] ?? 0;
                return (
                  <div
                    key={product.id}
                    className="flex flex-col justify-between rounded-2xl border border-hills-border bg-white p-4 shadow-sm"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-hills-canvas px-2.5 py-0.5 text-[11px] font-semibold text-hills-brown">
                          {product.categoryLabel}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                            product.allowCod
                              ? 'bg-hills-green-soft text-hills-green'
                              : product.allowPartialCod
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {product.allowCod
                            ? 'COD Ready'
                            : product.allowPartialCod
                              ? `Partial COD (${Math.round(product.partialCodBps / 100)}%)`
                              : 'Online Only'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="mt-3 block w-full text-left"
                      >
                        {product.imageUrl ? (
                          <div className="mb-2.5 overflow-hidden rounded-xl border border-hills-border/80 bg-hills-canvas">
                            <img
                              src={resolveStoreMediaUrl(product.imageUrl) ?? product.imageUrl}
                              alt={product.name}
                              className="h-32 w-full object-cover transition duration-300 hover:scale-105"
                            />
                          </div>
                        ) : null}
                        <h3 className="text-base font-bold text-hills-text hover:text-hills-green">
                          {product.name}
                        </h3>
                        <p className="text-xs text-hills-muted">{product.unitLabel}</p>
                        {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
                          <div className="mt-1 flex items-center gap-1.5 text-[11px]">
                            <span className="text-hills-muted line-through">
                              {product.mrpFormatted}
                            </span>
                            <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-800">
                              {product.discountPercent}% OFF
                            </span>
                          </div>
                        ) : null}
                      </button>
                      {product.description ? (
                        <p className="mt-1.5 line-clamp-2 text-xs text-hills-secondary">
                          {product.description}
                        </p>
                      ) : null}
                      {product.minOrderQty > 1 || product.minOrderAmountMinor > 0 ? (
                        <p className="mt-2 text-[11px] font-medium text-amber-700">
                          {product.minOrderQty > 1 ? `Min ${product.minOrderQty} qty` : ''}
                          {product.minOrderQty > 1 && product.minOrderAmountMinor > 0 ? ' · ' : ''}
                          {product.minOrderAmountMinor > 0
                            ? `Min order ${formatInrFromMinor(product.minOrderAmountMinor)}`
                            : ''}
                        </p>
                      ) : null}
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-hills-border pt-3">
                      <span className="text-base font-extrabold text-hills-brown">
                        {product.priceFormatted}
                      </span>
                      {qty === 0 ? (
                        <button
                          type="button"
                          disabled={product.stockQty <= 0}
                          onClick={() => adjustCart(product.id, product.minOrderQty, product.minOrderQty)}
                          className="rounded-xl bg-hills-green px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                        >
                          {product.stockQty > 0 ? '+ Add' : 'Out of Stock'}
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-2 rounded-xl border border-hills-green bg-hills-green-soft px-2 py-1">
                          <button
                            type="button"
                            onClick={() => adjustCart(product.id, -1)}
                            aria-label="Decrease quantity"
                            className="p-0.5 text-hills-green"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="min-w-[20px] text-center text-xs font-bold text-hills-green">
                            {qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustCart(product.id, 1)}
                            aria-label="Increase quantity"
                            className="p-0.5 text-hills-green"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Verified Customer Photo & Video Reviews */}
        <CustomerReviewsSection
          user={user}
          onRequireAuth={() => {
            setAuthStep('PHONE');
            setAuthModalOpen(true);
          }}
        />

        {/* Storefront Business & Policy Footer */}
        <footer className="rounded-3xl border border-hills-border bg-white px-5 py-5 text-xs text-hills-secondary">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <p className="text-sm font-extrabold text-hills-brown">
                {catalog?.businessProfile?.businessName ?? 'Organic HILLS™'}
              </p>
              <p className="mt-0.5 text-[11px] text-hills-muted">
                Fresh Farm Milk &amp; Organic Produce
                {catalog?.businessProfile?.gstNumber
                  ? ` · GSTIN: ${catalog.businessProfile.gstNumber}`
                  : ''}
                {catalog?.businessProfile?.fssaiNumber
                  ? ` · FSSAI: ${catalog.businessProfile.fssaiNumber}`
                  : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 font-semibold text-hills-green">
              <Link href="/milk-plan" className="hover:underline">
                Daily Milk Calendar
              </Link>
              <Link href="/orders" className="hover:underline">
                My Orders &amp; Wallet
              </Link>
              <Link href="/support" className="hover:underline">
                Help &amp; Policies
              </Link>
              <Link href="/privacy" className="hover:underline">
                Privacy Policy
              </Link>
            </div>
          </div>
        </footer>
      </main>

      {/* Cart & Smart Checkout Slide-Over Drawer */}
      {cartOpen ? (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40" role="dialog" aria-modal="true">
          <div className="flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-hills-border px-5 py-4">
              <h2 className="text-lg font-bold text-hills-text">Your Farm Basket</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="rounded-lg p-1.5 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {orderSuccess ? (
                <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/60 p-5 space-y-2 text-center">
                  <CheckCircle2 className="mx-auto h-10 w-10 text-hills-green" />
                  <h3 className="text-lg font-bold text-hills-text">
                    Order Placed! ({orderSuccess.orderNumber})
                  </h3>
                  <p className="text-sm text-hills-secondary">
                    Total: <strong>{orderSuccess.totalAmountFormatted}</strong> ·{' '}
                    {orderSuccess.paymentMethodLabel}
                  </p>
                  {orderSuccess.gatewayPaymentSessionId ? (
                    <p className="text-xs text-hills-green">
                      Cashfree payment session ready ({orderSuccess.gatewayPaymentSessionId.slice(0, 18)}…)
                    </p>
                  ) : null}
                  <div className="flex flex-wrap justify-center gap-2 pt-2">
                    <Link
                      href="/orders"
                      onClick={() => {
                        setOrderSuccess(null);
                        setCartOpen(false);
                      }}
                      className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                    >
                      View My Orders →
                    </Link>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderSuccess(null);
                        setCartOpen(false);
                      }}
                      className="rounded-xl border border-hills-border bg-white px-4 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      Continue Shopping
                    </button>
                  </div>
                </div>
              ) : cartItems.length === 0 ? (
                <p className="py-12 text-center text-sm text-hills-muted">
                  Your basket is empty. Add fresh ghee, tomatoes, or seasonal fruits to order.
                </p>
              ) : (
                <>
                  <div className="space-y-2">
                    {cartItems.map((ci) => {
                      const prod = catalog?.products.find((p) => p.id === ci.addonProductId);
                      if (!prod) return null;
                      return (
                        <div
                          key={ci.addonProductId}
                          className="flex items-center justify-between rounded-xl border border-hills-border p-3 text-sm"
                        >
                          <div>
                            <p className="font-semibold text-hills-text">{prod.name}</p>
                            <p className="text-xs text-hills-muted">
                              {prod.priceFormatted} × {ci.quantity}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => adjustCart(prod.id, -1)}
                              className="rounded border border-hills-border px-2 py-0.5 text-xs"
                            >
                              −
                            </button>
                            <span className="font-bold">{ci.quantity}</span>
                            <button
                              type="button"
                              onClick={() => adjustCart(prod.id, 1)}
                              className="rounded border border-hills-border px-2 py-0.5 text-xs"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Coupon / Voucher Code */}
                  <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="coupon-input" className="flex items-center gap-1.5 text-xs font-semibold text-hills-secondary">
                        <Tag className="h-3.5 w-3.5 text-hills-green" />
                        Have a Coupon or Voucher Code?
                      </label>
                      {couponCode.trim() ? (
                        <button
                          type="button"
                          onClick={() => setCouponCode('')}
                          className="text-[11px] font-semibold text-hills-muted hover:text-hills-danger"
                        >
                          Clear
                        </button>
                      ) : null}
                    </div>
                    <input
                      id="coupon-input"
                      type="text"
                      value={couponCode}
                      onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="e.g. OH-VCH-8K4P2M or FRESH10"
                      className="w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm uppercase"
                    />
                    {quote && quote.discountMinor > 0 && quote.appliedCouponCode ? (
                      <p className="text-xs font-semibold text-hills-green">
                        ✓ Code {quote.appliedCouponCode} applied — saving {formatInrFromMinor(quote.discountMinor)}!
                      </p>
                    ) : null}
                  </div>

                  {/* Payment Method Selector */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                      Payment Option
                    </p>
                    {(['CASHFREE_ONLINE', 'PARTIAL_COD', 'COD'] as PaymentMethod[]).map(
                      (method) => {
                        const disabled =
                          (method === 'COD' && quote !== null && !quote.allowCod) ||
                          (method === 'PARTIAL_COD' &&
                            quote !== null &&
                            !quote.allowPartialCod);
                        const label =
                          method === 'CASHFREE_ONLINE'
                            ? 'Pay Online (UPI / Card via Cashfree)'
                            : method === 'PARTIAL_COD'
                              ? 'Partial COD (Online Advance + Cash)'
                              : 'Cash on Delivery (Pay at doorstep)';
                        return (
                          <button
                            key={method}
                            type="button"
                            disabled={disabled}
                            onClick={() => setPaymentMethod(method)}
                            className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold transition ${
                              paymentMethod === method
                                ? 'border-hills-green bg-hills-green-soft text-hills-green'
                                : 'border-hills-border bg-white text-hills-text'
                            } disabled:opacity-40`}
                          >
                            <span>{label}</span>
                            {disabled ? <span className="text-[10px]">Not enabled</span> : null}
                          </button>
                        );
                      },
                    )}
                  </div>

                  {quote ? (
                    <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 text-xs space-y-1.5">
                      <div className="flex justify-between">
                        <span>Items Subtotal</span>
                        <span className="tabular-nums">{formatInrFromMinor(quote.subtotalMinor)}</span>
                      </div>
                      {quote.discountMinor > 0 ? (
                        <div className="flex justify-between font-semibold text-hills-green">
                          <span>Discount ({quote.appliedCouponCode})</span>
                          <span className="tabular-nums">− {formatInrFromMinor(quote.discountMinor)}</span>
                        </div>
                      ) : null}
                      {quote.gstMinor > 0 ? (
                        <div className="flex justify-between text-hills-secondary">
                          <span>{t.gstLabel}</span>
                          <span className="tabular-nums">+ {formatInrFromMinor(quote.gstMinor)}</span>
                        </div>
                      ) : null}
                      <div className="flex justify-between text-hills-secondary">
                        <span>{t.deliveryFee}</span>
                        <span className={quote.deliveryFeeMinor === 0 ? 'font-bold text-hills-green' : 'tabular-nums'}>
                          {quote.deliveryFeeMinor === 0
                            ? t.freeLabel
                            : `+ ${formatInrFromMinor(quote.deliveryFeeMinor)}`}
                        </span>
                      </div>
                      <div className="flex justify-between border-t border-hills-border pt-1.5 text-sm font-bold text-hills-text">
                        <span>{t.grandTotal}</span>
                        <span className="tabular-nums">{formatInrFromMinor(quote.totalAmountMinor)}</span>
                      </div>
                      {quote.onlinePayableMinor > 0 && quote.codPayableMinor > 0 ? (
                        <p className="text-[11px] text-hills-secondary">
                          Pay {formatInrFromMinor(quote.onlinePayableMinor)} online now +{' '}
                          {formatInrFromMinor(quote.codPayableMinor)} cash on delivery.
                        </p>
                      ) : null}
                      {quote.violations.length > 0 ? (
                        <p className="font-semibold text-hills-danger">
                          {quote.violations[0]?.message}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {quoteErr ? (
                    <p className="text-xs font-semibold text-hills-danger">{quoteErr}</p>
                  ) : null}
                </>
              )}
            </div>

            {cartItems.length > 0 && !orderSuccess ? (
              <div className="border-t border-hills-border p-4">
                <button
                  type="button"
                  disabled={placing || (quote?.violations.length ?? 0) > 0}
                  onClick={() => void handlePlaceOrder()}
                  className="w-full rounded-xl bg-hills-green py-3 text-sm font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
                >
                  {placing
                    ? 'Placing Order...'
                    : user
                      ? `Place Order · ${formatInrFromMinor(quote?.totalAmountMinor ?? 0)}`
                      : 'Verify Mobile (OTP) & Place Order'}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Order-Time Mobile OTP + Name + GPS Pin Modal */}
      {authModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-hills-text">
                {authStep === 'PHONE'
                  ? 'Verify Your Mobile Number'
                  : authStep === 'OTP'
                    ? 'Enter 6-Digit Code'
                    : 'Delivery Name & Location Pin'}
              </h3>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1 text-hills-muted"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {authLockSecondsLeft > 0 ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-xs text-amber-950">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold">
                    Login temporarily paused ({formatLockCountdown(authLockSecondsLeft)})
                  </p>
                  <p className="mt-0.5 text-amber-900">
                    {authError ?? 'Too many wrong attempts. Please wait for the timer to finish.'}
                  </p>
                </div>
              </div>
            ) : authError ? (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-hills-danger space-y-1">
                <p>{authError}</p>
                {authAttemptsLeft !== null ? (
                  <span className="inline-block rounded-full border border-red-300 bg-white px-2 py-0.5 text-[11px] font-bold text-red-800">
                    Attempts left: {authAttemptsLeft}
                  </span>
                ) : null}
              </div>
            ) : null}

            {authStep === 'PHONE' ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <p className="text-xs text-hills-secondary">
                  We send a quick WhatsApp / SMS verification code so your orders stay synced across website and mobile app.
                </p>
                <input
                  type="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+91 98220 11223"
                  className="w-full rounded-xl border border-hills-border px-3.5 py-2.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white"
                >
                  {authBusy ? 'Sending OTP...' : 'Send Verification Code'}
                </button>
              </form>
            ) : authStep === 'OTP' ? (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <p className="text-xs text-hills-secondary">
                  Enter the 6-digit code sent to <strong>{phoneInput}</strong>.
                  {devOtpHint ? ` (Test code: ${devOtpHint})` : ''}
                </p>
                <input
                  type="text"
                  required
                  value={otpInput}
                  onChange={(e) => setOtpInput(e.target.value)}
                  placeholder="6-digit OTP"
                  className="w-full rounded-xl border border-hills-border px-3.5 py-2.5 text-center text-lg tracking-widest"
                />
                <button
                  type="submit"
                  disabled={authBusy || authLockSecondsLeft > 0}
                  className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  {authLockSecondsLeft > 0
                    ? `Try again in ${formatLockCountdown(authLockSecondsLeft)}`
                    : authBusy
                      ? 'Verifying...'
                      : 'Verify & Continue'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleSaveProfile} className="space-y-3">
                <input
                  type="text"
                  required
                  value={fullNameInput}
                  onChange={(e) => setFullNameInput(e.target.value)}
                  placeholder="Your Full Name *"
                  className="w-full rounded-xl border border-hills-border px-3.5 py-2.5 text-sm"
                />
                <textarea
                  required
                  rows={2}
                  value={addressInput}
                  onChange={(e) => setAddressInput(e.target.value)}
                  placeholder="Flat / House No., Society, Area *"
                  className="w-full rounded-xl border border-hills-border px-3.5 py-2 text-sm"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={pincodeInput}
                  onChange={(e) =>
                    setPincodeInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                  }
                  placeholder="6-Digit Area Pincode (Auto-Assigns Delivery Route)"
                  className="w-full rounded-xl border border-hills-border px-3.5 py-2.5 text-sm tabular-nums"
                />
                {checkedPincodeInfo?.serviceable &&
                pincodeInput === checkedPincodeInfo.pincode ? (
                  <p className="text-[11px] font-semibold text-hills-green">
                    ✓ Pincode {checkedPincodeInfo.pincode} verified
                    {checkedPincodeInfo.zoneName
                      ? ` · Delivery Area: ${checkedPincodeInfo.zoneName}`
                      : ''}
                  </p>
                ) : null}
                <button
                  type="button"
                  onClick={handleUseBrowserGps}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-hills-green bg-hills-green-soft py-2 text-xs font-semibold text-hills-green"
                >
                  <MapPin className="h-4 w-4" />
                  {latInput && lngInput
                    ? `Location Pinned (${latInput}, ${lngInput})`
                    : 'Pin My Live Map Location (Auto-Assigns Route)'}
                </button>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white"
                >
                  {authBusy ? 'Saving...' : 'Save & Continue to Order'}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
      <ProductDetailModal
        product={detailProduct}
        wishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
        onToggleWishlist={(id) => void handleToggleWishlist(id)}
        onAddToCart={(prod) => adjustCart(prod.id, prod.minOrderQty, prod.minOrderQty)}
        onClose={() => setDetailProduct(null)}
      />
      <MobileBottomNav />
    </div>
  );
}
