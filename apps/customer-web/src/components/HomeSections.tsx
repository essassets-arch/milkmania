'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Award,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Heart,
  Leaf,
  MapPin,
  Plus,
  Receipt,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sprout,
  Star,
  Sunrise,
  ThermometerSnowflake,
  X,
} from 'lucide-react';
import {
  formatInrFromMinor,
  PRODUCT_CATEGORY_LABELS,
  type ProductCategory,
} from '@milkmania/shared';
import { resolvePublicAsset, resolveStoreMediaUrl } from '@/lib/env';
import type {
  PublicCatalogProduct,
  PublicCatalogResponse,
  PublicReviewItem,
} from '@/lib/store-api';
import {
  computeBundleSummary,
  filterAndSortProducts,
  resolveProductDisplayImage,
} from '@/lib/storefront-helpers';
import { SignatureProductCard } from './SignatureProductCard';

interface HeroSlide {
  id: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  imageUrl: string;
  primaryLabel: string;
  primaryHref: string;
  secondaryLabel: string;
  secondaryHref: string;
  targetProductId?: string | null;
}

export function HeroBannerCarousel({
  banners,
  cutoffLabel,
  checkedPincode,
  onOpenPincodeModal,
  onSelectTargetProduct,
}: {
  banners: PublicCatalogResponse['banners'];
  cutoffLabel: string;
  checkedPincode: { pincode: string; serviceable: boolean; areaName?: string | null } | null;
  onOpenPincodeModal: () => void;
  onSelectTargetProduct?: (productId: string) => void;
}) {
  const slides = useMemo<HeroSlide[]>(() => {
    const curated: HeroSlide[] = [
      {
        id: 'oh-slide-milk',
        eyebrow: '100% Pure Gir Cow A2 Milk',
        title: 'Fresh A2 Milk, Delivered Daily Before Dawn',
        subtitle: `Chilled within 2 hours of milking and dropped quietly at your doorstep. Pause or edit tomorrow's litres anytime before ${cutoffLabel}.`,
        imageUrl: resolvePublicAsset('/images/hero-farm-morning.jpg'),
        primaryLabel: 'Start Daily Milk Plan',
        primaryHref: '/milk-plan',
        secondaryLabel: 'Explore Farm Store',
        secondaryHref: '/shop',
      },
      {
        id: 'oh-slide-ghee',
        eyebrow: 'Traditional Vedic Bilona Craft',
        title: 'The Power of A2 Ghee in Every Spoon',
        subtitle:
          'Slow-simmered in small batches from cultured A2 Gir cow curd — rich golden aroma, pure nutrition, and honest farm traceability.',
        imageUrl: resolvePublicAsset('/images/hero-ghee-banner.jpg'),
        primaryLabel: 'Taste The Tradition',
        primaryHref: '/shop?category=DAIRY',
        secondaryLabel: 'Our Purity Story',
        secondaryHref: '/about',
      },
      {
        id: 'oh-slide-doorstep',
        eyebrow: 'Direct Farm Harvest · Zero Middlemen',
        title: 'Pure Organic Harvest, Picked Every Morning',
        subtitle:
          'Insulated dawn doorstep delivery of A2 milk, desi bilona ghee, and seasonal farm produce with one transparent monthly statement.',
        imageUrl: resolvePublicAsset('/images/milk-doorstep-delivery.jpg'),
        primaryLabel: 'Shop Farm Harvest',
        primaryHref: '/shop',
        secondaryLabel: 'Check Delivery Area',
        secondaryHref: '/delivery-areas',
      },
    ];

    const customBanners: HeroSlide[] = banners
      .filter((b) => Boolean(b.title?.trim()))
      .map((b) => {
        const lowerTitle = b.title.toLowerCase();
        const fallbackImg = /ghee|bilona|butter/.test(lowerTitle)
          ? '/images/hero-ghee-banner.jpg'
          : '/images/hero-farm-morning.jpg';
        return {
          id: b.id,
          eyebrow: 'Featured From Organic HILLS™',
          title: b.title,
          subtitle:
            b.subtitle ||
            `Direct from our farm to your table — manage daily milk and farm essentials before ${cutoffLabel}.`,
          imageUrl: resolveStoreMediaUrl(b.imageUrl) ?? resolvePublicAsset(fallbackImg),
          primaryLabel: b.targetProductId ? 'View Featured Item' : 'Explore Farm Store',
          primaryHref: '/shop',
          secondaryLabel: 'Start Milk Plan',
          secondaryHref: '/milk-plan',
          targetProductId: b.targetProductId,
        };
      });

    return customBanners.length > 0 ? [...curated.slice(0, 1), ...customBanners, ...curated.slice(1)] : curated;
  }, [banners, cutoffLabel]);

  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const active = slides[index % slides.length] ?? slides[0];

  useEffect(() => {
    if (slides.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length, paused]);

  const goPrev = () => setIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setIndex((prev) => (prev + 1) % slides.length);

  if (!active) return null;

  return (
    <section
      className="relative w-full overflow-hidden border-b border-[#E8D9C6] bg-gradient-to-br from-[#FFFFF0] via-[#FBF5E8] to-[#F3E3CE]"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      aria-label="Featured Organic HILLS highlights"
    >
      {/* Subtle Decorative Ambient Glow */}
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#056340]/[0.06] blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 left-1/4 h-80 w-80 rounded-full bg-[#A03315]/[0.06] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-[1380px] px-4 py-7 sm:px-6 sm:py-10 lg:py-14">
        <div className="grid grid-cols-1 items-center gap-7 lg:grid-cols-12 lg:gap-12">
          {/* Left Editorial Story Column */}
          <div className="order-2 space-y-5 lg:order-1 lg:col-span-6">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#056340]/20 bg-white px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#056340] shadow-sm">
                <Leaf className="h-3.5 w-3.5 text-[#056340]" />
                {active.eyebrow}
              </span>
              <button
                type="button"
                onClick={onOpenPincodeModal}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#A03315]/25 bg-[#FDF2EE] px-3 py-1 text-[11px] font-bold text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#056340]" />
                <MapPin className="h-3 w-3" />
                {checkedPincode?.serviceable
                  ? `Delivering to ${checkedPincode.pincode}`
                  : 'Check Delivery Area'}
              </button>
            </div>

            <div className="space-y-3">
              <h1 className="oh-editorial-heading text-3xl leading-[1.09] text-[#00422B] sm:text-5xl xl:text-[54px]">
                {active.title}
              </h1>
              <div className="h-[3px] w-16 rounded-full bg-[#A03315]" />
            </div>

            <p className="max-w-xl text-sm leading-relaxed text-[#3E3A36] sm:text-[15px]">
              {active.subtitle}
            </p>

            {/* 3 Crisp Trust Highlights */}
            <div className="grid max-w-lg grid-cols-3 divide-x divide-[#E8D9C6] rounded-2xl border border-[#E8D9C6] bg-white/85 py-3 shadow-sm backdrop-blur-sm">
              <div className="px-3 text-center sm:px-4">
                <p className="font-display text-sm font-bold text-[#056340] sm:text-base">
                  5:30 AM
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-[#727373] sm:text-[11px]">
                  Quiet Dawn Drop
                </p>
              </div>
              <div className="px-3 text-center sm:px-4">
                <p className="font-display text-sm font-bold text-[#056340] sm:text-base">
                  2 Hours
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-[#727373] sm:text-[11px]">
                  Farm Cold Chain
                </p>
              </div>
              <div className="px-3 text-center sm:px-4">
                <p className="font-display text-sm font-bold text-[#A03315] sm:text-base">
                  100% A2
                </p>
                <p className="mt-0.5 text-[10px] font-semibold text-[#727373] sm:text-[11px]">
                  Zero Preservatives
                </p>
              </div>
            </div>

            {/* Dual Luxury CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              {active.targetProductId && onSelectTargetProduct ? (
                <button
                  type="button"
                  onClick={() => onSelectTargetProduct(active.targetProductId!)}
                  className="btn-terra inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 py-3 text-sm font-bold shadow-[0_10px_24px_rgba(160,51,21,0.28)]"
                >
                  {active.primaryLabel}
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <Link
                  href={active.primaryHref}
                  className="btn-terra inline-flex min-h-[48px] items-center gap-2 rounded-full px-7 py-3 text-sm font-bold shadow-[0_10px_24px_rgba(160,51,21,0.28)]"
                >
                  {active.primaryLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              )}
              <Link
                href={active.secondaryHref}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full border-2 border-[#056340] bg-white px-6 py-3 text-sm font-bold text-[#056340] shadow-sm transition hover:bg-[#056340] hover:text-white"
              >
                {active.secondaryLabel}
              </Link>
            </div>

            {/* Integrated Refined Carousel Controls */}
            {slides.length > 1 ? (
              <div className="flex items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={goPrev}
                  aria-label="Previous hero slide"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] shadow-sm transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <div className="flex items-center gap-1.5">
                  {slides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setIndex(idx)}
                      aria-label={`Show slide ${idx + 1}: ${slide.title}`}
                      className={`h-2 rounded-full transition-all ${
                        idx === index % slides.length
                          ? 'w-8 bg-[#A03315]'
                          : 'w-2 bg-[#056340]/30 hover:bg-[#056340]'
                      }`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={goNext}
                  aria-label="Next hero slide"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] shadow-sm transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
                <span className="ml-1 text-xs font-bold tabular-nums text-[#727373]">
                  0{(index % slides.length) + 1} / 0{slides.length}
                </span>
              </div>
            ) : null}
          </div>

          {/* Right Unobstructed High-Contrast Framed Photography Showcase */}
          <div className="order-1 lg:order-2 lg:col-span-6">
            <div className="relative overflow-hidden rounded-[28px] border-[5px] border-white bg-[#EFE3D4] shadow-[0_24px_60px_rgba(0,66,43,0.16)]">
              <div className="relative aspect-[16/11] w-full overflow-hidden">
                <img
                  src={active.imageUrl}
                  alt={active.title}
                  className="h-full w-full object-cover object-center transition-all duration-700"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#00422B]/70 via-[#00422B]/15 to-transparent" />

                {/* Top-Right Heritage Purity Seal */}
                <div className="absolute right-3.5 top-3.5 inline-flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-[11px] font-bold text-[#00422B] shadow-md backdrop-blur-md">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#056340]" />
                  <span>Single-Origin Gir Farm</span>
                </div>

                {/* Bottom Frosted Live Morning Cutoff Bar */}
                <div className="absolute bottom-3.5 left-3.5 right-3.5 flex items-center justify-between gap-3 rounded-2xl border border-white bg-white/95 px-4 py-3 shadow-xl backdrop-blur-md">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#E7F4EE] text-[#056340]">
                      <Clock className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#A03315]">
                        Daily Edit Cutoff · {cutoffLabel}
                      </p>
                      <p className="truncate text-xs font-semibold text-[#101010]">
                        Add extra litres or pause tomorrow&apos;s milk in 1 tap
                      </p>
                    </div>
                  </div>
                  <Link
                    href="/milk-plan"
                    className="hidden shrink-0 items-center gap-1 rounded-full bg-[#056340] px-3.5 py-2 text-[11px] font-bold text-white transition hover:bg-[#00422B] sm:inline-flex"
                  >
                    Milk Plan
                    <ArrowRight className="h-3 w-3" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

const MILK_POUCH_FALLBACK_IMAGES = [
  '/images/milk-doorstep-delivery.jpg',
  '/images/hero-farm-morning.jpg',
  '/images/hero-milk-banner.jpg',
];

export function EssentialsCarouselSection({
  products,
  milkPouches = [],
  loading,
  cart,
  wishlistIds,
  onOpenDetail,
  onToggleWishlist,
  onAddToCart,
  onAdjustCart,
}: {
  products: PublicCatalogProduct[];
  milkPouches?: PublicCatalogResponse['milkPouches'];
  loading: boolean;
  cart: Record<string, number>;
  wishlistIds: string[];
  onOpenDetail: (product: PublicCatalogProduct) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: PublicCatalogProduct) => void;
  onAdjustCart: (productId: string, delta: number) => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const featuredProducts = useMemo(() => {
    const sorted = [...products].sort((a, b) => {
      const aStock = a.stockQty > 0 ? 1 : 0;
      const bStock = b.stockQty > 0 ? 1 : 0;
      if (bStock !== aStock) return bStock - aStock;
      const aDairy = a.category === 'DAIRY' ? 1 : 0;
      const bDairy = b.category === 'DAIRY' ? 1 : 0;
      if (bDairy !== aDairy) return bDairy - aDairy;
      return (b.averageRating ?? 0) - (a.averageRating ?? 0);
    });
    return sorted.slice(0, 8);
  }, [products]);

  // Pair daily milk pouches right alongside store products so the Essentials row is ALWAYS rich & balanced (4 cards!)
  const showcasePouches = useMemo(() => {
    if (featuredProducts.length >= 4) return [];
    const needed = Math.max(0, 4 - featuredProducts.length);
    return milkPouches.slice(0, needed);
  }, [featuredProducts.length, milkPouches]);

  const totalShowcaseCount = featuredProducts.length + showcasePouches.length;
  const useCarousel = totalShowcaseCount > 4;

  const scrollTrack = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(280, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <section className="w-full bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        {/* Centered Editorial Title + Right Controls */}
        <div className="relative flex flex-col items-center gap-4 text-center">
          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF2EE] px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#A03315]">
              <Sparkles className="h-3 w-3" />
              Farm Bestsellers
            </span>
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              Our Farm&apos;s Finest Essentials
            </h2>
            <p className="text-xs text-[#727373] sm:text-sm">
              Handpicked daily Gir cow A2 milk, Vedic bilona ghee, and pure farm harvest delivered
              fresh to your home.
            </p>
          </div>

          <div className="flex items-center gap-2 sm:absolute sm:bottom-0 sm:right-0">
            {useCarousel ? (
              <button
                type="button"
                onClick={() => scrollTrack(-1)}
                aria-label="Scroll essentials left"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : null}
            <Link
              href="/shop"
              className="inline-flex h-9 items-center gap-1 rounded-full border border-[#A03315] bg-white px-4 text-xs font-bold text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {useCarousel ? (
              <button
                type="button"
                onClick={() => scrollTrack(1)}
                aria-label="Scroll essentials right"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Balanced 4-Column Luxury Grid OR Scrollable Carousel */}
        {loading ? (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-[420px] animate-pulse rounded-2xl bg-[#FFFFF0]" />
            ))}
          </div>
        ) : totalShowcaseCount === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0] p-10 text-center">
            <p className="oh-editorial-heading text-xl">Fresh Harvest Arriving Soon</p>
            <p className="mt-1 text-xs text-[#727373]">
              Start your daily A2 cow milk subscription while our seasonal store restocks.
            </p>
            <Link
              href="/milk-plan"
              className="btn-terra mt-4 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold"
            >
              Start Daily Milk Plan
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        ) : (
          <div
            ref={scrollerRef}
            className={
              useCarousel
                ? 'no-scrollbar mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2'
                : 'mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4'
            }
          >
            {featuredProducts.map((product) => (
              <SignatureProductCard
                key={product.id}
                product={product}
                qty={cart[product.id] ?? 0}
                isSaved={wishlistIds.includes(product.id)}
                onOpenDetail={onOpenDetail}
                onToggleWishlist={onToggleWishlist}
                onAdd={onAddToCart}
                onAdjust={onAdjustCart}
                className={
                  useCarousel
                    ? 'w-[78vw] max-w-[310px] shrink-0 snap-start sm:w-[290px] lg:w-[calc((100%-60px)/4)] lg:max-w-none'
                    : ''
                }
              />
            ))}

            {/* Matching Daily A2 Milk Subscription Cards to fill out the 4-card luxury row */}
            {showcasePouches.map((pouch, idx) => {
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
                  className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#056340]/30 bg-white shadow-[0_6px_24px_rgba(16,16,16,0.05)] transition duration-300 hover:-translate-y-1.5 hover:border-[#056340] hover:shadow-[0_18px_40px_rgba(5,99,64,0.12)] ${
                    useCarousel
                      ? 'w-[78vw] max-w-[310px] shrink-0 snap-start sm:w-[290px] lg:w-[calc((100%-60px)/4)] lg:max-w-none'
                      : ''
                  }`}
                >
                  <div>
                    <Link
                      href="/milk-plan"
                      className="relative block aspect-[4/3.6] w-full overflow-hidden bg-[#EFE3D4]"
                    >
                      <img
                        src={pouchImg}
                        alt={pouch.name}
                        className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#00422B]/40 via-transparent to-transparent" />
                      <span className="absolute left-3 top-3 rounded-full bg-[#056340]/95 px-2.5 py-1 text-[10px] font-extrabold tracking-wide text-white shadow-md backdrop-blur-sm">
                        DAILY MILK PLAN
                      </span>
                      <span className="absolute bottom-3 right-3 rounded-full bg-white/95 px-2.5 py-1 text-[10px] font-extrabold tabular-nums text-[#00422B] shadow-sm">
                        {formatInrFromMinor(perLitreMinor)} / L
                      </span>
                    </Link>

                    <div className="space-y-2.5 px-4 pb-3 pt-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-extrabold uppercase tracking-[0.12em] text-[#056340]">
                          Fresh A2 Subscription
                        </span>
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#056340]">
                          <Sunrise className="h-3 w-3 text-[#A03315]" />
                          5:30 AM Drop
                        </span>
                      </div>

                      <Link href="/milk-plan" className="block">
                        <h3 className="oh-editorial-heading line-clamp-1 text-[19px] leading-snug group-hover:text-[#A03315]">
                          {pouch.name}
                        </h3>
                        <p className="mt-1 line-clamp-2 min-h-[32px] text-xs leading-relaxed text-[#5C5855]">
                          {pouch.description ||
                            'Chilled Gir cow A2 milk delivered quietly to your doorstep every morning.'}
                        </p>
                      </Link>

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <span className="inline-flex items-center rounded-full border border-[#056340]/35 bg-[#FFFFF0] px-2.5 py-0.5 text-[11px] font-semibold text-[#00422B]">
                          {litres.toFixed(1).replace(/\.0$/, '')} Litre Fresh Pack
                        </span>
                        <span className="inline-flex items-center rounded-full bg-[#E7F4EE] px-2 py-0.5 text-[10px] font-bold text-[#056340]">
                          Free Delivery
                        </span>
                      </div>

                      <div className="flex items-baseline gap-2 border-t border-[#E8D9C6]/70 pt-2.5">
                        <span className="text-xl font-black tabular-nums text-[#101010]">
                          {pouch.priceFormatted}
                        </span>
                        <span className="text-[11px] font-semibold text-[#727373]">per pouch</span>
                      </div>
                    </div>
                  </div>

                  <div className="px-4 pb-4 pt-1">
                    <Link
                      href="/milk-plan"
                      className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#056340] px-4 py-2 text-xs font-bold tracking-wide text-white shadow-sm transition hover:bg-[#00422B]"
                    >
                      Schedule Daily
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}

export function WayOfLifeCategoryGrid({
  milkPouches,
}: {
  milkPouches: PublicCatalogResponse['milkPouches'];
}) {
  const lowestMilkPerLitre = useMemo(() => {
    if (!milkPouches.length) return null;
    const perLitreList = milkPouches
      .filter((p) => p.volumeMl > 0)
      .map((p) => Math.round((p.priceMinor * 1000) / p.volumeMl));
    if (!perLitreList.length) return null;
    return Math.min(...perLitreList);
  }, [milkPouches]);

  const tiles = [
    {
      title: 'Daily A2 Cow Milk',
      caption: lowestMilkPerLitre
        ? `Morning doorstep drops from ${formatInrFromMinor(lowestMilkPerLitre)}/L`
        : 'Dawn-fresh Gir cow milk subscription',
      href: '/milk-plan',
      image: resolvePublicAsset('/images/milk-doorstep-delivery.jpg'),
      badge: 'Daily Delivery',
    },
    {
      title: 'A2 Bilona Ghee & Dairy',
      caption: 'Hand-churned desi ghee & pure curd craft',
      href: '/shop?category=DAIRY',
      image: resolvePublicAsset('/images/hero-ghee-banner.jpg'),
      badge: 'Vedic Bilona',
    },
    {
      title: 'Organic Vegetables',
      caption: 'Chemical-free morning field harvest',
      href: '/shop?category=VEGETABLES',
      image: resolvePublicAsset('/images/cat-vegetables.jpg'),
      badge: 'Farm Picked',
    },
    {
      title: 'Fresh Seasonal Fruits',
      caption: 'Sun-ripened orchard fruits in season',
      href: '/shop?category=FRUITS',
      image: resolvePublicAsset('/images/cat-fruits.jpg'),
      badge: 'Orchard Fresh',
    },
    {
      title: 'Prepaid Milk Saver Packs',
      caption: 'Lock in extra savings on monthly litres',
      href: '/#prepaid-packs',
      image: resolvePublicAsset('/images/hero-milk-banner.jpg'),
      badge: 'Best Value',
    },
    {
      title: 'Farm Specials & Harvest',
      caption: 'Explore the complete Organic HILLS™ store',
      href: '/shop',
      image: resolvePublicAsset('/images/hero-farm-morning.jpg'),
      badge: 'Full Catalog',
    },
  ];

  return (
    <section className="w-full bg-[#FFFFF0] py-14 sm:py-18">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            Explore the Organic HILLS™ Way of Life
          </h2>
          <p className="mt-2 text-xs text-[#727373] sm:text-sm">
            Wholesome Indian staples nurtured on ethical farms and brought straight to your kitchen.
          </p>
        </div>

        <div className="mt-9 grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-3">
          {tiles.map((tile) => (
            <Link
              key={tile.title}
              href={tile.href}
              className="group relative aspect-[4/3] overflow-hidden rounded-2xl bg-[#EFE3D4] shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-elevated sm:aspect-[16/11]"
            >
              <img
                src={tile.image}
                alt={tile.title}
                className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <span className="absolute left-3 top-3 rounded-full bg-white/90 px-2.5 py-0.5 text-[10px] font-bold text-[#056340] shadow-sm backdrop-blur-sm sm:px-3 sm:py-1 sm:text-[11px]">
                {tile.badge}
              </span>
              <div className="absolute inset-x-0 bottom-0 p-3.5 text-white sm:p-5">
                <h3 className="font-display text-base font-medium italic leading-tight sm:text-2xl">
                  {tile.title}
                </h3>
                <p className="mt-0.5 hidden text-xs text-white/85 sm:block">{tile.caption}</p>
                <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-[#FFF0E0] transition group-hover:translate-x-1">
                  Explore <ArrowRight className="h-3 w-3" />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export function WherePurityMeetsCareSection({
  products,
  cart,
  wishlistIds,
  userSignedIn,
  onRequireAuth,
  onOpenDetail,
  onToggleWishlist,
  onAddToCart,
  onAdjustCart,
}: {
  products: PublicCatalogProduct[];
  cart: Record<string, number>;
  wishlistIds: string[];
  userSignedIn: boolean;
  onRequireAuth: () => void;
  onOpenDetail: (product: PublicCatalogProduct) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: PublicCatalogProduct) => void;
  onAdjustCart: (productId: string, delta: number) => void;
}) {
  const [activeTab, setActiveTab] = useState<string>('ALL');
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const tabs: Array<{ id: string; label: string }> = [
    { id: 'ALL', label: 'All Harvest' },
    ...(['DAIRY', 'VEGETABLES', 'FRUITS', 'SEASONAL'] as ProductCategory[]).map((cat) => ({
      id: cat,
      label: PRODUCT_CATEGORY_LABELS[cat] ?? cat,
    })),
    { id: 'SAVED', label: `Saved${wishlistIds.length > 0 ? ` (${wishlistIds.length})` : ''}` },
  ];

  const tabProducts = useMemo(
    () =>
      filterAndSortProducts(products, {
        category: activeTab,
        wishlistIds,
        sortBy: 'DEFAULT',
      }),
    [products, activeTab, wishlistIds],
  );

  const scrollTrack = (direction: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * Math.max(280, el.clientWidth * 0.78), behavior: 'smooth' });
  };

  return (
    <section id="farm-catalog" className="w-full bg-white py-14 sm:py-18">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="text-center">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            Where Purity Meets Daily Care
          </h2>
          <p className="mt-1.5 text-xs text-[#727373] sm:text-sm">
            Browse by category — every item is freshly harvested and synced live with your account.
          </p>
        </div>

        {/* Clean Underlined Tab Bar + Right Arrows */}
        <div className="mt-7 flex flex-col items-center justify-between gap-4 border-b border-[#E8D9C6] pb-3 sm:flex-row">
          <div className="no-scrollbar flex w-full items-center gap-6 overflow-x-auto sm:w-auto sm:justify-start">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    if (tab.id === 'SAVED' && !userSignedIn && wishlistIds.length === 0) {
                      onRequireAuth();
                      return;
                    }
                    setActiveTab(tab.id);
                    if (scrollerRef.current) scrollerRef.current.scrollLeft = 0;
                  }}
                  className={`relative shrink-0 pb-2 text-sm font-semibold transition ${
                    isActive
                      ? 'text-[#056340]'
                      : 'text-[#727373] hover:text-[#A03315]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {tab.id === 'SAVED' ? (
                      <Heart className={`h-3.5 w-3.5 ${isActive ? 'fill-[#A03315] text-[#A03315]' : ''}`} />
                    ) : null}
                    {tab.label}
                  </span>
                  {isActive ? (
                    <span className="absolute inset-x-0 -bottom-[13px] h-[2.5px] rounded-full bg-[#056340]" />
                  ) : null}
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => scrollTrack(-1)}
              aria-label="Scroll category products left"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <Link
              href={activeTab !== 'ALL' && activeTab !== 'SAVED' ? `/shop?category=${activeTab}` : '/shop'}
              className="inline-flex h-9 items-center rounded-full border border-[#A03315] bg-white px-4 text-xs font-bold text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
            >
              View All
            </Link>
            <button
              type="button"
              onClick={() => scrollTrack(1)}
              aria-label="Scroll category products right"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] bg-white text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Product Track — Balanced Spotlight Layout when 1-2 items, Full Carousel when 3+ */}
        {tabProducts.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0] p-10 text-center">
            <p className="oh-editorial-heading text-xl">
              {activeTab === 'SAVED' ? 'No saved favorites yet' : 'Fresh Harvest Arriving Soon'}
            </p>
            <p className="mt-1 text-xs text-[#727373]">
              {activeTab === 'SAVED'
                ? 'Tap the heart on any farm product to keep your family essentials handy.'
                : 'Explore All Harvest or start your daily A2 milk subscription.'}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className="btn-terra mt-4 rounded-full px-5 py-2 text-xs font-bold"
            >
              Show All Harvest
            </button>
          </div>
        ) : tabProducts.length <= 2 ? (
          <div className="mt-7 grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div
              className={`grid grid-cols-1 gap-5 ${
                tabProducts.length === 1
                  ? 'lg:col-span-4'
                  : 'sm:grid-cols-2 lg:col-span-7'
              }`}
            >
              {tabProducts.map((product) => (
                <SignatureProductCard
                  key={product.id}
                  product={product}
                  qty={cart[product.id] ?? 0}
                  isSaved={wishlistIds.includes(product.id)}
                  onOpenDetail={onOpenDetail}
                  onToggleWishlist={onToggleWishlist}
                  onAdd={onAddToCart}
                  onAdjust={onAdjustCart}
                />
              ))}
            </div>

            {/* Balanced Editorial Harvest Companion Card (Eliminates Empty Right Void!) */}
            <div
              className={`relative overflow-hidden rounded-3xl border border-[#E8D9C6] bg-[#FFFFF0] shadow-soft ${
                tabProducts.length === 1 ? 'lg:col-span-8' : 'lg:col-span-5'
              }`}
            >
              <div className="grid h-full grid-cols-1 md:grid-cols-12">
                <div className="flex flex-col justify-between space-y-5 p-6 sm:p-8 md:col-span-7">
                  <div className="space-y-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F4EE] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#056340]">
                      <Leaf className="h-3.5 w-3.5" />
                      Small-Batch Farm Craft
                    </span>
                    <h3 className="oh-editorial-heading text-2xl leading-tight sm:text-3xl">
                      Crafted Fresh in Small Batches Every Morning
                    </h3>
                    <p className="text-xs leading-relaxed text-[#4E4C4A] sm:text-sm">
                      We never stockpile warehouse shelves. Every jar of Vedic bilona A2 ghee and
                      every seasonal harvest basket is packed directly at our Gir farm and delivered
                      alongside your morning milk route.
                    </p>
                    <ul className="space-y-1.5 pt-1 text-xs font-semibold text-[#00422B]">
                      <li>▸ 100% single-origin indigenous Gir farm dairy</li>
                      <li>▸ Zero synthetic preservatives, colours, or middlemen</li>
                      <li>▸ Delivered chilled straight to your doorstep</li>
                    </ul>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Link
                      href="/milk-plan"
                      className="btn-terra inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm"
                    >
                      Start Daily A2 Milk
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/shop"
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#056340] bg-white px-5 py-2.5 text-xs font-bold text-[#056340] hover:bg-[#056340] hover:text-white"
                    >
                      Explore Full Store
                    </Link>
                  </div>
                </div>
                <div className="relative min-h-[220px] md:col-span-5">
                  <img
                    src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                    alt="Organic HILLS fresh farm harvest and A2 bilona ghee"
                    className="h-full w-full object-cover"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div
            ref={scrollerRef}
            className="no-scrollbar mt-7 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
          >
            {tabProducts.map((product) => (
              <SignatureProductCard
                key={product.id}
                product={product}
                qty={cart[product.id] ?? 0}
                isSaved={wishlistIds.includes(product.id)}
                onOpenDetail={onOpenDetail}
                onToggleWishlist={onToggleWishlist}
                onAdd={onAddToCart}
                onAdjust={onAdjustCart}
                className="w-[78vw] max-w-[310px] shrink-0 snap-start sm:w-[290px] lg:w-[calc((100%-60px)/4)] lg:max-w-none"
              />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

export function WhyChoosePillarsSection() {
  const pillars = [
    {
      icon: ShieldCheck,
      title: 'Zero Hormones & Adulterants',
      body: 'Every batch is tested for purity — zero synthetic boosters, preservatives, or milk powder.',
    },
    {
      icon: Sprout,
      title: 'Fresh from Our Gir Farm',
      body: 'Free-grazing indigenous Gir cows nourished on natural green fodder and clean water.',
    },
    {
      icon: ThermometerSnowflake,
      title: 'Unprocessed & Rapid-Chilled',
      body: 'Cooled to 4°C within hours of dawn milking to preserve natural enzymes and creaminess.',
    },
    {
      icon: Receipt,
      title: 'Transparent Monthly Billing',
      body: 'Check every morning delivery on your calendar and settle one simple monthly statement.',
    },
  ];

  return (
    <section className="w-full border-y border-[#E8D9C6]/70 bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="text-center">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            Why Choose Organic HILLS™?
          </h2>
          <p className="mt-1.5 text-xs text-[#727373] sm:text-sm">
            Honest dairy farming rooted in tradition, care, and complete household transparency.
          </p>
        </div>

        <div className="mt-9 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map((pillar) => {
            const Icon = pillar.icon;
            return (
              <div
                key={pillar.title}
                className="flex flex-col items-center rounded-2xl border border-[#E8D9C6]/80 bg-[#FFFFF0]/60 px-5 py-7 text-center transition hover:border-[#A03315]/60 hover:bg-white hover:shadow-soft"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full border border-[#A03315]/30 bg-[#FDF2EE] text-[#A03315]">
                  <Icon className="h-6 w-6 stroke-[1.75]" />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold text-[#101010]">
                  {pillar.title}
                </h3>
                <p className="mt-2 text-xs leading-relaxed text-[#727373]">{pillar.body}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function A2GheeEditorialSplitSection({
  products,
  cart,
  onOpenDetail,
  onAddToCart,
}: {
  products: PublicCatalogProduct[];
  cart: Record<string, number>;
  onOpenDetail: (product: PublicCatalogProduct) => void;
  onAddToCart: (product: PublicCatalogProduct) => void;
}) {
  const featured = useMemo(() => {
    const dairy = products.filter((p) => p.category === 'DAIRY');
    return (dairy.length > 0 ? dairy : products).slice(0, 6);
  }, [products]);

  const [slideIdx, setSlideIdx] = useState(0);
  const safeCount = Math.max(1, featured.length);
  const activeIdx = slideIdx % safeCount;
  const visiblePair =
    featured.length <= 2
      ? featured
      : [featured[activeIdx], featured[(activeIdx + 1) % featured.length]].filter(
          (x): x is PublicCatalogProduct => Boolean(x),
        );

  const progressPercent = Math.round(((activeIdx + 1) / safeCount) * 100);

  return (
    <section className="w-full bg-[#FFF0E0] py-14 sm:py-20">
      <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
        {/* Left Story + Mini Product Carousel */}
        <div className="space-y-6 lg:col-span-6">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A03315]/25 bg-white/85 px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A03315]">
              <Sparkles className="h-3.5 w-3.5" />
              Vedic Bilona Craft
            </span>
            <h2 className="oh-editorial-heading text-3xl leading-tight sm:text-[42px]">
              The Organic HILLS™ A2 Ghee &amp; Dairy Collection
            </h2>
            <p className="text-sm leading-relaxed text-[#3E3935]">
              Crafted the slow, timeless way — whole A2 Gir cow milk is cultured into rich curd,
              hand-churned with a wooden bilona at dawn, and gently simmered until golden, aromatic
              ghee emerges. Pure nourishment for every Indian kitchen.
            </p>
          </div>

          {/* Compact White Mini-Cards */}
          {visiblePair.length > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {visiblePair.map((prod) => {
                const imgSrc = resolveProductDisplayImage(prod);
                const qty = cart[prod.id] ?? 0;
                return (
                  <div
                    key={prod.id}
                    className="flex items-center gap-3.5 rounded-2xl border border-[#A03315]/45 bg-white p-3.5 shadow-soft"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDetail(prod)}
                      className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#EFE3D4]"
                    >
                      <img src={imgSrc} alt={prod.name} className="h-full w-full object-cover" />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(prod)}
                        className="block w-full truncate text-left font-display text-sm font-semibold italic text-[#056340] hover:text-[#A03315]"
                      >
                        {prod.name}
                      </button>
                      <p className="mt-0.5 text-xs font-bold tabular-nums text-[#101010]">
                        From {prod.priceFormatted}
                      </p>
                      <p className="text-[10px] text-[#727373]">{prod.unitLabel}</p>
                      <button
                        type="button"
                        disabled={prod.stockQty <= 0}
                        onClick={() => onAddToCart(prod)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#A03315] underline decoration-[#A03315]/60 underline-offset-4 transition hover:text-[#056340] disabled:opacity-40"
                      >
                        {prod.stockQty <= 0
                          ? 'Restocking Soon'
                          : qty > 0
                            ? `In Basket (${qty}) · + Add`
                            : 'Add To Cart'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Terracotta Progress Bar & Controls */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-1 items-center gap-3">
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#E8D9C6]">
                <div
                  className="h-full rounded-full bg-[#A03315] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {featured.length > 1 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i - 1 + safeCount) % safeCount)}
                    aria-label="Previous dairy highlight"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#A03315]/40 bg-white text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i + 1) % safeCount)}
                    aria-label="Next dairy highlight"
                    className="flex h-8 w-8 items-center justify-center rounded-full border border-[#A03315]/40 bg-white text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>

            <Link
              href="/shop?category=DAIRY"
              className="btn-terra inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold"
            >
              Explore All A2 Dairy
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Right Heritage Illustration */}
        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-3xl border border-[#A03315]/30 bg-white shadow-elevated">
            <img
              src={resolvePublicAsset('/images/bilona-story-illustration.jpg')}
              alt="Traditional Indian wooden bilona churning A2 Gir cow curd in an earthen matka"
              className="aspect-[4/3] w-full object-cover"
            />
            <div className="absolute bottom-4 left-4 rounded-full bg-white/95 px-4 py-1.5 text-xs font-bold text-[#056340] shadow-md backdrop-blur-sm">
              || सर्वे संतु निरामया || · Pure A2 Tradition
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function BrandPromiseMarqueeRibbon({ cutoffLabel }: { cutoffLabel: string }) {
  const phrases = [
    'Pure A2 Goodness',
    'Direct From Our Gir Farm',
    'Zero Preservatives',
    'Chilled Within 2 Hours',
    `Edit Anytime Before ${cutoffLabel}`,
    'Lab-Checked Purity',
    'Honest Monthly Billing',
  ];

  const renderSet = (prefix: string) =>
    phrases.map((text, idx) => (
      <span
        key={`${prefix}-${idx}`}
        className="inline-flex items-center gap-6 px-4 font-display text-lg font-medium italic text-white/95 sm:text-2xl"
      >
        <span>{text}</span>
        <span className="h-1.5 w-1.5 rounded-full bg-[#FFF0E0]" aria-hidden="true" />
      </span>
    ));

  return (
    <section
      className="w-full overflow-hidden bg-[#056340] py-4 sm:py-5"
      aria-label="Organic HILLS purity promises"
    >
      <div className="animate-oh-marquee flex w-max items-center whitespace-nowrap">
        <div className="flex items-center">{renderSet('a')}</div>
        <div className="flex items-center" aria-hidden="true">
          {renderSet('b')}
        </div>
      </div>
    </section>
  );
}

export function MilkSubscriptionSpotlightSection({
  milkPouches,
  cutoffLabel,
}: {
  milkPouches: PublicCatalogResponse['milkPouches'];
  cutoffLabel: string;
}) {
  return (
    <section id="milk-pouches" className="w-full bg-white py-14 sm:py-18">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-[#A03315]/50 bg-[#FFFFF0] shadow-elevated lg:grid lg:grid-cols-12">
          {/* Left Hero Photography */}
          <div className="relative lg:col-span-6">
            <img
              src={resolvePublicAsset('/images/milk-doorstep-delivery.jpg')}
              alt="Fresh Organic HILLS Gir cow A2 milk delivered at sunrise"
              className="h-full min-h-[280px] w-full object-cover"
            />
            <div className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-[#056340]/95 px-3.5 py-1.5 text-xs font-bold text-white shadow-md backdrop-blur-sm">
              <Sunrise className="h-3.5 w-3.5 text-[#FFF0E0]" />
              5:30 AM – 7:30 AM Quiet Doorstep Drop
            </div>
          </div>

          {/* Right Milk Subscription Buy-Box */}
          <div className="flex flex-col justify-center space-y-5 p-6 sm:p-10 lg:col-span-6">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F4EE] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#056340]">
                <Droplets className="h-3.5 w-3.5" />
                Daily Morning Subscription
              </span>
              <h2 className="oh-editorial-heading mt-2.5 text-3xl leading-tight sm:text-4xl">
                Farm-Fresh Gir Cow A2 Milk
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-[#4E4C4A] sm:text-sm">
                Start a flexible daily calendar tailored for your family. Add extra litres for
                guests or mark vacation days with one tap — billed honestly once a month.
              </p>
            </div>

            {/* 2x2 Green Triangle Checklist */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {[
                '100% Pure Indigenous A2 Milk',
                'Rapid-Chilled Within 2 Hours',
                `Flexible Pause Before ${cutoffLabel}`,
                'Zero Delivery Fee on Daily Milk',
              ].map((point) => (
                <div key={point} className="flex items-start gap-2 text-xs font-semibold text-[#101010]">
                  <span className="mt-0.5 text-[#056340]" aria-hidden="true">
                    ▸
                  </span>
                  <span>{point}</span>
                </div>
              ))}
            </div>

            {/* Live Milk Pouch Prices */}
            {milkPouches.length > 0 ? (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {milkPouches.slice(0, 4).map((pouch) => {
                  const litres = pouch.volumeMl / 1000;
                  const perLitreMinor =
                    litres > 0 ? Math.round(pouch.priceMinor / litres) : pouch.priceMinor;
                  return (
                    <div
                      key={pouch.id}
                      className="flex items-center justify-between rounded-xl border border-[#056340]/25 bg-white px-3.5 py-2.5 shadow-sm"
                    >
                      <div>
                        <p className="text-xs font-bold text-[#00422B]">{pouch.name}</p>
                        <p className="text-[11px] text-[#727373]">
                          {litres.toFixed(1).replace(/\.0$/, '')} L · {formatInrFromMinor(perLitreMinor)}/L
                        </p>
                      </div>
                      <span className="text-sm font-extrabold tabular-nums text-[#A03315]">
                        {pouch.priceFormatted}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/milk-plan"
                className="btn-terra inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold shadow-soft"
              >
                Subscribe Daily
                <ArrowRight className="h-4 w-4" />
              </Link>
              <a
                href="#prepaid-packs"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[#056340] bg-white px-5 py-2.5 text-sm font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
              >
                Prepaid Saver Packs
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function ImpactProofNumbersStrip({ cutoffLabel }: { cutoffLabel: string }) {
  const shortCutoff = cutoffLabel.replace(/\s*IST$/i, '');
  const stats = [
    { icon: Award, value: '100%', label: 'Pure Indigenous A2 Gir Herd' },
    { icon: Sunrise, value: '5:30 AM', label: 'Quiet Dawn Doorstep Drop' },
    { icon: ShieldCheck, value: 'Zero', label: 'Preservatives or Hormones' },
    { icon: Clock, value: shortCutoff, label: 'Flexible Evening Cutoff' },
    { icon: ThermometerSnowflake, value: '2 Hrs', label: 'Farm-to-Chill Cold Chain' },
    { icon: Leaf, value: 'Direct', label: 'Farm-to-Family Sourcing' },
  ];

  return (
    <section className="w-full bg-white py-6 sm:py-10">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-6">
          {stats.map((stat) => {
            const Icon = stat.icon;
            return (
              <div
                key={stat.label}
                className="flex flex-col items-center justify-center rounded-2xl border border-[#056340] bg-white px-3 py-5 text-center shadow-soft transition hover:-translate-y-0.5 hover:bg-[#FFFFF0]"
              >
                <Icon className="h-5 w-5 text-[#A03315]" />
                <p className="mt-2 font-display text-2xl font-bold text-[#056340] sm:text-3xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-[#4E4C4A]">
                  {stat.label}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function DualPromoSpotlightCards() {
  return (
    <section className="w-full bg-white py-10 sm:py-14">
      <div className="mx-auto grid max-w-[1380px] grid-cols-1 gap-5 px-4 sm:px-6 md:grid-cols-2">
        {/* Card 1: Pure A2 Bilona Ghee */}
        <div className="group relative overflow-hidden rounded-3xl border border-[#A03315]/40 bg-[#FFF0E0] shadow-soft">
          <div className="relative aspect-[16/10] w-full overflow-hidden">
            <img
              src={resolvePublicAsset('/images/hero-ghee-banner.jpg')}
              alt="Pure A2 Gir Cow Bilona Ghee in golden glass jar"
              className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
              <span className="inline-block rounded-full bg-[#A03315] px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                Small-Batch Artisanal
              </span>
              <h3 className="mt-2 font-display text-2xl font-medium italic sm:text-3xl">
                Pure A2 Gir Cow Bilona Ghee
              </h3>
              <p className="mt-1 max-w-md text-xs text-white/90 sm:text-sm">
                Cultured curd churned at sunrise for rich aroma, golden grain, and everyday vitality.
              </p>
              <Link
                href="/shop?category=DAIRY"
                className="btn-terra mt-4 inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs font-bold"
              >
                Explore A2 Ghee
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </div>

        {/* Card 2: Prepaid Milk Saver Packs */}
        <div className="group relative overflow-hidden rounded-3xl border border-[#056340]/40 bg-[#FFFFF0] shadow-soft">
          <div className="relative aspect-[16/10] w-full overflow-hidden">
            <img
              src={resolvePublicAsset('/images/hero-farm-morning.jpg')}
              alt="Organic HILLS sunrise farm pastures and fresh milk savings"
              className="h-full w-full object-cover transition duration-700 group-hover:scale-105"
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#00422B]/88 via-[#00422B]/30 to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
              <span className="inline-block rounded-full bg-white/95 px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#056340]">
                Household Savings
              </span>
              <h3 className="mt-2 font-display text-2xl font-medium italic sm:text-3xl">
                Prepaid Milk Saver Packs
              </h3>
              <p className="mt-1 max-w-md text-xs text-white/90 sm:text-sm">
                Prepay your monthly milk litres to unlock instant savings and seamless wallet credits.
              </p>
              <a
                href="#prepaid-packs"
                className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#056340] shadow-sm transition hover:bg-[#FFF0E0]"
              >
                View Saver Packs
                <ArrowRight className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function InteractiveFarmBasketBuilder({
  products,
  onAddBundleToCart,
}: {
  products: PublicCatalogProduct[];
  onAddBundleToCart: (items: PublicCatalogProduct[]) => void;
}) {
  const MAX_SLOTS = 3;
  const available = useMemo(() => products.filter((p) => p.stockQty > 0), [products]);
  const [slots, setSlots] = useState<Array<PublicCatalogProduct | null>>([null, null, null]);
  const [addedBanner, setAddedBanner] = useState(false);

  const summary = useMemo(() => computeBundleSummary(slots, MAX_SLOTS), [slots]);

  if (available.length < 2) return null;

  const handlePickProduct = (product: PublicCatalogProduct) => {
    setAddedBanner(false);
    setSlots((prev) => {
      const emptyIdx = prev.findIndex((item) => item === null);
      if (emptyIdx === -1) {
        return [prev[1] ?? null, prev[2] ?? null, product];
      }
      const next = [...prev];
      next[emptyIdx] = product;
      return next;
    });
  };

  const handleRemoveSlot = (slotIdx: number) => {
    setSlots((prev) => prev.map((item, idx) => (idx === slotIdx ? null : item)));
  };

  const handleAddBundle = () => {
    const picked = slots.filter((item): item is PublicCatalogProduct => item !== null);
    if (picked.length === 0) return;
    onAddBundleToCart(picked);
    setSlots([null, null, null]);
    setAddedBanner(true);
    window.setTimeout(() => setAddedBanner(false), 3500);
  };

  return (
    <section className="w-full bg-white py-14 sm:py-18">
      <div className="mx-auto max-w-[1380px] space-y-6 px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF2EE] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A03315]">
            <ShoppingBasket className="h-3.5 w-3.5" />
            Custom Harvest Combo
          </span>
          <h2 className="oh-editorial-heading mt-2 text-3xl sm:text-4xl">
            Create Your Own Farm Basket
          </h2>
          <p className="mt-1.5 text-xs text-[#727373] sm:text-sm">
            Pick up to 3 fresh farm favorites below and drop them into your basket in a single tap.
          </p>
        </div>

        {/* Top Selectable Compact Product Strip */}
        <div className="no-scrollbar flex gap-3.5 overflow-x-auto pb-2">
          {available.slice(0, 10).map((prod) => {
            const imgSrc = resolveProductDisplayImage(prod);
            const pickedCount = slots.filter((s) => s?.id === prod.id).length;
            return (
              <div
                key={prod.id}
                className="flex w-[190px] shrink-0 flex-col justify-between rounded-2xl border border-[#E8D9C6] bg-white p-3 shadow-soft transition hover:border-[#A03315]/70"
              >
                <div>
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-[#EFE3D4]">
                    <img src={imgSrc} alt={prod.name} className="h-full w-full object-cover" />
                    {pickedCount > 0 ? (
                      <span className="absolute right-2 top-2 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#056340] px-1.5 text-[10px] font-extrabold text-white shadow">
                        ×{pickedCount}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-2.5 line-clamp-1 font-display text-sm font-medium italic text-[#056340]">
                    {prod.name}
                  </p>
                  <p className="text-[11px] text-[#727373]">{prod.unitLabel}</p>
                  <p className="mt-1 text-sm font-extrabold tabular-nums text-[#101010]">
                    {prod.priceFormatted}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => handlePickProduct(prod)}
                  className="btn-terra mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg py-2 text-[11px] font-bold"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add To Basket
                </button>
              </div>
            );
          })}
        </div>

        {/* Bottom Peach "Your Healthy Farm Basket" Live Slot Summary */}
        <div className="rounded-3xl border border-[#A03315]/55 bg-[#FFF0E0] p-5 shadow-soft sm:p-7">
          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h3 className="oh-editorial-heading text-2xl">Your Healthy Farm Basket</h3>
              <p className="text-xs text-[#4E4C4A]">
                {summary.itemCount === 0
                  ? 'Tap any product above to fill your 3-item farm basket.'
                  : summary.isComplete
                    ? 'Your 3-item farm basket is complete and ready to add to cart!'
                    : `${summary.itemCount} of ${summary.maxSlots} slots filled — pick ${summary.maxSlots - summary.itemCount} more or add now.`}
              </p>
            </div>
            <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-3.5 py-1.5 text-xs font-bold text-[#056340] shadow-sm">
              <Check className="h-3.5 w-3.5" />
              {summary.itemCount} / {summary.maxSlots} Picked
            </span>
          </div>

          {/* Progress Rule */}
          <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-white/80">
            <div
              className="h-full rounded-full bg-[#A03315] transition-all duration-300"
              style={{ width: `${Math.max(8, summary.fillPercent)}%` }}
            />
          </div>

          {/* 3 Visual Slots */}
          <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            {slots.map((item, idx) => {
              if (!item) {
                return (
                  <div
                    key={`slot-empty-${idx}`}
                    className="flex min-h-[86px] items-center justify-center rounded-2xl border-2 border-dashed border-[#A03315]/30 bg-white/60 px-4 py-3 text-center"
                  >
                    <p className="text-xs font-semibold text-[#727373]">
                      Basket Slot {idx + 1} · Pick an item above
                    </p>
                  </div>
                );
              }
              const imgSrc = resolveStoreMediaUrl(item.imageUrl);
              return (
                <div
                  key={`slot-filled-${idx}-${item.id}`}
                  className="flex items-center gap-3 rounded-2xl border border-[#A03315]/45 bg-white p-3 shadow-sm"
                >
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-[#EFE3D4]">
                    {imgSrc ? (
                      <img src={imgSrc} alt={item.name} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[#056340]">
                        <Leaf className="h-5 w-5" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-[#101010]">{item.name}</p>
                    <p className="text-[11px] text-[#727373]">{item.unitLabel}</p>
                    <p className="mt-0.5 text-xs font-extrabold tabular-nums text-[#056340]">
                      {item.priceFormatted}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSlot(idx)}
                    aria-label={`Remove ${item.name} from basket slot ${idx + 1}`}
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FDF2EE] text-[#A03315] hover:bg-[#A03315] hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Basket Total & CTA */}
          <div className="mt-5 flex flex-col justify-between gap-4 border-t border-[#A03315]/20 pt-4 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-baseline gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#727373]">
                  Estimated Basket Total
                </p>
                <p className="text-2xl font-extrabold tabular-nums text-[#101010]">
                  {formatInrFromMinor(summary.totalMinor)}
                </p>
              </div>
              {summary.savingsMinor > 0 ? (
                <span className="rounded-full bg-[#056340] px-3 py-1 text-[11px] font-bold text-white">
                  You Save {formatInrFromMinor(summary.savingsMinor)}
                </span>
              ) : null}
              {addedBanner ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#056340] shadow-sm">
                  <Check className="h-3.5 w-3.5" />
                  Added to your cart!
                </span>
              ) : null}
            </div>

            <button
              type="button"
              disabled={summary.itemCount === 0}
              onClick={handleAddBundle}
              className="btn-terra inline-flex min-h-[46px] items-center justify-center gap-2 rounded-full px-7 py-2.5 text-sm font-bold shadow-soft disabled:cursor-not-allowed disabled:opacity-45"
            >
              <ShoppingBasket className="h-4 w-4" />
              Add Basket to Cart ({summary.itemCount})
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

interface StoryVoice {
  id: string;
  quote: string;
  author: string;
  subtitle: string;
  rating: number;
  photoUrl: string;
}

const FALLBACK_VOICES: StoryVoice[] = [
  {
    id: 'voice-fallback-1',
    quote:
      'Every morning our Gir cow A2 milk arrives chilled and untouched before 6:30 AM. The thick natural malai and rich golden bilona ghee remind our entire family of homegrown village purity.',
    author: 'Patel Family',
    subtitle: 'Daily A2 Milk & Bilona Ghee Household',
    rating: 5,
    photoUrl: resolvePublicAsset('/images/farm-purity-story.jpg'),
  },
  {
    id: 'voice-fallback-2',
    quote:
      'Pausing milk during family travel or adding extra litres before guests arrive takes just two taps before cutoff — and the monthly billing statement is crystal clear.',
    author: 'Mehta Household',
    subtitle: 'Verified Morning Subscription Member',
    rating: 5,
    photoUrl: resolvePublicAsset('/images/milk-doorstep-delivery.jpg'),
  },
];

export function VoicesCustomerStoryCarousel({ reviews }: { reviews: PublicReviewItem[] }) {
  const stories = useMemo<StoryVoice[]>(() => {
    const liveStories: StoryVoice[] = reviews
      .filter((r) => Boolean(r.comment && r.comment.trim().length >= 8))
      .slice(0, 6)
      .map((r, idx) => ({
        id: r.id,
        quote: r.comment!.trim(),
        author: r.customerName,
        subtitle: r.productName
          ? `Verified Buyer · ${r.productName}`
          : 'Verified Organic HILLS™ Family',
        rating: r.rating,
        photoUrl:
          (r.mediaType === 'PHOTO' ? resolveStoreMediaUrl(r.mediaUrl) : null) ??
          resolvePublicAsset(
            idx % 2 === 0 ? '/images/farm-purity-story.jpg' : '/images/milk-doorstep-delivery.jpg',
          ),
      }));

    if (liveStories.length >= 2) return liveStories;
    return [...liveStories, ...FALLBACK_VOICES].slice(0, 4);
  }, [reviews]);

  const [idx, setIdx] = useState(0);
  const current = stories[idx % stories.length] ?? FALLBACK_VOICES[0];
  if (!current) return null;

  return (
    <section className="w-full bg-white py-12 sm:py-16">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="text-center">
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            The Voices of Organic HILLS™
          </h2>
          <p className="mt-1.5 text-xs text-[#727373] sm:text-sm">
            Stories from households who wake up to pure farm milk and honest organic food every day.
          </p>
        </div>

        <div className="mt-8 overflow-hidden rounded-3xl border border-[#A03315]/75 bg-[#FFF0E0] shadow-soft lg:grid lg:grid-cols-12">
          <div className="lg:col-span-5">
            <img
              src={current.photoUrl}
              alt={current.author}
              className="h-full min-h-[260px] max-h-[380px] w-full object-cover"
            />
          </div>

          <div className="flex flex-col justify-between p-6 sm:p-10 lg:col-span-7">
            <div className="space-y-4">
              <div className="flex items-center gap-1 text-amber-500">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`h-4 w-4 ${star <= current.rating ? 'fill-current' : 'opacity-25'}`}
                  />
                ))}
              </div>
              <blockquote className="font-display text-xl font-medium italic leading-relaxed text-[#00422B] sm:text-2xl">
                &ldquo;{current.quote}&rdquo;
              </blockquote>
            </div>

            <div className="mt-7 flex items-center justify-between gap-4 border-t border-[#A03315]/20 pt-5">
              <div>
                <p className="text-sm font-extrabold text-[#101010]">{current.author}</p>
                <p className="text-xs font-medium text-[#727373]">{current.subtitle}</p>
              </div>

              {stories.length > 1 ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIdx((p) => (p - 1 + stories.length) % stories.length)}
                    aria-label="Previous customer story"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#A03315]/45 bg-white text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setIdx((p) => (p + 1) % stories.length)}
                    aria-label="Next customer story"
                    className="flex h-10 w-10 items-center justify-center rounded-full border border-[#A03315]/45 bg-white text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
