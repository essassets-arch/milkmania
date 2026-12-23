'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Heart,
  Leaf,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sunrise,
  Truck,
  X,
} from 'lucide-react';
import {
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from '@milkmania/shared';
import { resolvePublicAsset, resolveStoreMediaUrl } from '@/lib/env';
import type { PublicCatalogProduct } from '@/lib/store-api';
import {
  filterAndSortProducts,
  formatCompactInrFromMinor,
  formatCutoffTime12h,
  type ShopSortMode,
} from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import { SignatureProductCard } from '@/components/SignatureProductCard';
import { ProductDetailModal } from '@/components/StoreV3Widgets';

const MILK_POUCH_FALLBACK_IMAGES = [
  '/images/milk-doorstep-delivery.jpg',
  '/images/hero-farm-morning.jpg',
  '/images/hero-milk-banner.jpg',
];

function ShopCatalogInner() {
  const searchParams = useSearchParams();
  const {
    catalog,
    catalogLoading,
    catalogError,
    user,
    cart,
    adjustCart,
    wishlistIds,
    toggleWishlist,
    openAuthModal,
  } = useStore();

  const initialCategory = searchParams.get('category') || 'ALL';
  const initialQuery = searchParams.get('q') || '';

  const [selectedCategory, setSelectedCategory] = useState<string>(initialCategory);
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [sortBy, setSortBy] = useState<ShopSortMode>('DEFAULT');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [maxPriceMinor, setMaxPriceMinor] = useState<number | null>(null);
  const [filterDrawerOpen, setFilterDrawerOpen] = useState(false);
  const [detailProduct, setDetailProduct] = useState<PublicCatalogProduct | null>(null);

  useEffect(() => {
    const paramCat = searchParams.get('category');
    if (paramCat) setSelectedCategory(paramCat);
  }, [searchParams]);

  const products = catalog?.products ?? [];
  const milkPouches = catalog?.milkPouches ?? [];
  const cutoffTime = formatCutoffTime12h(
    {
      cutoffHourIst: catalog?.operationalRules.cutoffHourIst,
      cutoffMinuteIst: catalog?.operationalRules.cutoffMinuteIst,
      cutoffLabel: catalog?.operationalRules.cutoffLabel,
    },
    false,
  );

  const priceCeilingMinor = useMemo(() => {
    if (products.length === 0) return 500000;
    return Math.max(...products.map((p) => p.priceMinor), 50000);
  }, [products]);

  const filteredProducts = useMemo(
    () =>
      filterAndSortProducts(products, {
        category: selectedCategory,
        wishlistIds,
        searchQuery,
        inStockOnly,
        maxPriceMinor,
        sortBy,
      }),
    [products, selectedCategory, wishlistIds, searchQuery, inStockOnly, maxPriceMinor, sortBy],
  );

  const filteredMilkPouches = useMemo(() => {
    if (selectedCategory !== 'ALL' && selectedCategory !== 'DAIRY') return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return milkPouches;
    return milkPouches.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description ?? '').toLowerCase().includes(q) ||
        'a2 milk pouch subscription'.includes(q),
    );
  }, [milkPouches, selectedCategory, searchQuery]);

  const activeFilterCount =
    (selectedCategory !== 'ALL' ? 1 : 0) +
    (inStockOnly ? 1 : 0) +
    (maxPriceMinor !== null && maxPriceMinor < priceCeilingMinor ? 1 : 0);

  const categories: Array<{ id: string; label: string }> = [
    { id: 'ALL', label: 'All Harvest' },
    ...(['DAIRY', 'VEGETABLES', 'FRUITS', 'SEASONAL'] as ProductCategory[]).map((c) => ({
      id: c,
      label: PRODUCT_CATEGORY_LABELS[c] ?? c,
    })),
  ];

  const resetAllFilters = () => {
    setSelectedCategory('ALL');
    setSearchQuery('');
    setInStockOnly(false);
    setMaxPriceMinor(null);
    setSortBy('DEFAULT');
  };

  const singleSpotlightProduct = filteredProducts.length === 1 ? filteredProducts[0] : null;

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Compact Editorial Warm-Ivory Collection Header */}
      <section className="w-full border-b border-[#EAE0D3] bg-[#FAF7F1] py-8 sm:py-11">
        <div className="mx-auto max-w-[1380px] px-4 text-center sm:px-6">
          <h1 className="oh-editorial-heading text-3xl sm:text-[42px] sm:leading-[1.12]">
            {selectedCategory === 'DAIRY'
              ? 'Pure A2 Bilona Ghee & Dairy'
              : selectedCategory === 'VEGETABLES'
                ? 'Fresh Organic Vegetables'
                : selectedCategory === 'FRUITS'
                  ? 'Seasonal Orchard Fruits'
                  : selectedCategory === 'SAVED'
                    ? 'Your Saved Farm Favorites'
                    : 'Shop All Organic Farm Harvest'}
          </h1>
          <p className="mx-auto mt-2.5 max-w-2xl text-xs leading-relaxed text-[#52463D] sm:text-sm">
            Every jar of hand-churned A2 bilona ghee, daily milk pouch, and seasonal harvest is
            packed fresh from our Gir farm and delivered straight to your doorstep.
          </p>

          {/* Subtle Hairline Farm Trust Bar */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] font-semibold text-[#00422B] sm:text-xs">
            <span className="inline-flex items-center gap-1.5">
              <Leaf className="h-3.5 w-3.5 text-[#056340]" />
              100% Single-Origin Gir Farm
            </span>
            <span className="hidden h-3 w-px bg-[#D9CCB9] sm:inline-block" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5">
              <Truck className="h-3.5 w-3.5 text-[#056340]" />
              Chilled Morning Delivery
            </span>
            <span className="hidden h-3 w-px bg-[#D9CCB9] sm:inline-block" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-[#056340]" />
              Zero Preservatives or Additives
            </span>
          </div>
        </div>
      </section>

      {/* Main Collection Content */}
      <section className="mx-auto max-w-[1380px] space-y-8 px-4 py-8 sm:px-6 sm:py-10">
        {catalogError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-hills-danger">
            {catalogError}
          </div>
        ) : null}

        {/* Unified Sculpted Controls Bar */}
        <div className="space-y-3 rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1]/80 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Category Pills */}
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:pb-0">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                    selectedCategory === cat.id
                      ? 'bg-[#00422B] text-white shadow-sm'
                      : 'border border-[#E5D9C8] bg-white text-[#4E463E] hover:border-[#056340]/50 hover:text-[#00422B]'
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
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                  selectedCategory === 'SAVED'
                    ? 'bg-[#A03315] text-white shadow-sm'
                    : 'border border-[#E5D9C8] bg-white text-[#4E463E] hover:border-[#A03315] hover:text-[#A03315]'
                }`}
              >
                <Heart
                  className={`h-3.5 w-3.5 ${selectedCategory === 'SAVED' ? 'fill-current' : ''}`}
                />
                Saved{wishlistIds.length > 0 ? ` (${wishlistIds.length})` : ''}
              </button>
            </div>

            {/* Search, Custom-Styled Sort, and Filter Button */}
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center lg:shrink-0">
              <div className="relative flex-1 sm:w-64 lg:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#6F655B]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search A2 ghee, milk, harvest..."
                  aria-label="Search farm products"
                  className="min-h-[40px] w-full rounded-full border border-[#E2D5C5] bg-white py-2 pl-10 pr-9 text-xs font-medium text-[#161514] placeholder:text-[#7D7368] focus:border-[#056340] focus:outline-none sm:text-sm"
                />
                {searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#6F655B] hover:bg-[#FAF7F1]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:flex-initial">
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value as ShopSortMode)}
                    aria-label="Sort farm products"
                    className="min-h-[40px] w-full appearance-none rounded-full border border-[#E2D5C5] bg-white py-2 pl-4 pr-9 text-xs font-bold text-[#161514] focus:border-[#056340] focus:outline-none"
                  >
                    <option value="DEFAULT">Sort: Featured</option>
                    <option value="PRICE_ASC">Price: Low to High</option>
                    <option value="PRICE_DESC">Price: High to Low</option>
                    <option value="DISCOUNT">Best Savings</option>
                    <option value="RATING">Top Rated</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5A4E44]" />
                </div>

                <button
                  type="button"
                  onClick={() => setFilterDrawerOpen(true)}
                  className="btn-terra inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold shadow-sm"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filter
                  {activeFilterCount > 0 ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-white px-1 text-[10px] font-extrabold text-[#A03315]">
                      {activeFilterCount}
                    </span>
                  ) : null}
                </button>
              </div>
            </div>
          </div>

          {/* Crisp Results Meta Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE0D3]/80 pt-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 text-[#5A4E44]">
              <span className="font-semibold text-[#00422B]">
                {filteredProducts.length}{' '}
                {filteredProducts.length === 1 ? 'farm store item' : 'farm store items'}
                {filteredMilkPouches.length > 0
                  ? ` · ${filteredMilkPouches.length} daily A2 milk plans`
                  : ''}
              </span>

              {activeFilterCount > 0 || searchQuery.trim() ? (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="font-bold text-[#A03315] underline underline-offset-4 hover:text-[#056340]"
                >
                  Clear filters
                </button>
              ) : null}
            </div>

            <Link
              href="/milk-plan"
              className="inline-flex items-center gap-1.5 font-bold text-[#056340] transition hover:text-[#A03315]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Configure Daily A2 Milk Plan
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Adaptive Store Product Grid — Balanced Spotlight when 1–2 items, Full 4-Col Grid when 3+ */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-[410px] animate-pulse rounded-2xl bg-[#FAF7F1]" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_12px_36px_-24px_rgba(35,26,19,0.14)]">
            <div className="grid grid-cols-1 items-center md:grid-cols-12">
              <div className="space-y-4 p-8 text-center md:col-span-7 md:p-10 md:text-left">
                <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                  {selectedCategory === 'SAVED'
                    ? 'No saved favorites yet'
                    : 'Fresh Seasonal Harvest Arriving Soon'}
                </h2>
                <p className="max-w-lg text-xs leading-relaxed text-[#52463D] sm:text-sm">
                  {selectedCategory === 'SAVED'
                    ? 'Tap the heart on any farm staple to keep your family favorites one click away.'
                    : 'Our growers harvest strictly in season with zero cold-storage stockpiling. Browse our available A2 bilona dairy or start your daily morning milk plan.'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3 pt-1 md:justify-start">
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="btn-terra inline-flex min-h-[42px] items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm"
                  >
                    Browse All Available
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <Link
                    href="/milk-plan"
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                  >
                    Start Daily A2 Milk
                  </Link>
                </div>
              </div>
              <div className="relative h-56 overflow-hidden bg-[#ECE3D5] md:col-span-5 md:h-full md:min-h-[260px]">
                <img
                  src={resolvePublicAsset(
                    selectedCategory === 'VEGETABLES'
                      ? '/images/cat-vegetables.jpg'
                      : selectedCategory === 'FRUITS'
                        ? '/images/cat-fruits.jpg'
                        : '/images/farm-purity-story.jpg',
                  )}
                  alt="Organic HILLS seasonal farm produce"
                  className="h-full w-full object-cover object-center md:absolute md:inset-0"
                />
              </div>
            </div>
          </div>
        ) : filteredProducts.length <= 2 ? (
          <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
            <div
              className={`grid grid-cols-1 gap-5 ${
                filteredProducts.length === 1
                  ? 'lg:col-span-4'
                  : 'sm:grid-cols-2 lg:col-span-7'
              }`}
            >
              {filteredProducts.map((product) => (
                <SignatureProductCard
                  key={product.id}
                  product={product}
                  qty={cart[product.id] ?? 0}
                  isSaved={wishlistIds.includes(product.id)}
                  onOpenDetail={setDetailProduct}
                  onToggleWishlist={(id) => void toggleWishlist(id)}
                  onAdd={(prod) => adjustCart(prod.id, prod.minOrderQty, prod.minOrderQty)}
                  onAdjust={(id, delta) => adjustCart(id, delta)}
                  imageAspectClass={
                    filteredProducts.length === 1 ? 'aspect-[16/10.5]' : 'aspect-[4/3.4]'
                  }
                />
              ))}
            </div>

            {/* Balanced Editorial Craft Feature — Fills Grid Cleanly When 1–2 Items Match */}
            {singleSpotlightProduct ? (
              <div className="relative overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_12px_36px_-24px_rgba(35,26,19,0.16)] lg:col-span-8">
                <div className="grid h-full grid-cols-1 md:grid-cols-12">
                  <div className="flex flex-col justify-center gap-5 p-6 sm:p-8 lg:p-9 md:col-span-7">
                    <div className="space-y-2.5">
                      <h2 className="oh-editorial-heading text-[26px] leading-[1.15] sm:text-[31px]">
                        Small-Batch Farm Craft, Direct From Our Gir Pastures
                      </h2>
                      <p className="text-[13.5px] leading-relaxed text-[#4A4038]">
                        Hand-churned using traditional wooden bilona from whole A2 Gir cow curd and
                        packed in glass jars — zero industrial shortcuts, preservatives, or
                        middlemen.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 divide-x divide-[#E2D4C1] border-y border-[#E2D4C1] py-3.5">
                      {[
                        { value: '100% A2', label: 'Pure Gir Herd' },
                        { value: 'Bilona', label: 'Slow Hand-Churned' },
                        { value: 'Glass Jar', label: 'Fresh Sealed' },
                      ].map((stat, idx) => (
                        <div
                          key={stat.label}
                          className={
                            idx === 0 ? 'pr-3' : idx === 1 ? 'px-3 sm:px-4' : 'pl-3 sm:pl-4'
                          }
                        >
                          <p className="text-[15px] font-extrabold tracking-tight text-[#00422B] sm:text-base">
                            {stat.value}
                          </p>
                          <p className="mt-0.5 text-[11px] font-medium text-[#5A4E44]">
                            {stat.label}
                          </p>
                        </div>
                      ))}
                    </div>

                    <ul className="space-y-2 text-[13px] font-medium text-[#1E352B]">
                      {[
                        'Rich golden granular texture with authentic roasted aroma',
                        'Delivered chilled straight to your doorstep with morning routes',
                        'Free doorstep delivery on eligible farm orders',
                      ].map((point) => (
                        <li key={point} className="flex items-start gap-2.5">
                          <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#E7F4EE] text-[#056340]">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </span>
                          <span className="leading-snug">{point}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setDetailProduct(singleSpotlightProduct)}
                        className="btn-terra inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm"
                      >
                        Inspect Full Details
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <Link
                        href="/milk-plan"
                        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                      >
                        Pair With Daily A2 Milk
                      </Link>
                    </div>
                  </div>

                  <div className="relative min-h-[240px] overflow-hidden bg-[#ECE3D5] md:col-span-5 md:min-h-0">
                    <img
                      src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                      alt="Organic HILLS Gir farm bilona ghee and morning harvest"
                      className="h-full w-full object-cover object-center md:absolute md:inset-0"
                    />
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#161514]/75 via-[#161514]/20 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-black/35 px-3.5 py-2.5 text-white backdrop-blur-md">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478]">
                          Gir Farm · Small Batch
                        </p>
                        <p className="truncate text-xs font-semibold text-white">
                          Pure Bilona A2 Ghee &amp; Raw Dairy
                        </p>
                      </div>
                      <Sunrise className="h-4 w-4 shrink-0 text-[#E8C478]" />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] shadow-[0_12px_36px_-24px_rgba(35,26,19,0.16)] lg:col-span-5">
                <div className="relative h-52 w-full shrink-0 overflow-hidden bg-[#ECE3D5]">
                  <img
                    src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                    alt="Organic HILLS fresh morning farm harvest"
                    className="h-full w-full object-cover object-center"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#161514]/70 to-transparent"
                    aria-hidden="true"
                  />
                  <span className="absolute bottom-3 left-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478] backdrop-blur-md">
                    <Sunrise className="h-3 w-3" />
                    Small-Batch Morning Harvest
                  </span>
                </div>

                <div className="flex flex-1 flex-col justify-center gap-4 p-6">
                  <h2 className="oh-editorial-heading text-2xl leading-tight">
                    Crafted Fresh Every Morning
                  </h2>
                  <ul className="space-y-2 border-y border-[#E2D4C1] py-3.5 text-xs font-medium text-[#1E352B]">
                    {[
                      '100% single-origin indigenous Gir farm dairy',
                      'Zero synthetic preservatives, colours, or middlemen',
                      'Delivered chilled straight to your doorstep',
                    ].map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#056340]" />
                        <span className="leading-snug">{item}</span>
                      </li>
                    ))}
                  </ul>
                  <Link
                    href="/milk-plan"
                    className="btn-terra inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold shadow-sm"
                  >
                    Start Daily A2 Milk Plan
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {filteredProducts.map((product) => (
              <SignatureProductCard
                key={product.id}
                product={product}
                qty={cart[product.id] ?? 0}
                isSaved={wishlistIds.includes(product.id)}
                onOpenDetail={setDetailProduct}
                onToggleWishlist={(id) => void toggleWishlist(id)}
                onAdd={(prod) => adjustCart(prod.id, prod.minOrderQty, prod.minOrderQty)}
                onAdjust={(id, delta) => adjustCart(id, delta)}
              />
            ))}
          </div>
        )}

        {/* Daily A2 Cow Milk Subscriptions Section — Keeps /shop Rich & Complete */}
        {!catalogLoading && filteredMilkPouches.length > 0 ? (
          <div className="border-t border-[#EFE7DC] pt-10">
            <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                  Daily A2 Gir Cow Milk Subscriptions
                </h2>
                <p className="mt-1.5 text-xs text-[#52463D] sm:text-sm">
                  Delivered quietly between 5:30 AM and 7:30 AM · Pause or adjust quantity anytime
                  before {cutoffTime}.
                </p>
              </div>
              <Link
                href="/milk-plan"
                className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-full border border-[#056340]/45 bg-white px-5 text-xs font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                Customize Daily Schedule
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {filteredMilkPouches.map((pouch, idx) => {
                const litres = pouch.volumeMl / 1000;
                const perLitreMinor =
                  litres > 0 ? Math.round(pouch.priceMinor / litres) : pouch.priceMinor;
                const fallbackPath =
                  MILK_POUCH_FALLBACK_IMAGES[idx % MILK_POUCH_FALLBACK_IMAGES.length] ??
                  '/images/milk-doorstep-delivery.jpg';
                const pouchImg =
                  resolveStoreMediaUrl(pouch.imageUrl) ?? resolvePublicAsset(fallbackPath);

                return (
                  <article
                    key={pouch.id}
                    className="group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#EAE0D3] bg-white shadow-[0_2px_16px_rgba(35,26,19,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-[#056340]/50 hover:shadow-[0_18px_40px_-14px_rgba(5,99,64,0.14)]"
                  >
                    <div>
                      <Link
                        href="/milk-plan"
                        className="relative block aspect-[16/10] w-full overflow-hidden bg-[#F2EBE1]"
                      >
                        <img
                          src={pouchImg}
                          alt={pouch.name}
                          className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
                        />
                        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#00422B]/25 via-transparent to-transparent" />
                      </Link>

                      <div className="space-y-2 px-4 pb-3 pt-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#056340]">
                            Daily A2 Milk
                          </span>
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#52463D]">
                            <Sunrise className="h-3 w-3 text-[#A03315]" />
                            5:30 AM Drop
                          </span>
                        </div>

                        <Link href="/milk-plan" className="block">
                          <h3 className="font-display line-clamp-1 text-[18px] font-medium leading-snug text-[#00422B] transition group-hover:text-[#A03315]">
                            {pouch.name}
                          </h3>
                          <p className="mt-1 line-clamp-2 min-h-[34px] text-xs leading-relaxed text-[#3F3A35]">
                            {pouch.description ||
                              'Chilled single-origin Gir cow A2 milk delivered quietly every morning.'}
                          </p>
                        </Link>

                        <div className="flex items-center justify-between gap-2 border-t border-[#EFE7DC] pt-2.5">
                          <div className="flex items-baseline gap-1.5">
                            <span className="text-lg font-extrabold tabular-nums text-[#161514]">
                              {formatCompactInrFromMinor(pouch.priceMinor)}
                            </span>
                            <span className="text-[11px] font-medium text-[#5A4E44]">
                              ({formatCompactInrFromMinor(perLitreMinor)}/L)
                            </span>
                          </div>
                          <span className="rounded-md bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#056340]">
                            {litres.toFixed(1).replace(/\.0$/, '')} L · Free Drop
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="px-4 pb-4 pt-1">
                      <Link
                        href="/milk-plan"
                        className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-[#056340] px-4 py-2 text-xs font-bold tracking-wide text-white shadow-sm transition hover:bg-[#00422B]"
                      >
                        Schedule Daily Delivery
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {/* Left Slide-Over Filter Drawer */}
      {filterDrawerOpen ? (
        <div
          className="fixed inset-0 z-50 flex bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Filter farm products"
          onClick={() => setFilterDrawerOpen(false)}
        >
          <div
            className="flex h-full w-full max-w-xs flex-col bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#EAE0D3] px-5 py-4">
              <h2 className="oh-editorial-heading text-xl">Filter Harvest</h2>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                aria-label="Close filters"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E5D9C8] text-[#161514] hover:bg-[#FAF7F1]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-6 overflow-y-auto p-5">
              {/* Availability */}
              <div className="space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#A03315]">
                  Availability
                </p>
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#EAE0D3] bg-[#FAF7F1] px-3.5 py-3 text-xs font-bold text-[#161514]">
                  <span>In Stock Only</span>
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E2D5C5] text-[#056340] focus:ring-[#056340]"
                  />
                </label>
              </div>

              {/* Price Ceiling */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-[#A03315]">
                    Max Price
                  </p>
                  <span className="text-xs font-extrabold tabular-nums text-[#056340]">
                    {formatCompactInrFromMinor(maxPriceMinor ?? priceCeilingMinor)}
                  </span>
                </div>
                <input
                  type="range"
                  min={5000}
                  max={priceCeilingMinor}
                  step={2500}
                  value={maxPriceMinor ?? priceCeilingMinor}
                  onChange={(e) => setMaxPriceMinor(Number(e.target.value))}
                  className="w-full accent-[#056340]"
                />
                <div className="flex justify-between text-[11px] text-[#6F655B] tabular-nums">
                  <span>₹50</span>
                  <span>{formatCompactInrFromMinor(priceCeilingMinor)}</span>
                </div>
              </div>

              {/* Category Radios */}
              <div className="space-y-2">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[#A03315]">
                  Category
                </p>
                <div className="space-y-1.5">
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSelectedCategory(cat.id)}
                      className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                        selectedCategory === cat.id
                          ? 'border-[#056340] bg-[#E7F4EE] text-[#00422B]'
                          : 'border-[#EAE0D3] bg-white text-[#4E463E] hover:bg-[#FAF7F1]'
                      }`}
                    >
                      <span>{cat.label}</span>
                      {selectedCategory === cat.id ? (
                        <span className="text-[#056340]">●</span>
                      ) : null}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-[#EAE0D3] p-4">
              <button
                type="button"
                onClick={resetAllFilters}
                className="flex-1 rounded-full border border-[#E2D5C5] py-2.5 text-xs font-bold text-[#161514] hover:bg-[#FAF7F1]"
              >
                Clear All
              </button>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                className="btn-terra flex-1 rounded-full py-2.5 text-xs font-bold"
              >
                Show {filteredProducts.length}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Product Detail Modal */}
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

export default function ShopPage() {
  return (
    <Suspense
      fallback={
        <StoreShell mainClassName="w-full flex-1 bg-white">
          <div className="mx-auto max-w-[1380px] px-4 py-16">
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-[410px] animate-pulse rounded-2xl bg-[#FAF7F1]" />
              ))}
            </div>
          </div>
        </StoreShell>
      }
    >
      <ShopCatalogInner />
    </Suspense>
  );
}
