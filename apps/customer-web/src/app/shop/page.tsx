'use client';

import React, { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Heart,
  Leaf,
  Search,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatInrFromMinor,
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from '@milkmania/shared';
import type { PublicCatalogProduct } from '@/lib/store-api';
import { filterAndSortProducts, type ShopSortMode } from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import { SignatureProductCard } from '@/components/SignatureProductCard';
import { ProductDetailModal } from '@/components/StoreV3Widgets';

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

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Warm Ivory Collection Header */}
      <section className="w-full border-b border-[#E8D9C6] bg-[#FFFFF0] py-10 sm:py-14">
        <div className="mx-auto max-w-[1380px] px-4 text-center sm:px-6">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#056340]/20 bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#056340]">
            <Leaf className="h-3.5 w-3.5" />
            Direct Farm Store · Zero Middlemen
          </span>
          <h1 className="oh-editorial-heading mt-3 text-3xl sm:text-5xl">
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
          <p className="mx-auto mt-2 max-w-2xl text-xs leading-relaxed text-[#727373] sm:text-sm">
            Every jar of A2 bilona ghee, seasonal vegetable basket, and orchard harvest is packed
            fresh from our Gir farm &amp; partner growers and delivered straight to your doorstep.
          </p>
        </div>
      </section>

      {/* Main Collection Content */}
      <section className="mx-auto max-w-[1380px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {catalogError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-hills-danger">
            {catalogError}
          </div>
        ) : null}

        {/* GauNeeti-Inspired Top Toolbar: Terracotta Filter Pill + Search + Sort Dropdown */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setFilterDrawerOpen(true)}
              className="btn-terra inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 py-2 text-xs font-bold shadow-soft"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Filter
              {activeFilterCount > 0 ? (
                <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1.5 text-[10px] font-extrabold text-[#A03315]">
                  {activeFilterCount}
                </span>
              ) : null}
            </button>

            <span className="text-xs font-semibold text-[#727373]">
              {filteredProducts.length}{' '}
              {filteredProducts.length === 1 ? 'product' : 'products'}
            </span>

            {activeFilterCount > 0 || searchQuery.trim() ? (
              <button
                type="button"
                onClick={resetAllFilters}
                className="text-xs font-bold text-[#A03315] underline underline-offset-4 hover:text-[#056340]"
              >
                Reset
              </button>
            ) : null}
          </div>

          <div className="flex flex-1 flex-col gap-2.5 sm:flex-row sm:items-center md:max-w-xl md:justify-end">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#727373]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search A2 ghee, vegetables, fruits..."
                aria-label="Search farm products"
                className="min-h-[42px] w-full rounded-full border border-[#E8D9C6] bg-[#FFFFF0]/60 py-2 pl-10 pr-9 text-sm text-[#101010] focus:border-[#056340] focus:bg-white focus:outline-none"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full p-1 text-[#727373] hover:bg-stone-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as ShopSortMode)}
              aria-label="Sort farm products"
              className="min-h-[42px] shrink-0 rounded-full border border-[#E8D9C6] bg-white px-4 py-2 text-xs font-bold text-[#101010] focus:border-[#056340] focus:outline-none"
            >
              <option value="DEFAULT">Sort by: Featured</option>
              <option value="PRICE_ASC">Price: Low to High</option>
              <option value="PRICE_DESC">Price: High to Low</option>
              <option value="DISCOUNT">Best Savings</option>
              <option value="RATING">Top Rated</option>
            </select>
          </div>
        </div>

        {/* Category Quick Pills */}
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCategory(cat.id)}
              className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition ${
                selectedCategory === cat.id
                  ? 'bg-[#056340] text-white shadow-soft'
                  : 'border border-[#E8D9C6] bg-white text-[#4E4C4A] hover:border-[#A03315] hover:text-[#A03315]'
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
                ? 'bg-[#A03315] text-white shadow-soft'
                : 'border border-[#E8D9C6] bg-white text-[#4E4C4A] hover:border-[#A03315] hover:text-[#A03315]'
            }`}
          >
            <Heart className={`h-3.5 w-3.5 ${selectedCategory === 'SAVED' ? 'fill-current' : ''}`} />
            Saved{wishlistIds.length > 0 ? ` (${wishlistIds.length})` : ''}
          </button>
          <Link
            href="/milk-plan"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[#056340]/35 bg-[#E7F4EE] px-4 py-2 text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Daily A2 Milk Subscription
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {/* 4-Column Unified SignatureProductCard Grid */}
        {catalogLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
              <div key={n} className="h-[410px] animate-pulse rounded-2xl bg-[#FFFFF0]" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="space-y-3 rounded-3xl border border-[#E8D9C6] bg-[#FFFFF0] p-12 text-center shadow-soft">
            <p className="oh-editorial-heading text-2xl">
              {selectedCategory === 'SAVED'
                ? 'No saved favorites yet'
                : 'No matching farm harvest found'}
            </p>
            <p className="text-xs text-[#727373]">
              {selectedCategory === 'SAVED'
                ? 'Tap the heart on any product to keep your family staples one tap away.'
                : 'Try adjusting your price range, search text, or category filter.'}
            </p>
            <button
              type="button"
              onClick={resetAllFilters}
              className="btn-terra rounded-full px-6 py-2.5 text-xs font-bold"
            >
              Show All Products
            </button>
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
            <div className="flex items-center justify-between border-b border-[#E8D9C6] px-5 py-4">
              <h2 className="oh-editorial-heading text-xl">Filter Harvest</h2>
              <button
                type="button"
                onClick={() => setFilterDrawerOpen(false)}
                aria-label="Close filters"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E8D9C6] text-[#101010]"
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
                <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[#E8D9C6] bg-[#FFFFF0] px-3.5 py-3 text-xs font-bold text-[#101010]">
                  <span>In Stock Only</span>
                  <input
                    type="checkbox"
                    checked={inStockOnly}
                    onChange={(e) => setInStockOnly(e.target.checked)}
                    className="h-4 w-4 rounded border-[#E8D9C6] text-[#056340] focus:ring-[#056340]"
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
                    {formatInrFromMinor(maxPriceMinor ?? priceCeilingMinor)}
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
                <div className="flex justify-between text-[11px] text-[#727373] tabular-nums">
                  <span>₹50</span>
                  <span>{formatInrFromMinor(priceCeilingMinor)}</span>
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
                          : 'border-[#E8D9C6] bg-white text-[#4E4C4A] hover:bg-[#FFFFF0]'
                      }`}
                    >
                      <span>{cat.label}</span>
                      {selectedCategory === cat.id ? <span className="text-[#056340]">●</span> : null}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 border-t border-[#E8D9C6] p-4">
              <button
                type="button"
                onClick={resetAllFilters}
                className="flex-1 rounded-full border border-[#E8D9C6] py-2.5 text-xs font-bold text-[#101010] hover:bg-[#FFFFF0]"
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
                <div key={n} className="h-[410px] animate-pulse rounded-2xl bg-[#FFFFF0]" />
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
