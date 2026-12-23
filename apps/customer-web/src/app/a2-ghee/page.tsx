'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  Heart,
  Leaf,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Star,
  Sunrise,
  Truck,
} from 'lucide-react';
import { resolvePublicAsset } from '@/lib/env';
import {
  storeApi,
  type PublicCatalogProduct,
  type PublicReviewItem,
} from '@/lib/store-api';
import {
  formatCompactInrFromMinor,
  formatCutoffTime12h,
  resolveProductDisplayImage,
} from '@/lib/storefront-helpers';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';
import { SignatureProductCard } from '@/components/SignatureProductCard';
import { ProductDetailModal } from '@/components/StoreV3Widgets';

const BILONA_STAGES = [
  {
    step: '01',
    title: 'Open-Pasture Gir Herd',
    body: 'Free-grazing indigenous Gir cows nourished on natural green pastures and chemical-free fodder.',
  },
  {
    step: '02',
    title: 'Dawn Hand-Milking',
    body: 'Fresh single-origin A2 milk collected early every morning with zero hormones or additives.',
  },
  {
    step: '03',
    title: 'Clay-Pot Whole Curd',
    body: 'Gently simmered milk is cultured overnight in earthen vessels into thick, probiotic-rich whole curd.',
  },
  {
    step: '04',
    title: 'Wooden Bilona Churning',
    body: 'Hand-churned bi-directionally at dawn using traditional wooden mathani to gather cultured white butter.',
  },
  {
    step: '05',
    title: 'Slow Clarify & Glass Seal',
    body: 'Slow-heated into luminous granular golden ghee and sealed fresh inside food-grade glass jars.',
  },
];

const COMPARISON_ROWS = [
  {
    aspect: 'Churning Method',
    organicHills: 'Traditional bi-directional wooden bilona from whole cultured curd',
    commercial: 'High-speed industrial cream separator directly from raw milk fat',
  },
  {
    aspect: 'Milk Source',
    organicHills: '100% single-origin indigenous Gir cow A2 milk (~30L per 1L ghee)',
    commercial: 'Mixed-herd bulk dairy collected across multiple commercial farms',
  },
  {
    aspect: 'Texture & Aroma',
    organicHills: 'Rich golden granular (danedar) crystals with deep roasted aroma',
    commercial: 'Flat pale waxy texture with mild processed dairy smell',
  },
  {
    aspect: 'Purity & Storage',
    organicHills: 'Zero preservatives, colour, or middlemen · Sealed in glass jars',
    commercial: 'Often packed in plastic tubs with extended warehouse shelf cycles',
  },
];

export default function A2GheePage() {
  const {
    catalog,
    catalogLoading,
    cart,
    adjustCart,
    wishlistIds,
    toggleWishlist,
    openCart,
  } = useStore();

  const allProducts = catalog?.products ?? [];

  const gheeProducts = useMemo(() => {
    const dairy = allProducts.filter(
      (p) =>
        p.category === 'DAIRY' ||
        /ghee|bilona|makkhan|butter/i.test(p.name),
    );
    return dairy.sort((a, b) => {
      const aGhee = /ghee|bilona/i.test(a.name) ? 1 : 0;
      const bGhee = /ghee|bilona/i.test(b.name) ? 1 : 0;
      if (bGhee !== aGhee) return bGhee - aGhee;
      return b.priceMinor - a.priceMinor;
    });
  }, [allProducts]);

  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedGalleryIdx, setSelectedGalleryIdx] = useState(0);
  const [draftQty, setDraftQty] = useState(1);
  const [openAccordion, setOpenAccordion] = useState<'CRAFT' | 'PURITY' | 'DELIVERY'>('CRAFT');
  const [detailProduct, setDetailProduct] = useState<PublicCatalogProduct | null>(null);
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);

  const activeProduct: PublicCatalogProduct | null = useMemo(() => {
    if (gheeProducts.length === 0) return null;
    if (selectedProductId) {
      const found = gheeProducts.find((p) => p.id === selectedProductId);
      if (found) return found;
    }
    return gheeProducts[0] ?? null;
  }, [gheeProducts, selectedProductId]);

  useEffect(() => {
    if (activeProduct) {
      setDraftQty(Math.max(1, activeProduct.minOrderQty || 1));
      setSelectedGalleryIdx(0);
    }
  }, [activeProduct?.id]);

  useEffect(() => {
    let cancelled = false;
    storeApi
      .getPublicReviews({ limit: 3, productId: activeProduct?.id })
      .then((res) => {
        if (!cancelled) setReviews(res.items ?? []);
      })
      .catch(() => {
        if (!cancelled) setReviews([]);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProduct?.id]);

  const otherDairyProducts = useMemo(
    () => gheeProducts.filter((p) => p.id !== activeProduct?.id),
    [gheeProducts, activeProduct?.id],
  );

  const primaryImage = activeProduct
    ? resolveProductDisplayImage(activeProduct)
    : resolvePublicAsset('/images/product-a2-ghee.jpg');

  const galleryItems = useMemo(
    () => [
      {
        src: primaryImage,
        label: '500 ml Glass Jar',
        alt: activeProduct?.name || 'Pure A2 Gir Cow Bilona Ghee glass jar',
      },
      {
        src: resolvePublicAsset('/images/farm-purity-story.jpg'),
        label: 'Morning Farm Batch',
        alt: 'Organic HILLS small-batch A2 bilona ghee and chilled milk',
      },
      {
        src: resolvePublicAsset('/images/bilona-story-illustration.jpg'),
        label: 'Traditional Bilona',
        alt: 'Traditional Vedic wooden bilona churning from whole A2 curd',
      },
    ],
    [primaryImage, activeProduct?.name],
  );

  const currentGallery = galleryItems[selectedGalleryIdx] ?? galleryItems[0]!;
  const cartQty = activeProduct ? cart[activeProduct.id] ?? 0 : 0;
  const isSaved = activeProduct ? wishlistIds.includes(activeProduct.id) : false;

  const savingsMinor =
    activeProduct && activeProduct.mrpMinor && activeProduct.mrpMinor > activeProduct.priceMinor
      ? activeProduct.mrpMinor - activeProduct.priceMinor
      : 0;

  const freeDeliveryThresholdMinor =
    catalog?.businessProfile?.freeDeliveryThresholdMinor ?? 50000;
  const cutoffShort = formatCutoffTime12h(catalog?.operationalRules, false);

  const handleAddToBasket = () => {
    if (!activeProduct || activeProduct.stockQty <= 0) return;
    adjustCart(activeProduct.id, draftQty, activeProduct.minOrderQty);
  };

  const handleBuyNow = () => {
    if (!activeProduct || activeProduct.stockQty <= 0) return;
    if (cartQty === 0) {
      adjustCart(activeProduct.id, draftQty, activeProduct.minOrderQty);
    }
    openCart();
  };

  const accordionItems = [
    {
      id: 'CRAFT' as const,
      title: 'Traditional Bilona Craft & Aroma',
      body:
        activeProduct?.description ||
        'Prepared in small dawn batches by slow-churning whole cultured A2 Gir cow curd with a wooden bilona and simmering gently over a low flame for rich granular texture and roasted aroma.',
    },
    {
      id: 'PURITY' as const,
      title: 'Purity & Nutrition',
      body:
        activeProduct?.nutritionInfo ||
        '100% Pure A2 Gir Cow Milk Fat · Hand-Churned Bilona Method · Naturally rich in butyric acid and fat-soluble vitamins · Zero preservatives, synthetic flavour, or added colour.',
    },
    {
      id: 'DELIVERY' as const,
      title: 'Morning Delivery & Glass Jar Storage',
      body: `${
        activeProduct?.shelfLifeDays
          ? `Best enjoyed within ${activeProduct.shelfLifeDays} days; store in a cool, dry place with a dry spoon. `
          : 'Sealed fresh in glass jars; keep tightly closed in a cool, dry kitchen shelf using a clean dry spoon. '
      }${
        activeProduct?.allowCod ?? true
          ? 'Pay online (UPI / Card), from Wallet, or Cash on Delivery. '
          : 'Pay securely online via UPI, Card, or Wallet. '
      }${
        freeDeliveryThresholdMinor > 0
          ? `Free doorstep delivery on store orders above ${formatCompactInrFromMinor(freeDeliveryThresholdMinor)}.`
          : 'Free morning doorstep delivery across our service areas.'
      }`,
    },
  ];

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* 1. Above-the-Fold Flagship Bilona Ghee Studio & Direct-Buy Showcase */}
      <section className="w-full border-b border-[#EAE0D3] bg-[#FAF7F1] py-8 sm:py-12">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          {catalogLoading && !activeProduct ? (
            <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-12">
              <div className="aspect-[4/3] animate-pulse rounded-3xl bg-[#EFE6D8] lg:col-span-6" />
              <div className="space-y-4 lg:col-span-6">
                <div className="h-10 w-3/4 animate-pulse rounded-xl bg-[#EFE6D8]" />
                <div className="h-6 w-1/2 animate-pulse rounded-xl bg-[#EFE6D8]" />
                <div className="h-36 animate-pulse rounded-2xl bg-[#EFE6D8]" />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
              {/* Left: Studio Product Gallery */}
              <div className="space-y-3.5 lg:col-span-6">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#F2EBE1] shadow-[0_18px_48px_-24px_rgba(35,26,19,0.2)]">
                  <img
                    src={currentGallery.src}
                    alt={currentGallery.alt}
                    className="h-full w-full object-cover object-center transition duration-500"
                  />
                  <div
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/35 via-transparent to-transparent"
                    aria-hidden="true"
                  />

                  {activeProduct?.discountPercent && activeProduct.discountPercent > 0 ? (
                    <span className="pointer-events-none absolute left-4 top-4 rounded-full bg-[#00422B]/95 px-3 py-1 text-[11px] font-bold tracking-wider text-white shadow-sm backdrop-blur-sm">
                      {activeProduct.discountPercent}% OFF
                    </span>
                  ) : null}

                  {activeProduct ? (
                    <button
                      type="button"
                      onClick={() => void toggleWishlist(activeProduct.id)}
                      aria-label={
                        isSaved
                          ? `Remove ${activeProduct.name} from saved items`
                          : `Save ${activeProduct.name} to wishlist`
                      }
                      className={`absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-full shadow-sm backdrop-blur-sm transition ${
                        isSaved
                          ? 'bg-white text-red-600 ring-1 ring-red-200'
                          : 'bg-white/90 text-[#4A443E] hover:bg-white hover:text-[#A03315]'
                      }`}
                    >
                      <Heart className={`h-4 w-4 ${isSaved ? 'fill-current' : ''}`} />
                    </button>
                  ) : null}

                  <span className="absolute bottom-4 left-4 rounded-full border border-white/25 bg-black/35 px-3.5 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                    {currentGallery.label}
                  </span>
                </div>

                {/* 3-Thumbnail Gallery Switcher */}
                <div className="grid grid-cols-3 gap-2 sm:gap-3">
                  {galleryItems.map((item, idx) => {
                    const isSelected = idx === selectedGalleryIdx;
                    return (
                      <button
                        key={item.label}
                        type="button"
                        onClick={() => setSelectedGalleryIdx(idx)}
                        className={`group relative overflow-hidden rounded-xl border bg-[#F2EBE1] text-left transition sm:rounded-2xl ${
                          isSelected
                            ? 'border-[#00422B] ring-2 ring-[#00422B]/25'
                            : 'border-[#E5D9C8] opacity-80 hover:opacity-100'
                        }`}
                      >
                        <div className="aspect-[16/10] w-full overflow-hidden">
                          <img
                            src={item.src}
                            alt={item.alt}
                            className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                          />
                        </div>
                        <p className="truncate bg-white px-2 py-1.5 text-[10px] font-bold text-[#00422B] sm:px-2.5 sm:text-[11px]">
                          {item.label}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Right: Executive Direct-Buy Box */}
              <div className="space-y-5 lg:col-span-6">
                <div className="space-y-2.5">
                  <h1 className="oh-editorial-heading text-3xl sm:text-[42px] sm:leading-[1.1]">
                    {activeProduct?.name ?? 'Pure A2 Gir Cow Bilona Ghee'}
                  </h1>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-semibold text-[#52463D]">
                    {activeProduct && (activeProduct.reviewCount ?? 0) > 0 ? (
                      <span className="inline-flex items-center gap-1.5 text-[#161514]">
                        <Star className="h-3.5 w-3.5 fill-[#D49A2A] text-[#D49A2A]" />
                        <span className="font-extrabold tabular-nums">
                          {(activeProduct.averageRating ?? 5).toFixed(1)}
                        </span>
                        <span className="text-[#5A4E44]">
                          ({activeProduct.reviewCount}{' '}
                          {activeProduct.reviewCount === 1 ? 'verified review' : 'verified reviews'})
                        </span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-[#056340]">
                        <Leaf className="h-3.5 w-3.5" />
                        Single-Origin Indigenous Gir Herd
                      </span>
                    )}
                    <span className="h-3 w-px bg-[#D9CCB9]" aria-hidden="true" />
                    <span>Hand-Churned Small Batch</span>
                  </div>

                  <p className="text-sm leading-relaxed text-[#4A4038]">
                    {activeProduct?.description ||
                      'Traditional wooden-bilona A2 Gir cow ghee slow-churned from whole cultured curd for authentic granular texture, pure golden hue, and rich digestive warmth.'}
                  </p>
                </div>

                {/* Variant Switcher (automatically shown when Super Admin adds multiple A2 Ghee sizes/dairy packs) */}
                {gheeProducts.length > 1 ? (
                  <div className="space-y-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#6D6358]">
                      Choose Pack
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {gheeProducts.map((item) => {
                        const selected = item.id === activeProduct?.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSelectedProductId(item.id)}
                            className={`rounded-xl border px-3.5 py-2 text-left transition ${
                              selected
                                ? 'border-[#00422B] bg-[#00422B] text-white shadow-sm'
                                : 'border-[#E2D5C5] bg-white text-[#161514] hover:border-[#056340]'
                            }`}
                          >
                            <p className="text-xs font-bold">{item.unitLabel}</p>
                            <p
                              className={`text-[11px] font-semibold tabular-nums ${
                                selected ? 'text-[#E8C478]' : 'text-[#056340]'
                              }`}
                            >
                              {formatCompactInrFromMinor(item.priceMinor)}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : null}

                {/* Hero Price & Pack Panel */}
                {activeProduct ? (
                  <div className="space-y-4 rounded-3xl border border-[#E5D9C8] bg-white p-5 shadow-[0_12px_32px_-24px_rgba(35,26,19,0.16)] sm:p-6">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-baseline gap-2.5">
                        <span className="text-3xl font-extrabold tracking-tight tabular-nums text-[#161514] sm:text-4xl">
                          {formatCompactInrFromMinor(activeProduct.priceMinor)}
                        </span>
                        {activeProduct.mrpMinor &&
                        activeProduct.mrpMinor > activeProduct.priceMinor ? (
                          <span className="text-base font-medium tabular-nums text-[#7A7066] line-through">
                            {formatCompactInrFromMinor(activeProduct.mrpMinor)}
                          </span>
                        ) : null}
                        {savingsMinor > 0 ? (
                          <span className="rounded-full bg-[#E7F4EE] px-2.5 py-0.5 text-xs font-bold text-[#056340]">
                            Save {formatCompactInrFromMinor(savingsMinor)}
                          </span>
                        ) : null}
                      </div>

                      <span className="rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-3 py-1 text-xs font-bold text-[#00422B]">
                        {activeProduct.unitLabel}
                      </span>
                    </div>

                    {/* Quantity + Primary Cart CTAs */}
                    {activeProduct.stockQty <= 0 ? (
                      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-bold text-amber-900">
                        Fresh morning batch is currently sold out — next batch is churning soon.
                      </div>
                    ) : cartQty > 0 ? (
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <div className="flex min-h-[48px] items-center justify-between rounded-full border border-[#056340] bg-[#E7F4EE] px-2 sm:w-44">
                          <button
                            type="button"
                            onClick={() => adjustCart(activeProduct.id, -1)}
                            aria-label={`Decrease quantity of ${activeProduct.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#056340] shadow-sm transition hover:bg-[#056340] hover:text-white"
                          >
                            <Minus className="h-4 w-4" />
                          </button>
                          <span className="text-sm font-extrabold tabular-nums text-[#00422B]">
                            {cartQty} in Basket
                          </span>
                          <button
                            type="button"
                            onClick={() => adjustCart(activeProduct.id, 1)}
                            aria-label={`Increase quantity of ${activeProduct.name}`}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#056340] text-white shadow-sm transition hover:bg-[#00422B]"
                          >
                            <Plus className="h-4 w-4" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={openCart}
                          className="btn-terra inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-sm"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          View Basket &amp; Checkout
                          <ArrowRight className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-3 sm:flex-row">
                        <div className="flex min-h-[48px] items-center justify-between rounded-full border border-[#E2D5C5] bg-[#FAF7F1] px-2 sm:w-36">
                          <button
                            type="button"
                            onClick={() =>
                              setDraftQty((q) => Math.max(activeProduct.minOrderQty || 1, q - 1))
                            }
                            aria-label="Decrease jar quantity"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#00422B] shadow-sm transition hover:bg-[#056340] hover:text-white"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="text-sm font-extrabold tabular-nums text-[#161514]">
                            {draftQty}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setDraftQty((q) => Math.min(activeProduct.stockQty, q + 1))
                            }
                            aria-label="Increase jar quantity"
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#00422B] text-white shadow-sm transition hover:bg-[#056340]"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={handleAddToBasket}
                          className="btn-terra inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-bold shadow-sm"
                        >
                          <ShoppingBag className="h-4 w-4" />
                          Add to Basket · {formatCompactInrFromMinor(activeProduct.priceMinor * draftQty)}
                        </button>

                        <button
                          type="button"
                          onClick={handleBuyNow}
                          className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-full border border-[#00422B] bg-white px-5 py-3 text-xs font-bold text-[#00422B] transition hover:bg-[#00422B] hover:text-white sm:text-sm"
                        >
                          Buy Now
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 border-t border-[#EFE7DC] pt-3 text-[11px] font-semibold text-[#52463D]">
                      <span className="inline-flex items-center gap-1.5 text-[#00422B]">
                        <Truck className="h-3.5 w-3.5 text-[#056340]" />
                        {freeDeliveryThresholdMinor > 0
                          ? `Free delivery above ${formatCompactInrFromMinor(freeDeliveryThresholdMinor)}`
                          : 'Free doorstep delivery'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-[#056340]" />
                        UPI, Wallet &amp; Cash on Delivery
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-3xl border border-[#E5D9C8] bg-white p-6">
                    <p className="text-sm font-semibold text-[#00422B]">
                      Fresh bilona ghee batches are restocking shortly.
                    </p>
                    <Link
                      href="/shop"
                      className="btn-terra mt-4 inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold"
                    >
                      Explore Farm Store
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                )}

                {/* Hairline-Divided 3-Metric Bilona Proof Strip */}
                <div className="grid grid-cols-3 divide-x divide-[#E2D4C1] border-y border-[#E2D4C1] py-3.5">
                  <div className="pr-2 sm:pr-3">
                    <p className="text-[13px] font-extrabold tracking-tight text-[#00422B] sm:text-base">
                      30L A2 Milk
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-[#5A4E44] sm:text-[11px]">
                      Churns 1L Ghee
                    </p>
                  </div>
                  <div className="px-2 sm:px-4">
                    <p className="text-[13px] font-extrabold tracking-tight text-[#00422B] sm:text-base">
                      Whole Curd
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-[#5A4E44] sm:text-[11px]">
                      Wooden Bilona
                    </p>
                  </div>
                  <div className="pl-2 sm:pl-4">
                    <p className="text-[13px] font-extrabold tracking-tight text-[#00422B] sm:text-base">
                      100% Pure
                    </p>
                    <p className="mt-0.5 text-[10px] font-medium text-[#5A4E44] sm:text-[11px]">
                      Glass Jar Sealed
                    </p>
                  </div>
                </div>

                {/* Smooth Interactive Product Details Accordions */}
                <div className="divide-y divide-[#E5D9C8] rounded-2xl border border-[#E5D9C8] bg-white">
                  {accordionItems.map((item) => {
                    const isOpen = openAccordion === item.id;
                    return (
                      <div key={item.id}>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenAccordion(item.id)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left text-xs font-bold text-[#00422B] transition hover:text-[#A03315] sm:text-[13px]"
                        >
                          <span>{item.title}</span>
                          <ChevronDown
                            className={`h-4 w-4 shrink-0 text-[#5A4E44] transition-transform duration-300 ${
                              isOpen ? 'rotate-180 text-[#056340]' : ''
                            }`}
                          />
                        </button>
                        <div
                          className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                            isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                          }`}
                        >
                          <div className="overflow-hidden">
                            <p className="px-4 pb-4 text-xs leading-relaxed text-[#4A4038]">
                              {item.body}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* 2. The 5-Stage Vedic Bilona Process */}
      <section className="w-full bg-white py-14 sm:py-20">
        <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
          <div className="mx-auto max-w-2xl text-center">
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              How Every Jar Is Hand-Churned
            </h2>
            <p className="mt-2.5 text-xs leading-relaxed text-[#52463D] sm:text-sm">
              From open Gir pastures to your kitchen shelf — slow, small-batch, and completely
              untouched by industrial cream separators.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {BILONA_STAGES.map((stage) => (
              <div
                key={stage.step}
                className="flex flex-col justify-between rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] p-5 transition duration-300 hover:border-[#C9B39B] hover:bg-white hover:shadow-soft"
              >
                <div>
                  <span className="font-display text-2xl font-medium italic text-[#A03315]">
                    {stage.step}
                  </span>
                  <h3 className="mt-2.5 font-display text-lg font-medium leading-snug text-[#00422B]">
                    {stage.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-[#4A4038]">{stage.body}</p>
                </div>
                <div className="mt-4 h-0.5 w-8 rounded-full bg-[#056340]/30" aria-hidden="true" />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Authentic Bilona vs Commercial Ghee Editorial Comparison */}
      <section className="w-full border-y border-[#EAE0D3] bg-[#FAF7F1] py-14 sm:py-20">
        <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-stretch gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="relative min-h-[300px] overflow-hidden rounded-3xl border border-[#E5D9C8] bg-[#ECE3D5] lg:col-span-5 lg:min-h-0">
            <img
              src={resolvePublicAsset('/images/bilona-story-illustration.jpg')}
              alt="Traditional Vedic wooden bilona churning with Gir cow"
              className="h-full w-full object-cover object-center lg:absolute lg:inset-0"
            />
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#161514]/80 via-[#161514]/25 to-transparent"
              aria-hidden="true"
            />
            <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-black/35 px-4 py-3 text-white backdrop-blur-md">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478]">
                  Vedic Craft · Gir Farm
                </p>
                <p className="truncate text-xs font-semibold text-white">
                  Slow-Churned Whole Curd · Zero Shortcuts
                </p>
              </div>
              <Sunrise className="h-4 w-4 shrink-0 text-[#E8C478]" />
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5D9C8] bg-white p-6 shadow-[0_12px_36px_-24px_rgba(35,26,19,0.14)] sm:p-8 lg:col-span-7">
            <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
              Why Traditional Bilona Makes Every Spoon Count
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#52463D] sm:text-sm">
              Real bilona ghee takes patience and nearly 30 litres of pure Gir cow A2 milk per
              litre — preserving aroma, golden crystals, and gentle digestibility.
            </p>

            <div className="mt-6 overflow-hidden rounded-2xl border border-[#EAE0D3]">
              <div className="hidden grid-cols-12 border-b border-[#EAE0D3] bg-[#FAF7F1] px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider sm:grid">
                <div className="col-span-3 text-[#6D6358]">Craft Detail</div>
                <div className="col-span-5 text-[#00422B]">Organic HILLS™ Bilona</div>
                <div className="col-span-4 text-[#7A7066]">Regular Factory Ghee</div>
              </div>
              <div className="divide-y divide-[#EFE7DC]">
                {COMPARISON_ROWS.map((row) => (
                  <div
                    key={row.aspect}
                    className="grid grid-cols-1 gap-2.5 px-4 py-4 text-xs sm:grid-cols-12 sm:items-start sm:gap-2 sm:py-3.5"
                  >
                    <div className="font-extrabold text-[#161514] sm:col-span-3">{row.aspect}</div>
                    <div className="space-y-1 sm:col-span-5">
                      <span className="inline-block rounded-full bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#00422B] sm:hidden">
                        Organic HILLS™ Bilona
                      </span>
                      <div className="flex items-start gap-1.5 font-semibold text-[#00422B]">
                        <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#056340]" />
                        <span className="leading-snug">{row.organicHills}</span>
                      </div>
                    </div>
                    <div className="space-y-1 sm:col-span-4">
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider text-[#7A7066] sm:hidden">
                        Regular Factory Ghee
                      </span>
                      <p className="leading-snug text-[#6D6358]">{row.commercial}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Additional A2 Dairy SKUs (when available) + Live Reviews + Daily Milk Cross-Link */}
      <section className="w-full bg-white py-14 sm:py-16">
        <div className="mx-auto max-w-[1380px] space-y-12 px-4 sm:px-6">
          {otherDairyProducts.length > 0 ? (
            <div className="space-y-6">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
                <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                  More From Our A2 Dairy Collection
                </h2>
                <Link
                  href="/shop"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#A03315] hover:text-[#056340]"
                >
                  Explore Full Farm Store
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
                {otherDairyProducts.map((product) => (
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
            </div>
          ) : null}

          {reviews.length > 0 ? (
            <div className="space-y-6">
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-end">
                <h2 className="oh-editorial-heading text-2xl sm:text-3xl">
                  Loved by Families Across Our Neighbourhoods
                </h2>
                <Link
                  href="/reviews"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-[#056340] hover:text-[#A03315]"
                >
                  Read All Customer Stories
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
                {reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex flex-col justify-between rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] p-5"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <Star
                            key={star}
                            className={`h-3.5 w-3.5 ${
                              star <= rev.rating
                                ? 'fill-[#D49A2A] text-[#D49A2A]'
                                : 'text-[#D9CCB9]'
                            }`}
                          />
                        ))}
                      </div>
                      <p className="text-xs leading-relaxed text-[#3A3530]">
                        &ldquo;{rev.comment || 'Pure aroma and authentic granular taste.'}&rdquo;
                      </p>
                    </div>
                    <div className="mt-4 flex items-center justify-between border-t border-[#E5D9C8] pt-3">
                      <span className="text-xs font-bold text-[#00422B]">{rev.customerName}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#056340]">
                        <CheckCircle2 className="h-3 w-3" />
                        Verified Family
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Clean Deep-Forest Cross-Link to Daily A2 Cow Milk */}
          <div className="relative overflow-hidden rounded-3xl border border-[#0D5239] bg-gradient-to-br from-[#003F29] via-[#013422] to-[#002618] p-7 text-white shadow-[0_22px_50px_-24px_rgba(0,45,28,0.55)] sm:p-10">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-[#E8C478]/12 blur-3xl"
            />
            <div className="relative z-10 flex flex-col items-start justify-between gap-6 lg:flex-row lg:items-center">
              <div className="max-w-2xl space-y-2">
                <h2 className="font-display text-2xl font-medium italic text-white sm:text-3xl">
                  Pair Your Bilona Ghee With Fresh Morning A2 Milk
                </h2>
                <p className="text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                  Delivered chilled to your doorstep between 5:30 AM and 7:30 AM · Pause or adjust
                  tomorrow&apos;s litres anytime before {cutoffShort}.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/milk-plan"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[#F7E8C8] px-6 py-2.5 text-xs font-extrabold text-[#003321] shadow-sm transition hover:bg-white sm:text-sm"
                >
                  Start Daily A2 Milk Plan
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/shop"
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:bg-white/20 sm:text-sm"
                >
                  Browse Full Farm Store
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      <ProductDetailModal
        product={detailProduct}
        wishlisted={detailProduct ? wishlistIds.includes(detailProduct.id) : false}
        cartQty={detailProduct ? cart[detailProduct.id] ?? 0 : 0}
        freeDeliveryThresholdMinor={freeDeliveryThresholdMinor}
        onToggleWishlist={(id) => void toggleWishlist(id)}
        onAddToCart={(prod) => adjustCart(prod.id, prod.minOrderQty, prod.minOrderQty)}
        onAdjustCart={(id, delta) => adjustCart(id, delta)}
        onClose={() => setDetailProduct(null)}
      />
    </StoreShell>
  );
}
