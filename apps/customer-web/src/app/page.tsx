'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Heart,
  Leaf,
  MapPin,
  Minus,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Sunrise,
  X,
} from 'lucide-react';
import {
  formatInrFromMinor,
  PRODUCT_CATEGORY_LABELS,
  STORE_TRANSLATIONS,
  type ProductCategory,
} from '@milkmania/shared';
import { resolvePublicAsset, resolveStoreMediaUrl } from '@/lib/env';
import type { PublicCatalogProduct } from '@/lib/store-api';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import {
  CustomerReviewsSection,
  PrepaidSaverPacksSection,
  ProductDetailModal,
} from '@/components/StoreV3Widgets';
import {
  FarmPurityPromiseSection,
  HomeFaqAccordion,
  HowDailyMilkWorksSection,
} from '@/components/StoreStorySections';

export default function CustomerStorefrontPage() {
  const {
    catalog,
    catalogLoading,
    catalogError,
    user,
    setUser,
    locale,
    checkedPincode,
    cart,
    adjustCart,
    wishlistIds,
    toggleWishlist,
    openAuthModal,
    openPincodeModal,
  } = useStore();

  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'DISCOUNT'>('DEFAULT');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [detailProduct, setDetailProduct] = useState<PublicCatalogProduct | null>(null);
  const [packNotice, setPackNotice] = useState<string | null>(null);

  const t = STORE_TRANSLATIONS[locale];
  const banners = catalog?.banners ?? [];
  const activeBanner = banners[activeBannerIdx % Math.max(1, banners.length)];
  const cutoffLabel = catalog?.operationalRules.cutoffLabel ?? '7:00 PM IST';

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = window.setInterval(() => {
      setActiveBannerIdx((idx) => (idx + 1) % banners.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [banners.length]);

  const filteredProducts = useMemo(() => {
    let list = catalog?.products ?? [];
    if (selectedCategory === 'SAVED') {
      list = list.filter((p) => wishlistIds.includes(p.id));
    } else if (selectedCategory !== 'ALL') {
      list = list.filter((p) => p.category === selectedCategory);
    }
    if (inStockOnly) {
      list = list.filter((p) => p.stockQty > 0);
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryLabel.toLowerCase().includes(q) ||
          p.unitLabel.toLowerCase().includes(q) ||
          (p.description ?? '').toLowerCase().includes(q),
      );
    }
    if (sortBy === 'PRICE_ASC') return [...list].sort((a, b) => a.priceMinor - b.priceMinor);
    if (sortBy === 'PRICE_DESC') return [...list].sort((a, b) => b.priceMinor - a.priceMinor);
    if (sortBy === 'DISCOUNT') {
      return [...list].sort((a, b) => (b.discountPercent ?? 0) - (a.discountPercent ?? 0));
    }
    return list;
  }, [catalog, selectedCategory, wishlistIds, inStockOnly, searchQuery, sortBy]);

  const categories: Array<{ id: string; label: string }> = [
    { id: 'ALL', label: 'All Harvest' },
    ...(['DAIRY', 'VEGETABLES', 'FRUITS', 'SEASONAL'] as ProductCategory[]).map((c) => ({
      id: c,
      label: PRODUCT_CATEGORY_LABELS[c] ?? c,
    })),
  ];

  const heroImageUrl = activeBanner?.imageUrl
    ? resolveStoreMediaUrl(activeBanner.imageUrl) ?? resolvePublicAsset('/images/hero-farm-morning.jpg')
    : resolvePublicAsset('/images/hero-farm-morning.jpg');

  return (
    <StoreShell mainClassName="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-4 sm:py-8 space-y-10 sm:space-y-14">
      {/* Maintenance Notice */}
      {catalog?.businessProfile?.maintenanceMode ? (
        <div className="rounded-3xl border border-amber-300 bg-amber-50 px-5 py-4 text-xs font-semibold text-amber-950 shadow-soft sm:text-sm">
          Scheduled Maintenance in Progress — You can browse our farm catalog right now. New orders
          and milk plan edits will reopen shortly, while scheduled morning milk deliveries continue
          as normal.
        </div>
      ) : null}

      {/* Editorial Split Hero */}
      <section className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Left Story & CTA Column */}
        <div className="space-y-5 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-hills-green-soft px-3.5 py-1 text-xs font-bold text-hills-forest">
              <Leaf className="h-3.5 w-3.5 text-hills-green" />
              Direct From Our Gir Farm · Zero Middlemen
            </span>
            {checkedPincode?.serviceable ? (
              <button
                type="button"
                onClick={openPincodeModal}
                className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-[11px] font-bold text-hills-green shadow-soft ring-1 ring-hills-border hover:bg-hills-green-soft"
              >
                <MapPin className="h-3 w-3" />
                Delivering to {checkedPincode.pincode}
              </button>
            ) : null}
          </div>

          <h1 className="font-display text-3xl font-bold leading-[1.12] tracking-tight text-hills-text sm:text-5xl">
            {activeBanner?.title ?? 'Pure Dawn-Fresh Cow Milk & Organic Farm Harvest'}
          </h1>

          <p className="max-w-xl text-sm leading-relaxed text-hills-secondary sm:text-base">
            {activeBanner?.subtitle ??
              'Chilled within hours of milking and dropped quietly at your doorstep every morning. Set your daily calendar, add A2 desi bilona ghee, and manage everything from one pure farm store.'}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Link
              href="/milk-plan"
              className="inline-flex items-center gap-2 rounded-2xl bg-hills-green px-6 py-3.5 text-sm font-bold text-white shadow-elevated transition hover:-translate-y-0.5 hover:bg-hills-green-hover"
            >
              <Calendar className="h-4 w-4" />
              {t.setMilkPlan}
            </Link>
            <a
              href="#farm-catalog"
              className="inline-flex items-center gap-2 rounded-2xl border border-hills-border bg-white px-5 py-3.5 text-sm font-bold text-hills-brown shadow-soft transition hover:border-hills-green/50 hover:bg-hills-cream"
            >
              {t.browseSpecials}
              <ArrowRight className="h-4 w-4 text-hills-green" />
            </a>
            {activeBanner?.targetProductId ? (
              <button
                type="button"
                onClick={() => {
                  const target = catalog?.products.find(
                    (p) => p.id === activeBanner.targetProductId,
                  );
                  if (target) setDetailProduct(target);
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-400 px-5 py-3.5 text-sm font-extrabold text-hills-brown shadow-soft transition hover:bg-amber-300"
              >
                <Sparkles className="h-4 w-4" />
                View Featured Offer
              </button>
            ) : null}
          </div>

          {/* 4 Micro-Trust Pills */}
          <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
            {[
              { icon: ShieldCheck, label: '100% Pure A2 Milk' },
              { icon: Sunrise, label: '5:30–7:30 AM Drop' },
              { icon: Clock, label: 'Edit Before Cutoff' },
              { icon: CheckCircle2, label: 'Monthly Postpaid' },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  className="flex items-center gap-2 rounded-2xl border border-hills-border/80 bg-white/80 px-3 py-2 text-[11px] font-bold text-hills-brown shadow-soft"
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  <span className="leading-tight">{item.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Editorial Photo Frame + Live Cutoff Overlay */}
        <div className="relative lg:col-span-6">
          <div className="relative overflow-hidden rounded-4xl border border-hills-border bg-hills-forest shadow-elevated">
            <div className="relative">
              <img
                src={heroImageUrl}
                alt={activeBanner?.title ?? 'Organic HILLS morning farm milk'}
                className="aspect-[16/10] w-full object-cover transition duration-700 sm:aspect-[16/11]"
              />
              <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-t from-hills-forest/80 via-hills-forest/15 to-transparent sm:block" />

              {/* Carousel Controls */}
              {banners.length > 1 ? (
                <div className="absolute right-4 top-4 flex items-center gap-1.5 rounded-full bg-black/35 px-2.5 py-1.5 backdrop-blur-sm">
                  {banners.map((b, idx) => (
                    <button
                      key={b.id}
                      type="button"
                      aria-label={`Show featured slide ${idx + 1}`}
                      onClick={() => setActiveBannerIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === activeBannerIdx % banners.length
                          ? 'w-6 bg-amber-300'
                          : 'w-2 bg-white/55 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
              ) : null}
            </div>

            {/* Live Cutoff Card: stacked cleanly below photo on mobile, frosted overlay on desktop */}
            <div className="flex flex-col justify-between gap-3 bg-hills-forest p-4 text-white sm:absolute sm:bottom-4 sm:left-4 sm:right-4 sm:flex-row sm:items-center sm:rounded-3xl sm:border sm:border-white/25 sm:bg-hills-forest/80 sm:backdrop-blur-md">
              <div>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                  <Clock className="h-3.5 w-3.5" />
                  {t.dailyCutoff}
                </p>
                <p className="mt-0.5 font-display text-xl font-bold sm:text-2xl">{cutoffLabel}</p>
                <p className="text-[11px] text-emerald-100/90">
                  Pause or adjust tomorrow&apos;s milk litres anytime before {cutoffLabel}.
                </p>
              </div>
              <Link
                href="/milk-plan"
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-white px-4 py-2.5 text-xs font-extrabold text-hills-forest shadow-sm transition hover:bg-emerald-50"
              >
                Edit Plan
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {packNotice ? (
        <div className="rounded-3xl border border-emerald-200 bg-hills-green-soft px-5 py-4 text-sm font-bold text-hills-forest shadow-soft">
          {packNotice}
        </div>
      ) : null}

      {catalogError ? (
        <div className="rounded-3xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-hills-danger">
          {catalogError}
        </div>
      ) : null}

      {/* How Daily Milk Works 3-Step Flow */}
      <HowDailyMilkWorksSection cutoffLabel={cutoffLabel} />

      {/* Daily Milk Pouches Showcase */}
      {catalog && catalog.milkPouches.length > 0 ? (
        <section id="milk-pouches" className="space-y-5">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-forest">
                Fresh Morning Subscriptions
              </span>
              <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
                {t.dailyMilkPouches}
              </h2>
              <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
                Pick the exact farm pouch size for your household — billed transparently once a
                month.
              </p>
            </div>
            <Link
              href="/milk-plan"
              className="inline-flex shrink-0 items-center gap-1.5 text-sm font-bold text-hills-green hover:underline"
            >
              Open Milk Calendar
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.milkPouches.map((pouch) => {
              const litres = pouch.volumeMl / 1000;
              const perLitreMinor = litres > 0 ? Math.round(pouch.priceMinor / litres) : pouch.priceMinor;
              const pouchImg = resolveStoreMediaUrl(pouch.imageUrl);
              return (
                <div
                  key={pouch.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-hills-border bg-white shadow-soft transition duration-300 hover:-translate-y-1 hover:border-hills-green/40 hover:shadow-elevated"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden border-b border-hills-border/80 bg-hills-cream">
                    <img
                      src={pouchImg ?? resolvePublicAsset('/images/milk-doorstep-delivery.jpg')}
                      alt={pouch.name}
                      className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                    />
                    <span className="absolute left-3.5 top-3.5 rounded-full bg-white/95 px-3 py-1 text-xs font-extrabold text-hills-forest shadow-sm backdrop-blur-sm">
                      {litres.toFixed(1).replace(/\.0$/, '')} Litre Pack
                    </span>
                    <span className="absolute bottom-3 right-3 rounded-full bg-hills-forest/85 px-2.5 py-1 text-[11px] font-bold text-amber-200 backdrop-blur-sm tabular-nums">
                      {formatInrFromMinor(perLitreMinor)} / L
                    </span>
                  </div>

                  <div className="flex flex-1 flex-col justify-between p-5">
                    <div>
                      <h3 className="font-display text-xl font-bold text-hills-text">
                        {pouch.name}
                      </h3>
                      {pouch.description ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-hills-secondary">
                          {pouch.description}
                        </p>
                      ) : (
                        <p className="mt-1.5 text-xs leading-relaxed text-hills-secondary">
                          Chilled farm-fresh cow milk delivered to your doorstep every morning.
                        </p>
                      )}
                    </div>

                    <div className="mt-5 flex items-center justify-between border-t border-hills-border pt-4">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-hills-muted">
                          Per Pouch
                        </p>
                        <p className="text-xl font-black text-hills-brown tabular-nums">
                          {pouch.priceFormatted}
                        </p>
                      </div>
                      <Link
                        href="/milk-plan"
                        className="inline-flex items-center gap-1.5 rounded-2xl bg-hills-green px-4 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover"
                      >
                        Schedule Daily
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Prepaid Milk Saver Packs */}
      <PrepaidSaverPacksSection
        packs={catalog?.prepaidPacks ?? []}
        user={user}
        locale={locale}
        onRequireAuth={() => openAuthModal({ step: 'PHONE' })}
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

      {/* Farm Store Catalog */}
      <section id="farm-catalog" className="space-y-5">
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-cream px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-brown">
              <Leaf className="h-3.5 w-3.5 text-hills-green" />
              Artisanal Dairy &amp; Harvest
            </span>
            <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
              Ghee, Organic Vegetables &amp; Seasonal Produce
            </h2>
            <p className="mt-1 text-xs text-hills-secondary sm:text-sm">
              Handpicked daily from partner farms and synced instantly with your Organic HILLS™
              account.
            </p>
          </div>

          {/* Live Product Search Bar */}
          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
            <input
              id="store-catalog-search"
              name="catalogSearch"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search ghee, vegetables, fruits..."
              aria-label="Search farm store products"
              className="w-full rounded-2xl border border-hills-border bg-white py-2.5 pl-10 pr-9 text-sm text-hills-text shadow-soft focus:border-hills-green focus:outline-none"
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Category Pills + Saved Wishlist + Sort Controls */}
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {categories.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                  selectedCategory === cat.id
                    ? 'bg-hills-forest text-white shadow-soft'
                    : 'border border-hills-border bg-white text-hills-secondary hover:border-hills-green/40 hover:text-hills-text'
                }`}
              >
                {cat.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!user && wishlistIds.length === 0) {
                  openAuthModal({ step: 'PHONE' });
                  return;
                }
                setSelectedCategory(selectedCategory === 'SAVED' ? 'ALL' : 'SAVED');
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition ${
                selectedCategory === 'SAVED'
                  ? 'bg-red-600 text-white shadow-soft'
                  : 'border border-hills-border bg-white text-hills-secondary hover:border-red-300 hover:text-red-600'
              }`}
            >
              <Heart className={`h-3.5 w-3.5 ${selectedCategory === 'SAVED' ? 'fill-current' : ''}`} />
              Saved{wishlistIds.length > 0 ? ` (${wishlistIds.length})` : ''}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <label
              htmlFor="store-instock-toggle"
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-secondary hover:bg-hills-subtle"
            >
              <input
                id="store-instock-toggle"
                name="inStockOnly"
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="rounded border-hills-border text-hills-green focus:ring-hills-green"
              />
              In Stock
            </label>
            <select
              id="store-sort-select"
              name="sortBy"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'DEFAULT' | 'PRICE_ASC' | 'PRICE_DESC' | 'DISCOUNT')
              }
              aria-label="Sort farm products"
              className="rounded-full border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-text focus:border-hills-green focus:outline-none"
            >
              <option value="DEFAULT">Featured</option>
              <option value="PRICE_ASC">Price: Low to High</option>
              <option value="PRICE_DESC">Price: High to Low</option>
              <option value="DISCOUNT">Best Savings</option>
            </select>
          </div>
        </div>

        {/* Product Grid */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-80 animate-pulse rounded-3xl bg-hills-subtle" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="rounded-3xl border border-hills-border bg-white p-10 text-center shadow-soft space-y-3">
            <p className="font-display text-lg font-bold text-hills-text">
              {selectedCategory === 'SAVED'
                ? 'No saved favorites yet'
                : 'No matching harvest found'}
            </p>
            <p className="text-xs text-hills-muted">
              {selectedCategory === 'SAVED'
                ? 'Tap the heart icon on any farm product to keep your household essentials handy.'
                : 'Try clearing your search term or switching back to All Harvest.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSearchQuery('');
                setInStockOnly(false);
              }}
              className="rounded-2xl bg-hills-green px-5 py-2 text-xs font-bold text-white hover:bg-hills-green-hover"
            >
              Show All Products
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filteredProducts.map((product) => {
              const qty = cart[product.id] ?? 0;
              const isSaved = wishlistIds.includes(product.id);
              const imgSrc = resolveStoreMediaUrl(product.imageUrl);
              const hasDiscount =
                Boolean(product.mrpMinor && product.mrpMinor > product.priceMinor) &&
                Boolean(product.discountPercent && product.discountPercent > 0);

              return (
                <article
                  key={product.id}
                  className="group flex flex-col justify-between overflow-hidden rounded-3xl border border-hills-border bg-white shadow-soft transition duration-300 hover:-translate-y-1 hover:border-hills-green/40 hover:shadow-elevated"
                >
                  <div>
                    {/* Full-bleed Product Image Container */}
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-hills-cream">
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="block h-full w-full text-left"
                      >
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={product.name}
                            className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                          />
                        ) : (
                          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-hills-cream to-hills-green-soft/60 p-4 text-center">
                            <Leaf className="h-8 w-8 text-hills-green/50" />
                            <span className="font-display text-xs font-bold text-hills-brown/80">
                              {product.categoryLabel}
                            </span>
                          </div>
                        )}
                      </button>

                      {/* Corner Discount Badge */}
                      {hasDiscount ? (
                        <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-hills-forest px-2.5 py-1 text-[10px] font-extrabold text-white shadow-sm">
                          {product.discountPercent}% OFF
                        </span>
                      ) : null}

                      {/* Out of Stock Overlay */}
                      {product.stockQty <= 0 ? (
                        <span className="pointer-events-none absolute bottom-3 left-3 rounded-full bg-amber-900/85 px-2.5 py-1 text-[10px] font-bold text-amber-100 backdrop-blur-sm">
                          Restocking Soon
                        </span>
                      ) : null}

                      {/* Wishlist Heart Toggle */}
                      <button
                        type="button"
                        onClick={() => void toggleWishlist(product.id)}
                        aria-label={
                          isSaved
                            ? `Remove ${product.name} from saved items`
                            : `Save ${product.name} to wishlist`
                        }
                        className={`absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full shadow-sm backdrop-blur-sm transition ${
                          isSaved
                            ? 'bg-red-50 text-red-600 ring-1 ring-red-200'
                            : 'bg-white/90 text-hills-muted hover:bg-white hover:text-red-500'
                        }`}
                      >
                        <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
                      </button>
                    </div>

                      {/* Product Copy */}
                    <div className="p-4 pb-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-wider text-hills-green">
                          {product.categoryLabel}
                        </span>
                        {(product.reviewCount ?? 0) > 0 ? (
                          <button
                            type="button"
                            onClick={() => setDetailProduct(product)}
                            className="inline-flex items-center gap-1 rounded-full bg-hills-gold-soft px-2 py-0.5 text-[10px] font-bold text-hills-brown transition hover:bg-amber-200/80"
                            title={`View ${product.reviewCount} verified customer review${product.reviewCount === 1 ? '' : 's'}`}
                          >
                            <Star className="h-3 w-3 fill-amber-400 text-amber-400" />
                            <span className="tabular-nums">
                              {(product.averageRating ?? 0).toFixed(1)}
                            </span>
                            <span className="text-hills-secondary tabular-nums">
                              ({product.reviewCount})
                            </span>
                          </button>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => setDetailProduct(product)}
                        className="mt-1 block w-full text-left"
                      >
                        <h3 className="line-clamp-1 font-display text-base font-bold text-hills-text transition group-hover:text-hills-green">
                          {product.name}
                        </h3>
                        <p className="mt-0.5 text-xs font-medium text-hills-muted">
                          {product.unitLabel}
                        </p>
                      </button>
                      {product.description ? (
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-hills-secondary">
                          {product.description}
                        </p>
                      ) : null}
                      {product.minOrderQty > 1 || product.minOrderAmountMinor > 0 ? (
                        <p className="mt-2 text-[11px] font-semibold text-amber-700">
                          {product.minOrderQty > 1 ? `Min ${product.minOrderQty} packs` : ''}
                          {product.minOrderQty > 1 && product.minOrderAmountMinor > 0 ? ' · ' : ''}
                          {product.minOrderAmountMinor > 0
                            ? `Min order ${formatInrFromMinor(product.minOrderAmountMinor)}`
                            : ''}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  {/* Price & Basket Control */}
                  <div className="flex items-center justify-between gap-2 border-t border-hills-border/80 px-4 py-3.5">
                    <div className="leading-tight">
                      <p className="text-base font-black text-hills-brown tabular-nums">
                        {product.priceFormatted}
                      </p>
                      {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
                        <p className="text-[11px] text-hills-muted line-through tabular-nums">
                          {product.mrpFormatted}
                        </p>
                      ) : null}
                    </div>

                    {qty === 0 ? (
                      <button
                        type="button"
                        disabled={product.stockQty <= 0}
                        onClick={() =>
                          adjustCart(product.id, product.minOrderQty, product.minOrderQty)
                        }
                        className="rounded-xl bg-hills-green px-3.5 py-2 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {product.stockQty > 0 ? `+ ${t.addToCart.replace(/^Add.*/i, 'Add')}` : t.outOfStock}
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 rounded-xl border border-hills-green bg-hills-green-soft px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => adjustCart(product.id, -1)}
                          aria-label={`Decrease quantity of ${product.name}`}
                          className="rounded-lg p-1 text-hills-green hover:bg-white"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="min-w-[20px] text-center text-xs font-extrabold text-hills-forest tabular-nums">
                          {qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => adjustCart(product.id, 1)}
                          aria-label={`Increase quantity of ${product.name}`}
                          className="rounded-lg p-1 text-hills-green hover:bg-white"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Farm Purity Promise Storytelling */}
      <FarmPurityPromiseSection />

      {/* Verified Customer Stories */}
      <CustomerReviewsSection
        user={user}
        products={catalog?.products ?? []}
        onSelectProduct={(productId) => {
          const found = catalog?.products.find((p) => p.id === productId);
          if (found) setDetailProduct(found);
        }}
        onRequireAuth={() => openAuthModal({ step: 'PHONE' })}
      />

      {/* Interactive FAQ Accordion */}
      <HomeFaqAccordion faqs={catalog?.faqs ?? []} />

      {/* Product Detail Editorial Modal */}
      <ProductDetailModal
        product={detailProduct}
        wishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
        cartQty={detailProduct ? cart[detailProduct.id] ?? 0 : 0}
        freeDeliveryThresholdMinor={catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000}
        onToggleWishlist={(id) => void toggleWishlist(id)}
        onAddToCart={(prod) => adjustCart(prod.id, prod.minOrderQty, prod.minOrderQty)}
        onAdjustCart={(id, delta) => adjustCart(id, delta)}
        onClose={() => setDetailProduct(null)}
      />
    </StoreShell>
  );
}
