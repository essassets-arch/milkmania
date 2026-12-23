'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Droplets,
  Heart,
  Leaf,
  MapPin,
  Plus,
  Quote,
  Receipt,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  Sprout,
  Star,
  Sunrise,
  ThermometerSnowflake,
  Truck,
  Users,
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
  PublicStoreLiveStats,
} from '@/lib/store-api';
import {
  computeBundleSummary,
  filterAndSortProducts,
  formatCutoffTime12h,
  resolveProductDisplayImage,
} from '@/lib/storefront-helpers';
import { SignatureProductCard } from './SignatureProductCard';

interface HeroSlide {
  id: string;
  titleLine1: string;
  titleLine2?: string;
  subtitle: string;
  imageUrl: string;
  ctaLabel: string;
  ctaHref: string;
  targetProductId?: string | null;
}

export function HeroBannerCarousel({
  banners,
  cutoffLabel,
  onSelectTargetProduct,
}: {
  banners: PublicCatalogResponse['banners'];
  cutoffLabel: string;
  checkedPincode?: { pincode: string; serviceable: boolean; areaName?: string | null } | null;
  onOpenPincodeModal?: () => void;
  onSelectTargetProduct?: (productId: string) => void;
}) {
  const slides = useMemo<HeroSlide[]>(() => {
    const curated: HeroSlide[] = [
      {
        id: 'oh-slide-ghee',
        titleLine1: 'The Power of A2 Ghee',
        titleLine2: 'in Every Spoon',
        subtitle: 'Golden Goodness, Rich Aroma',
        imageUrl: resolvePublicAsset('/images/hero-banner-ghee-fullbleed.jpg'),
        ctaLabel: 'TASTE THE TRADITION',
        ctaHref: '/shop?category=DAIRY',
      },
      {
        id: 'oh-slide-milk',
        titleLine1: 'Pure Gir Cow A2 Milk',
        titleLine2: 'Delivered Every Dawn',
        subtitle: `Chilled at Farm · Edit Before ${cutoffLabel}`,
        imageUrl: resolvePublicAsset('/images/hero-banner-milk-fullbleed.jpg'),
        ctaLabel: 'START DAILY MILK PLAN',
        ctaHref: '/milk-plan',
      },
      {
        id: 'oh-slide-harvest',
        titleLine1: 'Pure Organic Harvest',
        titleLine2: 'Fresh From Our Farm',
        subtitle: 'Zero Chemicals, Picked Every Morning',
        imageUrl: resolvePublicAsset('/images/hero-banner-harvest-fullbleed.jpg'),
        ctaLabel: 'EXPLORE FARM STORE',
        ctaHref: '/shop',
      },
    ];

    const customBanners: HeroSlide[] = banners
      .filter((b) => Boolean(b.title?.trim()) && Boolean(b.imageUrl))
      .map((b) => ({
        id: b.id,
        titleLine1: b.title,
        subtitle: b.subtitle || 'Pure Organic Goodness, Direct From Our Farm',
        imageUrl: resolveStoreMediaUrl(b.imageUrl) ?? resolvePublicAsset('/images/hero-banner-ghee-fullbleed.jpg'),
        ctaLabel: b.targetProductId ? 'SHOP FEATURED OFFER' : 'EXPLORE FARM STORE',
        ctaHref: '/shop',
        targetProductId: b.targetProductId,
      }));

    return customBanners.length > 0 ? [...curated, ...customBanners] : curated;
  }, [banners, cutoffLabel]);

  const [index, setIndex] = useState(0);
  const touchStartXRef = useRef<number | null>(null);
  const activeIndex = slides.length > 0 ? index % slides.length : 0;

  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = window.setTimeout(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 3800);
    return () => window.clearTimeout(timer);
  }, [slides.length, activeIndex]);

  const goPrev = () => setIndex((prev) => (prev - 1 + slides.length) % slides.length);
  const goNext = () => setIndex((prev) => (prev + 1) % slides.length);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null || slides.length <= 1) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX === undefined) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) goNext();
    else goPrev();
  };

  if (slides.length === 0) return null;

  return (
    <section
      className="relative w-full overflow-hidden bg-[#E7DFD5]"
      aria-label="Featured Organic HILLS highlights"
      aria-roledescription="carousel"
    >
      {/* Desktop: Pure Full-Bleed Edge-to-Edge Smooth Auto-Sliding Banner */}
      <div className="relative hidden md:block">
        <div className="relative h-[470px] w-full overflow-hidden lg:h-[540px] xl:h-[590px]">
          <div
            className="flex h-full w-full transition-transform duration-700 ease-in-out will-change-transform"
            style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
          >
            {slides.map((slide, idx) => {
              const isActive = idx === activeIndex;
              const HeadingTag = idx === 0 ? 'h1' : 'h2';
              return (
                <div
                  key={slide.id}
                  aria-hidden={!isActive}
                  className="relative h-full w-full shrink-0"
                >
                  <img
                    src={slide.imageUrl}
                    alt={`${slide.titleLine1} ${slide.titleLine2 ?? ''}`.trim()}
                    loading="eager"
                    className="h-full w-full object-cover object-left"
                  />

                  {/* Subtle right-edge readability polish only (keeps left product photography 100% untouched) */}
                  <div
                    className="pointer-events-none absolute inset-y-0 right-0 w-[56%] bg-gradient-to-l from-[#E8DFD5]/45 via-[#E8DFD5]/15 to-transparent"
                    aria-hidden="true"
                  />

                  {/* Right-Aligned Editorial Headline + Subtitle + Single Bold Terracotta CTA */}
                  <div className="absolute inset-0 mx-auto flex max-w-[1380px] items-center justify-end px-14 lg:px-20">
                    <div className="flex max-w-[650px] flex-col items-end text-right">
                      <HeadingTag className="font-display text-4xl font-semibold leading-[1.12] tracking-tight text-[#056340] lg:text-[50px] xl:text-[56px]">
                        <span className="block">{slide.titleLine1}</span>
                        {slide.titleLine2 ? <span className="block">{slide.titleLine2}</span> : null}
                      </HeadingTag>

                      <p className="mt-3 text-base font-medium tracking-wide text-[#181818] lg:text-[21px]">
                        {slide.subtitle}
                      </p>

                      <div className="mt-8">
                        {slide.targetProductId && onSelectTargetProduct ? (
                          <button
                            type="button"
                            tabIndex={isActive ? 0 : -1}
                            onClick={() => onSelectTargetProduct(slide.targetProductId!)}
                            className="btn-terra inline-flex min-h-[50px] items-center justify-center rounded-lg px-9 py-3.5 text-xs font-bold uppercase tracking-[0.1em] shadow-[0_10px_24px_rgba(160,51,21,0.28)] lg:text-sm"
                          >
                            {slide.ctaLabel}
                          </button>
                        ) : (
                          <Link
                            href={slide.ctaHref}
                            tabIndex={isActive ? 0 : -1}
                            className="btn-terra inline-flex min-h-[50px] items-center justify-center rounded-lg px-9 py-3.5 text-xs font-bold uppercase tracking-[0.1em] shadow-[0_10px_24px_rgba(160,51,21,0.28)] lg:text-sm"
                          >
                            {slide.ctaLabel}
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Minimal Translucent Edge Arrows */}
          {slides.length > 1 ? (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous hero slide"
                className="absolute left-4 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/30 text-white backdrop-blur-sm transition hover:bg-white/85 hover:text-[#056340] lg:left-6 lg:h-11 lg:w-11"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next hero slide"
                className="absolute right-4 top-1/2 z-10 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/60 bg-white/30 text-white backdrop-blur-sm transition hover:bg-white/85 hover:text-[#056340] lg:right-6 lg:h-11 lg:w-11"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          ) : null}

          {/* Centered Minimal White Pill Pagination Dots */}
          {slides.length > 1 ? (
            <div className="absolute bottom-5 left-1/2 z-10 flex -translate-x-1/2 items-center gap-2">
              {slides.map((slide, idx) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => setIndex(idx)}
                  aria-label={`Show slide ${idx + 1}: ${slide.titleLine1}`}
                  className={`h-2 rounded-full transition-all shadow-sm ${
                    idx === activeIndex
                      ? 'w-8 bg-white'
                      : 'w-2 bg-white/55 hover:bg-white/90'
                  }`}
                />
              ))}
            </div>
          ) : null}
        </div>
      </div>

      {/* Mobile: Smooth Auto-Sliding & Swipeable Product Card */}
      <div
        className="relative overflow-hidden bg-[#EAE2D8] md:hidden"
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        <div
          className="flex w-full transition-transform duration-700 ease-in-out will-change-transform"
          style={{ transform: `translate3d(-${activeIndex * 100}%, 0, 0)` }}
        >
          {slides.map((slide, idx) => {
            const isActive = idx === activeIndex;
            return (
              <div key={slide.id} aria-hidden={!isActive} className="w-full shrink-0">
                <div className="relative aspect-[4/3] w-full overflow-hidden bg-[#E7DFD5]">
                  <img
                    src={slide.imageUrl}
                    alt={`${slide.titleLine1} ${slide.titleLine2 ?? ''}`.trim()}
                    loading="eager"
                    className="h-full w-full object-cover object-left"
                  />
                </div>

                <div className="flex flex-col items-center bg-[#EAE2D8] px-5 pt-6 pb-4 text-center">
                  <h2 className="font-display text-[30px] font-semibold leading-[1.14] text-[#056340]">
                    {slide.titleLine1}
                    {slide.titleLine2 ? (
                      <>
                        <br />
                        {slide.titleLine2}
                      </>
                    ) : null}
                  </h2>
                  <p className="mt-2 text-sm font-medium text-[#1F1F1F]">{slide.subtitle}</p>
                  <div className="mt-5 w-full max-w-xs">
                    {slide.targetProductId && onSelectTargetProduct ? (
                      <button
                        type="button"
                        tabIndex={isActive ? 0 : -1}
                        onClick={() => onSelectTargetProduct(slide.targetProductId!)}
                        className="btn-terra inline-flex min-h-[46px] w-full items-center justify-center rounded-lg px-6 py-3 text-xs font-bold uppercase tracking-[0.1em]"
                      >
                        {slide.ctaLabel}
                      </button>
                    ) : (
                      <Link
                        href={slide.ctaHref}
                        tabIndex={isActive ? 0 : -1}
                        className="btn-terra inline-flex min-h-[46px] w-full items-center justify-center rounded-lg px-6 py-3 text-xs font-bold uppercase tracking-[0.1em]"
                      >
                        {slide.ctaLabel}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {slides.length > 1 ? (
          <div className="flex items-center justify-center gap-1.5 bg-[#EAE2D8] pb-5 pt-1">
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                type="button"
                onClick={() => setIndex(idx)}
                aria-label={`Show slide ${idx + 1}: ${slide.titleLine1}`}
                className={`h-1.5 rounded-full transition-all ${
                  idx === activeIndex ? 'w-6 bg-[#056340]' : 'w-1.5 bg-[#056340]/30'
                }`}
              />
            ))}
          </div>
        ) : null}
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
    <section className="w-full bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        {/* Clean Editorial Header Row */}
        <div className="flex flex-col items-start justify-between gap-5 border-b border-[#EFE7DC] pb-6 md:flex-row md:items-end">
          <div className="max-w-xl space-y-2">
            <span className="oh-eyebrow">
              <Sparkles className="h-3.5 w-3.5" />
              Farm Bestsellers
            </span>
            <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
              Our Farm&apos;s Finest Essentials
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {useCarousel ? (
              <button
                type="button"
                onClick={() => scrollTrack(-1)}
                aria-label="Scroll essentials left"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : null}
            <Link
              href="/shop"
              className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#A03315] bg-white px-5 text-xs font-bold tracking-wide text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
            >
              View All Harvest
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {useCarousel ? (
              <button
                type="button"
                onClick={() => scrollTrack(1)}
                aria-label="Scroll essentials right"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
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
              <div key={n} className="h-[400px] animate-pulse rounded-2xl bg-[#FAF7F1]" />
            ))}
          </div>
        ) : totalShowcaseCount === 0 ? (
          <div className="mt-8 rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] p-10 text-center">
            <p className="oh-editorial-heading text-2xl">Fresh Harvest Arriving Soon</p>
            <p className="mt-1.5 text-xs text-[#3F3A35] sm:text-sm">
              Start your daily A2 cow milk subscription while our seasonal store restocks.
            </p>
            <Link
              href="/milk-plan"
              className="btn-terra mt-5 inline-flex items-center gap-1.5 rounded-full px-6 py-2.5 text-xs font-bold"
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

            {/* Matching Daily A2 Milk Subscription Cards aligned with SignatureProductCard */}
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
                  className={`group flex flex-col justify-between overflow-hidden rounded-2xl border border-[#EAE0D3] bg-white shadow-[0_2px_16px_rgba(35,26,19,0.04)] transition-all duration-300 hover:-translate-y-1 hover:border-[#056340]/50 hover:shadow-[0_18px_40px_-14px_rgba(5,99,64,0.14)] ${
                    useCarousel
                      ? 'w-[78vw] max-w-[310px] shrink-0 snap-start sm:w-[290px] lg:w-[calc((100%-60px)/4)] lg:max-w-none'
                      : ''
                  }`}
                >
                  <div>
                    <Link
                      href="/milk-plan"
                      className="relative block aspect-[4/3.4] w-full overflow-hidden bg-[#F2EBE1]"
                    >
                      <img
                        src={pouchImg}
                        alt={pouch.name}
                        className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.06]"
                      />
                      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#00422B]/25 via-transparent to-transparent" />
                    </Link>

                    <div className="space-y-2 px-4 pb-3 pt-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#056340]">
                          A2 Milk Subscription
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
                            'Chilled Gir cow A2 milk delivered quietly to your doorstep every morning.'}
                        </p>
                      </Link>

                      <div className="flex items-center justify-between gap-2 border-t border-[#EFE7DC] pt-2.5">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-lg font-extrabold tabular-nums text-[#161514]">
                            {pouch.priceFormatted}
                          </span>
                          <span className="text-[11px] font-medium text-[#4A443E]">
                            ({formatInrFromMinor(perLitreMinor)}/L)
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

  const flagshipTiles = [
    {
      title: 'Daily A2 Cow Milk',
      caption: lowestMilkPerLitre
        ? `Dawn-chilled single-origin Gir herd subscriptions starting at ${formatInrFromMinor(lowestMilkPerLitre)}/L.`
        : 'Dawn-chilled single-origin Gir herd milk delivered before 7:30 AM.',
      href: '/milk-plan',
      image: resolvePublicAsset('/images/milk-doorstep-delivery.jpg'),
      cta: 'Configure Milk Plan',
    },
    {
      title: 'A2 Bilona Ghee & Dairy',
      caption: 'Whole A2 curd hand-churned with wooden bilona in small batches for pure aroma.',
      href: '/shop?category=DAIRY',
      image: resolvePublicAsset('/images/hero-ghee-banner.jpg'),
      cta: 'Shop A2 Dairy',
    },
  ];

  const curatedTiles = [
    {
      title: 'Organic Vegetables',
      caption: 'Chemical-free morning field harvest',
      href: '/shop?category=VEGETABLES',
      image: resolvePublicAsset('/images/cat-vegetables.jpg'),
    },
    {
      title: 'Seasonal Fruits',
      caption: 'Naturally ripened orchard produce',
      href: '/shop?category=FRUITS',
      image: resolvePublicAsset('/images/cat-fruits.jpg'),
    },
    {
      title: 'Prepaid Saver Packs',
      caption: 'Lock in extra monthly milk savings',
      href: '/#prepaid-packs',
      image: resolvePublicAsset('/images/hero-milk-banner.jpg'),
    },
    {
      title: 'Full Farm Harvest',
      caption: 'Browse all farm-direct essentials',
      href: '/shop',
      image: resolvePublicAsset('/images/hero-farm-morning.jpg'),
    },
  ];

  return (
    <section className="w-full border-y border-[#EFE7DC] bg-[#FAF7F1] py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="oh-eyebrow">Curated Collections</span>
          <h2 className="oh-editorial-heading mt-2 text-3xl sm:text-4xl">
            Explore the Organic HILLS™ Way of Life
          </h2>
        </div>

        {/* Asymmetric Editorial Bento: 2 Flagship Pillars + 4 Curated Collections */}
        <div className="mt-10 space-y-4 sm:space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
            {flagshipTiles.map((tile) => (
              <Link
                key={tile.title}
                href={tile.href}
                className="group relative aspect-[16/10] overflow-hidden rounded-3xl bg-[#E8DFD3] shadow-[0_8px_28px_-10px_rgba(35,26,19,0.18)] ring-1 ring-inset ring-white/20 transition duration-500 hover:-translate-y-1 hover:shadow-elevated sm:aspect-[16/9]"
              >
                <img
                  src={tile.image}
                  alt={tile.title}
                  className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.05]"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[78%] bg-gradient-to-t from-[#08100C]/95 via-[#08100C]/72 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6 text-white sm:p-8">
                  <h3 className="font-display text-2xl font-semibold italic leading-tight drop-shadow-[0_2px_6px_rgba(0,0,0,0.5)] sm:text-3xl">
                    {tile.title}
                  </h3>
                  <p className="mt-1.5 max-w-md text-xs font-medium leading-relaxed text-white/95 drop-shadow-[0_1px_3px_rgba(0,0,0,0.45)] sm:text-sm">
                    {tile.caption}
                  </p>
                  <span className="mt-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#00422B] shadow-md transition group-hover:bg-[#A03315] group-hover:text-white">
                    {tile.cta}
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-3.5 sm:gap-5 lg:grid-cols-4">
            {curatedTiles.map((tile) => (
              <Link
                key={tile.title}
                href={tile.href}
                className="group flex flex-col overflow-hidden rounded-2xl border border-[#E5D9CA] bg-white shadow-soft transition duration-300 hover:-translate-y-1 hover:border-[#C2AB91] hover:shadow-elevated"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-[#EFE7DC]">
                  <img
                    src={tile.image}
                    alt={tile.title}
                    className="h-full w-full object-cover transition duration-700 ease-out group-hover:scale-[1.06]"
                  />
                </div>
                <div className="flex flex-1 flex-col justify-between p-4 sm:p-5">
                  <div>
                    <h3 className="font-display text-base font-semibold italic leading-tight text-[#00422B] transition group-hover:text-[#A03315] sm:text-xl">
                      {tile.title}
                    </h3>
                    <p className="mt-1 hidden text-xs font-medium leading-snug text-[#3F3A35] sm:block">
                      {tile.caption}
                    </p>
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#A03315] transition group-hover:translate-x-1">
                    Explore <ArrowRight className="h-3.5 w-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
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
    <section id="farm-catalog" className="w-full bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="text-center">
          <span className="oh-eyebrow">Direct From Our Farm</span>
          <h2 className="oh-editorial-heading mt-2 text-3xl sm:text-4xl">
            Where Purity Meets Daily Care
          </h2>
        </div>

        {/* Sleek Pill Tab Bar + Controls */}
        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-b border-[#EFE7DC] pb-4 sm:flex-row">
          <div className="no-scrollbar flex w-full items-center gap-1.5 overflow-x-auto rounded-full bg-[#FAF7F1] p-1 ring-1 ring-[#EAE0D3] sm:w-auto">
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
                  className={`shrink-0 rounded-full px-4 py-2 text-xs font-bold transition sm:text-[13px] ${
                    isActive
                      ? 'bg-[#00422B] text-white shadow-sm'
                      : 'text-[#52463D] hover:bg-white hover:text-[#056340]'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5">
                    {tab.id === 'SAVED' ? (
                      <Heart className={`h-3.5 w-3.5 ${isActive ? 'fill-white text-white' : 'text-[#A03315]'}`} />
                    ) : null}
                    {tab.label}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {tabProducts.length > 2 ? (
              <button
                type="button"
                onClick={() => scrollTrack(-1)}
                aria-label="Scroll category products left"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
            ) : null}
            <Link
              href={activeTab !== 'ALL' && activeTab !== 'SAVED' ? `/shop?category=${activeTab}` : '/shop'}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#A03315] bg-white px-4 text-xs font-bold text-[#A03315] transition hover:bg-[#A03315] hover:text-white"
            >
              View All
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            {tabProducts.length > 2 ? (
              <button
                type="button"
                onClick={() => scrollTrack(1)}
                aria-label="Scroll category products right"
                className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Product Track — Balanced Spotlight Layout when 1-2 items, Full Carousel when 3+ */}
        {tabProducts.length === 0 ? (
          <div className="mt-8 rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] p-10 text-center">
            <p className="oh-editorial-heading text-2xl">
              {activeTab === 'SAVED' ? 'No saved favorites yet' : 'Fresh Harvest Arriving Soon'}
            </p>
            <p className="mt-1.5 text-xs text-[#3F3A35] sm:text-sm">
              {activeTab === 'SAVED'
                ? 'Tap the heart on any farm product to keep your family essentials handy.'
                : 'Explore All Harvest or start your daily A2 milk subscription.'}
            </p>
            <button
              type="button"
              onClick={() => setActiveTab('ALL')}
              className="btn-terra mt-5 rounded-full px-6 py-2.5 text-xs font-bold"
            >
              Show All Harvest
            </button>
          </div>
        ) : tabProducts.length <= 2 ? (
          <div className="mt-8 grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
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

            {/* Refined Editorial Harvest Companion Card — Horizontal Feature (1 item) / Vertical Feature (2 items) */}
            {tabProducts.length === 1 ? (
              <div className="relative overflow-hidden rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] shadow-[0_2px_20px_rgba(35,26,19,0.05)] lg:col-span-8">
                <div className="grid h-full grid-cols-1 md:grid-cols-12">
                  <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 lg:p-9 md:col-span-7">
                    <div className="space-y-4">
                      <span className="oh-eyebrow">
                        <Leaf className="h-3.5 w-3.5 text-[#056340]" />
                        Small-Batch Farm Craft
                      </span>

                      <div className="space-y-2.5">
                        <h3 className="oh-editorial-heading text-[26px] leading-[1.14] sm:text-[32px]">
                          Crafted Fresh in Small Batches Every Morning
                        </h3>
                        <p className="text-sm leading-relaxed text-[#4A4038]">
                          From dawn hand-milking on our Gir pastures to slow bilona churning and
                          rapid 4°C chilling — every bottle and jar leaves our farm fresh daily.
                        </p>
                      </div>

                      {/* 3-Metric Farm Craft Proof Strip */}
                      <div className="grid grid-cols-3 gap-2.5 pt-1">
                        {[
                          { value: '4:30 AM', label: 'Dawn Milking' },
                          { value: '4°C Cold', label: 'Farm Chilled' },
                          { value: '100% A2', label: 'Pure Gir Herd' },
                        ].map((stat) => (
                          <div
                            key={stat.label}
                            className="rounded-2xl border border-[#E8DEC9] bg-white/90 px-3 py-2.5"
                          >
                            <p className="text-sm font-extrabold tabular-nums text-[#00422B]">
                              {stat.value}
                            </p>
                            <p className="mt-0.5 text-[11px] font-medium text-[#52463D]">
                              {stat.label}
                            </p>
                          </div>
                        ))}
                      </div>

                      <ul className="space-y-2.5 pt-1 text-[13px] font-semibold text-[#00422B]">
                        {[
                          '100% single-origin indigenous Gir farm dairy',
                          'Zero synthetic preservatives, colours, or middlemen',
                          'Delivered chilled straight to your doorstep before breakfast',
                        ].map((item) => (
                          <li key={item} className="flex items-start gap-2.5">
                            <span className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#E7F4EE] text-[#056340]">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                            </span>
                            <span className="leading-snug">{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 border-t border-[#E8DEC9] pt-5">
                      <Link
                        href="/milk-plan"
                        className="btn-terra inline-flex min-h-[42px] items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold shadow-sm"
                      >
                        Start Daily A2 Milk
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                      <Link
                        href="/shop"
                        className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-[#056340] bg-white px-5 py-2.5 text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
                      >
                        Explore Full Store
                      </Link>
                    </div>
                  </div>

                  {/* Height-locked full-bleed farm photography (never stretches grid row) */}
                  <div className="relative min-h-[250px] overflow-hidden bg-[#ECE3D5] md:col-span-5 md:min-h-0">
                    <img
                      src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                      alt="Organic HILLS fresh farm harvest and A2 bilona ghee"
                      className="h-full w-full object-cover object-center md:absolute md:inset-0"
                    />
                    <div
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#161514]/75 via-[#161514]/25 to-transparent"
                      aria-hidden="true"
                    />
                    <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-2 rounded-2xl border border-white/20 bg-black/35 px-3.5 py-2.5 text-white backdrop-blur-md">
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478]">
                          Gir Farm · Morning Batch
                        </p>
                        <p className="truncate text-xs font-semibold text-white">
                          Bilona A2 Ghee &amp; Raw Chilled Milk
                        </p>
                      </div>
                      <Sunrise className="h-4 w-4 shrink-0 text-[#E8C478]" />
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col overflow-hidden rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] shadow-[0_2px_20px_rgba(35,26,19,0.05)] lg:col-span-5">
                <div className="relative h-52 w-full shrink-0 overflow-hidden bg-[#ECE3D5]">
                  <img
                    src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                    alt="Organic HILLS fresh farm harvest and A2 bilona ghee"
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

                <div className="flex flex-1 flex-col justify-between gap-5 p-6">
                  <div className="space-y-3">
                    <span className="oh-eyebrow">
                      <Leaf className="h-3.5 w-3.5 text-[#056340]" />
                      Small-Batch Farm Craft
                    </span>
                    <h3 className="oh-editorial-heading text-2xl leading-tight">
                      Crafted Fresh in Small Batches Every Morning
                    </h3>
                    <ul className="space-y-2 pt-1 text-xs font-semibold text-[#00422B]">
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
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 border-t border-[#E8DEC9] pt-4">
                    <Link
                      href="/milk-plan"
                      className="btn-terra inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold shadow-sm"
                    >
                      Start Daily A2 Milk
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <Link
                      href="/shop"
                      className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full border border-[#056340] bg-white px-4 py-2 text-xs font-bold text-[#056340] transition hover:bg-[#056340] hover:text-white"
                    >
                      Full Store
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div
            ref={scrollerRef}
            className="no-scrollbar mt-8 flex snap-x snap-mandatory gap-5 overflow-x-auto pb-2"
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
      num: '01',
      proof: 'Every morning batch purity-checked',
      icon: ShieldCheck,
      title: 'Zero Hormones & Adulterants',
      body: 'Strictly single-origin raw purity with zero synthetic boosters, preservatives, water dilution, or milk powder.',
    },
    {
      num: '02',
      proof: '100% open-pasture Gir herd',
      icon: Sprout,
      title: 'Ethically Raised Gir Farm',
      body: 'Free-grazing indigenous Gir cows nourished on mineral-rich green fodder, fresh water, and compassionate daily care.',
    },
    {
      num: '03',
      proof: 'Rapid-chilled to 4°C within 2 hrs',
      icon: ThermometerSnowflake,
      title: 'Unprocessed & Rapid-Chilled',
      body: 'Cooled directly at the farm right after dawn milking to lock in natural enzymes, aroma, and rich thick malai.',
    },
    {
      num: '04',
      proof: 'Live calendar & monthly PDF bill',
      icon: Receipt,
      title: 'Transparent Monthly Billing',
      body: 'Review every morning delivery on your synced calendar and settle one clear, itemized monthly statement.',
    },
  ];

  return (
    <section className="relative w-full overflow-hidden bg-gradient-to-br from-[#003321] via-[#02442D] to-[#00291B] py-16 text-white sm:py-24">
      {/* Subtle warm ambient depth glow */}
      <div
        className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-[#E8C478]/[0.07] blur-3xl"
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-[#A03315]/[0.09] blur-3xl"
        aria-hidden="true"
      />

      <div className="relative mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left 5 Columns: Editorial Manifesto + Framed Farm Photography */}
          <div className="space-y-6 lg:col-span-5">
            <div className="space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#E8C478]">
                The Organic HILLS™ Standard
              </p>
              <h2 className="font-display text-3xl font-medium italic leading-[1.12] tracking-tight text-white sm:text-4xl lg:text-[42px]">
                Why Families Trust Our Farm Every Morning
              </h2>
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/15 bg-[#002618] shadow-2xl">
              <div className="relative aspect-[16/10] w-full overflow-hidden">
                <img
                  src={resolvePublicAsset('/images/farm-purity-story.jpg')}
                  alt="Organic HILLS pure Gir cow A2 milk, golden bilona ghee, and fresh organic harvest"
                  className="h-full w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-[#002618]/90 to-transparent" />
              </div>
              <div className="grid grid-cols-3 divide-x divide-white/10 border-t border-white/10 px-2 py-3 text-center">
                <div className="px-2">
                  <p className="font-display text-base font-semibold text-[#E8C478] sm:text-lg">
                    100% A2
                  </p>
                  <p className="text-[10px] font-medium text-emerald-100/85">Pure Gir Herd</p>
                </div>
                <div className="px-2">
                  <p className="font-display text-base font-semibold text-[#E8C478] sm:text-lg">
                    4°C
                  </p>
                  <p className="text-[10px] font-medium text-emerald-100/85">Farm Cold Chain</p>
                </div>
                <div className="px-2">
                  <p className="font-display text-base font-semibold text-[#E8C478] sm:text-lg">
                    Zero
                  </p>
                  <p className="text-[10px] font-medium text-emerald-100/85">Additives</p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/about"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#E8C478] px-6 py-2.5 text-xs font-bold text-[#003321] shadow-md transition hover:bg-white sm:text-sm"
              >
                Explore Our Farm Story
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/milk-plan"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-white/25 bg-white/[0.06] px-5 py-2.5 text-xs font-bold text-white backdrop-blur-sm transition hover:border-white/60 hover:bg-white/15 sm:text-sm"
              >
                Start Daily Milk Plan
              </Link>
            </div>
          </div>

          {/* Right 7 Columns: 2×2 High-Craft Deep-Glass Trust Pillars */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:col-span-7">
            {pillars.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <div
                  key={pillar.title}
                  className="group flex flex-col justify-between rounded-2xl border border-white/12 bg-white/[0.06] p-6 backdrop-blur-sm transition duration-300 hover:-translate-y-1 hover:border-[#E8C478]/50 hover:bg-white/[0.1] hover:shadow-[0_18px_40px_-14px_rgba(0,0,0,0.4)] sm:p-7"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-[#E8C478]/35 bg-[#E8C478]/12 text-[#E8C478] transition duration-300 group-hover:bg-[#E8C478] group-hover:text-[#003321]">
                        <Icon className="h-5 w-5 stroke-[1.8]" />
                      </div>
                      <span className="font-display text-2xl font-normal italic text-[#E8C478]/80">
                        {pillar.num}
                      </span>
                    </div>
                    <h3 className="mt-5 font-display text-xl font-medium leading-snug text-white">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 text-[13px] leading-relaxed text-emerald-50/90">
                      {pillar.body}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center gap-2 border-t border-white/10 pt-3.5 text-xs font-semibold text-[#E8C478]">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    <span>{pillar.proof}</span>
                  </div>
                </div>
              );
            })}
          </div>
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

  const bilonaSteps = [
    { step: '01', label: 'Whole A2 Curd', note: 'Slow-cultured overnight' },
    { step: '02', label: 'Wooden Bilona', note: 'Hand-churned at dawn' },
    { step: '03', label: 'Golden Simmer', note: 'Small-batch granular ghee' },
  ];

  return (
    <section className="w-full bg-[#F6EDE4] py-16 sm:py-20">
      <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-12">
        {/* Left Story + Craft Steps + Product Highlights */}
        <div className="space-y-6 lg:col-span-6">
          <div className="space-y-3">
            <span className="oh-eyebrow">
              <Sparkles className="h-3.5 w-3.5" />
              Vedic Bilona Heritage
            </span>
            <h2 className="oh-editorial-heading text-3xl leading-[1.15] sm:text-[42px]">
              The Organic HILLS™ A2 Ghee &amp; Dairy Collection
            </h2>
          </div>

          {/* 3-Step Artisanal Process Strip */}
          <div className="grid grid-cols-3 gap-2.5 rounded-2xl border border-[#E6D5C3] bg-white/75 p-3.5 backdrop-blur-sm">
            {bilonaSteps.map((s) => (
              <div key={s.step} className="space-y-0.5 border-r border-[#EAE0D3] pr-2 last:border-r-0 last:pr-0">
                <span className="font-display text-xs font-bold italic text-[#A03315]">{s.step}</span>
                <p className="text-xs font-bold text-[#00422B]">{s.label}</p>
                <p className="text-[10px] leading-snug text-[#3F3A35]">{s.note}</p>
              </div>
            ))}
          </div>

          {/* Refined Product Highlight Cards */}
          {visiblePair.length > 0 ? (
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {visiblePair.map((prod) => {
                const imgSrc = resolveProductDisplayImage(prod);
                const qty = cart[prod.id] ?? 0;
                return (
                  <div
                    key={prod.id}
                    className="group flex items-center gap-3.5 rounded-2xl border border-[#E6D5C3] bg-white p-3.5 shadow-soft transition hover:border-[#A03315]/50 hover:shadow-elevated"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenDetail(prod)}
                      className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-[#F2EBE1]"
                    >
                      <img
                        src={imgSrc}
                        alt={prod.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                    </button>
                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(prod)}
                        className="block w-full truncate text-left font-display text-[15px] font-medium text-[#00422B] hover:text-[#A03315]"
                      >
                        {prod.name}
                      </button>
                      <div className="mt-0.5 flex items-baseline gap-1.5">
                        <span className="text-sm font-extrabold tabular-nums text-[#161514]">
                          {prod.priceFormatted}
                        </span>
                        <span className="text-[10px] font-medium text-[#4A443E]">{prod.unitLabel}</span>
                      </div>
                      <button
                        type="button"
                        disabled={prod.stockQty <= 0}
                        onClick={() => onAddToCart(prod)}
                        className="mt-2.5 inline-flex items-center gap-1 rounded-full bg-[#FAF7F1] px-3 py-1 text-[11px] font-bold text-[#A03315] ring-1 ring-[#A03315]/30 transition hover:bg-[#A03315] hover:text-white disabled:opacity-40"
                      >
                        {prod.stockQty <= 0
                          ? 'Restocking'
                          : qty > 0
                            ? `In Cart (${qty}) · +1`
                            : '+ Add to Cart'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}

          {/* Progress Bar + Carousel Controls + CTA */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-1 items-center gap-3">
              <div className="h-1 flex-1 overflow-hidden rounded-full bg-[#DFCEBC]">
                <div
                  className="h-full rounded-full bg-[#A03315] transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              {featured.length > 2 ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i - 1 + safeCount) % safeCount)}
                    aria-label="Previous dairy highlight"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D8C4AF] bg-white text-[#00422B] transition hover:border-[#A03315] hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => (i + 1) % safeCount)}
                    aria-label="Next dairy highlight"
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[#D8C4AF] bg-white text-[#00422B] transition hover:border-[#A03315] hover:bg-[#A03315] hover:text-white"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>

            <Link
              href="/shop?category=DAIRY"
              className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-soft"
            >
              Explore All A2 Dairy
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* Right Framed Editorial Heritage Illustration */}
        <div className="lg:col-span-6">
          <div className="relative overflow-hidden rounded-3xl border border-[#E0CEBC] bg-white p-2.5 shadow-elevated">
            <div className="relative overflow-hidden rounded-[20px]">
              <img
                src={resolvePublicAsset('/images/bilona-story-illustration.jpg')}
                alt="Traditional Indian wooden bilona churning A2 Gir cow curd in an earthen matka"
                className="aspect-[4/3] w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#1A130D]/60 via-transparent to-transparent" />
              <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/25 bg-[#00422B]/85 px-4 py-3 text-white backdrop-blur-md">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#E8C478]">
                    || सर्वे संतु निरामया ||
                  </p>
                  <p className="text-xs font-semibold text-white/95">
                    30+ Litres of Whole Gir A2 Milk → 1 Litre Pure Bilona Ghee
                  </p>
                </div>
                <span className="rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold text-[#F6EDE4]">
                  Small Batch
                </span>
              </div>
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
        className="inline-flex items-center gap-6 px-4 font-display text-base font-medium italic tracking-wide text-white/95 sm:text-xl"
      >
        <span>{text}</span>
        <span className="h-1.5 w-1.5 rounded-full bg-[#E8C478]" aria-hidden="true" />
      </span>
    ));

  return (
    <section
      className="w-full overflow-hidden border-y border-white/10 bg-[#00422B] py-4"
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
  const ritualSteps = [
    { num: '01', label: 'Choose Daily Pack', detail: 'Pick 500 ml, 1 L, or family pouches' },
    { num: '02', label: `Edit Before ${cutoffLabel}`, detail: 'Pause trips or add litres in 1 tap' },
    { num: '03', label: '5:30 AM Doorstep Drop', detail: 'Chilled drop + transparent monthly bill' },
  ];

  return (
    <section id="milk-pouches" className="w-full bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] shadow-elevated">
          <div className="lg:grid lg:grid-cols-12">
            {/* Left Full-Bleed Dawn Photography with Floating Verification Pill */}
            <div className="relative lg:col-span-6">
              <img
                src={resolvePublicAsset('/images/milk-doorstep-delivery.jpg')}
                alt="Fresh Organic HILLS Gir cow A2 milk delivered at sunrise"
                className="h-full min-h-[300px] w-full object-cover"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#002819]/75 via-transparent to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/20 bg-[#00422B]/88 px-4 py-3 text-white backdrop-blur-md">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-[#E8C478]">
                    <Sunrise className="h-4 w-4" />
                  </span>
                  <div className="leading-tight">
                    <p className="text-xs font-bold text-white">5:30 AM – 7:30 AM Quiet Drop</p>
                    <p className="text-[11px] text-emerald-100/85">
                      Rapid-chilled to 4°C at our Gir farm within 2 hours of milking
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Right Editorial Subscription Panel */}
            <div className="flex flex-col justify-center space-y-6 p-6 sm:p-10 lg:col-span-6">
              <div className="space-y-2.5">
                <span className="oh-eyebrow">
                  <Droplets className="h-3.5 w-3.5 text-[#056340]" />
                  Daily Morning Subscription
                </span>
                <h2 className="oh-editorial-heading text-3xl leading-[1.15] sm:text-4xl">
                  Farm-Fresh Gir Cow A2 Milk, Tailored to Your Calendar
                </h2>
              </div>

              {/* Clean Lucide Check Grid */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {[
                  '100% Pure Indigenous A2 Milk',
                  'Rapid-Chilled Within 2 Hours',
                  `Flexible Pause Before ${cutoffLabel}`,
                  'Zero Delivery Fee on Daily Milk',
                ].map((point) => (
                  <div
                    key={point}
                    className="flex items-center gap-2 text-xs font-semibold text-[#00422B]"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#056340]" />
                    <span>{point}</span>
                  </div>
                ))}
              </div>

              {/* Interactive Live Milk Pouch Rate Cards */}
              {milkPouches.length > 0 ? (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {milkPouches.slice(0, 4).map((pouch) => {
                    const litres = pouch.volumeMl / 1000;
                    const perLitreMinor =
                      litres > 0 ? Math.round(pouch.priceMinor / litres) : pouch.priceMinor;
                    return (
                      <Link
                        key={pouch.id}
                        href="/milk-plan"
                        className="group flex items-center justify-between rounded-2xl border border-[#EAE0D3] bg-white px-4 py-3 shadow-sm transition hover:border-[#056340] hover:shadow-soft"
                      >
                        <div>
                          <p className="text-xs font-bold text-[#00422B] group-hover:text-[#A03315]">
                            {pouch.name}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#3F3A35]">
                            {litres.toFixed(1).replace(/\.0$/, '')} L ·{' '}
                            {formatInrFromMinor(perLitreMinor)}/L
                          </p>
                        </div>
                        <span className="text-base font-extrabold tabular-nums text-[#A03315]">
                          {pouch.priceFormatted}
                        </span>
                      </Link>
                    );
                  })}
                </div>
              ) : null}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/milk-plan"
                  className="btn-terra inline-flex min-h-[46px] items-center gap-2 rounded-full px-7 py-2.5 text-sm font-bold shadow-soft"
                >
                  <CalendarDays className="h-4 w-4" />
                  Configure Daily Plan
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <a
                  href="#prepaid-packs"
                  className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-[#056340]/40 bg-white px-5 py-2.5 text-sm font-bold text-[#056340] transition hover:border-[#056340] hover:bg-[#056340] hover:text-white"
                >
                  View Saver Packs
                </a>
              </div>
            </div>
          </div>

          {/* Integrated 3-Step Morning Ritual Strip */}
          <div className="grid grid-cols-1 divide-y divide-[#EAE0D3] border-t border-[#EAE0D3] bg-white/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {ritualSteps.map((step) => (
              <div key={step.num} className="flex items-center gap-3.5 px-6 py-4">
                <span className="font-display text-2xl font-light italic text-[#A03315]">
                  {step.num}
                </span>
                <div className="leading-snug">
                  <p className="text-xs font-bold text-[#00422B]">{step.label}</p>
                  <p className="text-[11px] text-[#3F3A35]">{step.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ImpactProofNumbersStrip({
  cutoffLabel,
  cutoffHourIst,
  cutoffMinuteIst,
  liveStats,
  fallbackProductCount = 0,
  loading = false,
}: {
  cutoffLabel: string;
  cutoffHourIst?: number;
  cutoffMinuteIst?: number;
  liveStats?: PublicStoreLiveStats | null;
  fallbackProductCount?: number;
  loading?: boolean;
}) {
  const formattedCutoff = formatCutoffTime12h(
    { cutoffHourIst, cutoffMinuteIst, cutoffLabel },
    false,
  );
  const fmtInt = (val: number) => val.toLocaleString('en-IN');

  const households = liveStats ? liveStats.activeHouseholds : null;
  const deliveryZones = liveStats ? liveStats.serviceableAreas : null;
  const pincodes = liveStats ? liveStats.serviceablePincodes : null;
  const activeProducts = liveStats ? liveStats.activeProducts : fallbackProductCount;
  const completedDeliveries = liveStats ? liveStats.completedDeliveries : null;
  const partners = liveStats ? liveStats.activeDeliveryPartners : null;
  const reviewsCount = liveStats ? liveStats.approvedReviewsCount : 0;
  const avgRating = liveStats ? liveStats.averageRating : 0;

  const fifthMetric =
    completedDeliveries !== null && completedDeliveries > 0
      ? {
          icon: Truck,
          value: fmtInt(completedDeliveries),
          label: completedDeliveries === 1 ? 'Delivery Completed' : 'Deliveries Completed',
        }
      : reviewsCount > 0
        ? {
            icon: Star,
            value: `${avgRating.toFixed(1)} ★`,
            label: `${fmtInt(reviewsCount)} Verified ${reviewsCount === 1 ? 'Review' : 'Reviews'}`,
          }
        : {
            icon: Truck,
            value: partners !== null ? fmtInt(partners) : '—',
            label: partners === 1 ? 'Delivery Partner' : 'Delivery Partners',
          };

  const thirdMetric =
    pincodes !== null && pincodes > 0
      ? {
          icon: Compass,
          value: fmtInt(pincodes),
          label: pincodes === 1 ? 'Serviceable Pincode' : 'Serviceable Pincodes',
        }
      : {
          icon: Truck,
          value: partners !== null ? fmtInt(partners) : '—',
          label: partners === 1 ? 'Delivery Partner' : 'Delivery Partners',
        };

  const stats = [
    {
      icon: Users,
      value: households !== null ? fmtInt(households) : '—',
      label: households === 1 ? 'Active Household' : 'Active Households',
    },
    {
      icon: MapPin,
      value: deliveryZones !== null ? fmtInt(deliveryZones) : '—',
      label: deliveryZones === 1 ? 'Delivery Area' : 'Delivery Areas',
    },
    thirdMetric,
    {
      icon: Leaf,
      value: fmtInt(activeProducts),
      label: activeProducts === 1 ? 'Fresh Farm Product' : 'Fresh Farm Products',
    },
    fifthMetric,
    {
      icon: Clock,
      value: formattedCutoff,
      label: 'Daily Edit Cutoff',
    },
  ];

  return (
    <section className="w-full bg-white py-6 sm:py-10">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="overflow-hidden rounded-3xl bg-[#00422B] shadow-elevated ring-1 ring-white/10">
          <div className="grid grid-cols-2 divide-x divide-y divide-white/10 sm:grid-cols-3 lg:grid-cols-6 lg:divide-y-0">
            {stats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="flex flex-col items-center justify-center px-4 py-6 text-center transition hover:bg-white/[0.04]"
                >
                  <Icon className="h-4 w-4 text-[#E8C478]/90" />
                  {loading && !liveStats ? (
                    <div className="mt-2.5 h-7 w-16 animate-pulse rounded-lg bg-white/15" />
                  ) : (
                    <p className="mt-2 font-display text-2xl font-medium tabular-nums tracking-tight text-white sm:text-[28px]">
                      {stat.value}
                    </p>
                  )}
                  <p className="mt-1 text-[11px] font-medium leading-snug text-emerald-100/85">
                    {stat.label}
                  </p>
                </div>
              );
            })}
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
    <section className="w-full border-t border-[#EFE7DC] bg-white py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="space-y-2">
          <span className="oh-eyebrow">
            <ShoppingBasket className="h-3.5 w-3.5" />
            Curate Your Morning Box
          </span>
          <h2 className="oh-editorial-heading text-3xl sm:text-4xl">
            Build Your Custom Farm Basket
          </h2>
        </div>

        {/* Split-Column Harvest Basket Studio */}
        <div className="mt-9 grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left: Clean Selectable Farm Product Grid */}
          <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:col-span-7">
            {available.slice(0, 6).map((prod) => {
              const imgSrc = resolveProductDisplayImage(prod);
              const pickedCount = slots.filter((s) => s?.id === prod.id).length;
              return (
                <div
                  key={prod.id}
                  className={`group flex flex-col justify-between overflow-hidden rounded-2xl border bg-white p-3 transition duration-200 ${
                    pickedCount > 0
                      ? 'border-[#056340] shadow-soft ring-1 ring-[#056340]/15'
                      : 'border-[#EAE0D3] hover:border-[#C9B39B] hover:shadow-soft'
                  }`}
                >
                  <div>
                    <div className="relative aspect-[4/3.2] w-full overflow-hidden rounded-xl bg-[#F2EBE1]">
                      <img
                        src={imgSrc}
                        alt={prod.name}
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-105"
                      />
                      {pickedCount > 0 ? (
                        <span className="absolute right-2 top-2 inline-flex h-6 min-w-[24px] items-center justify-center rounded-full bg-[#00422B] px-1.5 text-[10px] font-bold text-white shadow">
                          ×{pickedCount}
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-2.5 line-clamp-1 font-display text-[15px] font-medium text-[#00422B]">
                      {prod.name}
                    </p>
                    <div className="mt-0.5 flex items-baseline justify-between gap-1">
                      <span className="text-sm font-extrabold tabular-nums text-[#161514]">
                        {prod.priceFormatted}
                      </span>
                      <span className="truncate text-[10px] font-medium text-[#4A443E]">
                        {prod.unitLabel}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handlePickProduct(prod)}
                    className={`mt-3 inline-flex w-full items-center justify-center gap-1 rounded-xl py-2 text-[11px] font-bold transition ${
                      pickedCount > 0
                        ? 'bg-[#E7F4EE] text-[#056340] hover:bg-[#056340] hover:text-white'
                        : 'btn-terra'
                    }`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {pickedCount > 0 ? 'Add Another' : 'Add to Box'}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Right: Sticky Editorial Basket Summary Card */}
          <div className="rounded-3xl border border-[#EAE0D3] bg-[#FAF7F1] p-6 shadow-elevated lg:sticky lg:top-24 lg:col-span-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-[#A03315]">
                  Custom Harvest Box
                </p>
                <h3 className="oh-editorial-heading mt-0.5 text-2xl">Your Farm Basket</h3>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-[#00422B] ring-1 ring-[#EAE0D3]">
                <Check className="h-3.5 w-3.5 text-[#056340]" />
                {summary.itemCount} / {summary.maxSlots}
              </span>
            </div>

            <p className="mt-1.5 text-xs text-[#3F3A35]">
              {summary.itemCount === 0
                ? 'Select any fresh products on the left to build your 3-item farm box.'
                : summary.isComplete
                  ? 'All 3 slots filled — your harvest basket is ready to add to cart.'
                  : `${summary.itemCount} of ${summary.maxSlots} items selected — add ${summary.maxSlots - summary.itemCount} more or checkout now.`}
            </p>

            {/* Sleek Progress Meter */}
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-[#E6DDD2]">
              <div
                className="h-full rounded-full bg-[#056340] transition-all duration-300"
                style={{ width: `${summary.itemCount === 0 ? 4 : summary.fillPercent}%` }}
              />
            </div>

            {/* 3 Clean Numbered Slot Rows */}
            <div className="mt-5 space-y-2.5">
              {slots.map((item, idx) => {
                if (!item) {
                  return (
                    <div
                      key={`slot-empty-${idx}`}
                      className="flex min-h-[68px] items-center gap-3 rounded-2xl border border-dashed border-[#D6C6B4] bg-white/60 px-4 py-2.5"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F6EDE4] font-display text-xs font-bold italic text-[#A03315]">
                        0{idx + 1}
                      </span>
                      <p className="text-xs font-medium text-[#4A443E]">
                        Empty slot — pick a farm product
                      </p>
                    </div>
                  );
                }
                const imgSrc = resolveProductDisplayImage(item);
                return (
                  <div
                    key={`slot-filled-${idx}-${item.id}`}
                    className="flex items-center gap-3 rounded-2xl border border-[#EAE0D3] bg-white p-2.5 shadow-sm"
                  >
                    <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#F2EBE1]">
                      <img src={imgSrc} alt={item.name} className="h-full w-full object-cover" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#161514]">{item.name}</p>
                      <p className="text-[11px] text-[#3F3A35]">
                        {item.unitLabel} ·{' '}
                        <strong className="tabular-nums text-[#056340]">
                          {item.priceFormatted}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(idx)}
                      aria-label={`Remove ${item.name} from basket slot ${idx + 1}`}
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FAF7F1] text-[#3F3A35] transition hover:bg-[#A03315] hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Summary Total & Full-Width CTA */}
            <div className="mt-5 space-y-3 border-t border-[#EAE0D3] pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#3F3A35]">
                  Basket Total
                </span>
                <div className="flex items-center gap-2">
                  {summary.savingsMinor > 0 ? (
                    <span className="rounded-full bg-[#E7F4EE] px-2.5 py-0.5 text-[10px] font-bold text-[#056340]">
                      Save {formatInrFromMinor(summary.savingsMinor)}
                    </span>
                  ) : null}
                  <span className="text-2xl font-extrabold tabular-nums text-[#161514]">
                    {formatInrFromMinor(summary.totalMinor)}
                  </span>
                </div>
              </div>

              {addedBanner ? (
                <div className="flex items-center justify-center gap-1.5 rounded-xl bg-[#E7F4EE] px-3 py-2 text-xs font-bold text-[#00422B]">
                  <Check className="h-3.5 w-3.5 text-[#056340]" />
                  Basket items added to your cart!
                </div>
              ) : null}

              <button
                type="button"
                disabled={summary.itemCount === 0}
                onClick={handleAddBundle}
                className="btn-terra inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-bold shadow-soft disabled:cursor-not-allowed disabled:opacity-45"
              >
                <ShoppingBasket className="h-4 w-4" />
                Add Basket to Cart ({summary.itemCount})
              </button>
            </div>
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
  const activeIdx = stories.length > 0 ? idx % stories.length : 0;

  useEffect(() => {
    if (stories.length <= 1) return;
    const timer = window.setTimeout(() => {
      setIdx((prev) => (prev + 1) % stories.length);
    }, 6200);
    return () => window.clearTimeout(timer);
  }, [stories.length, activeIdx]);

  const current = stories[activeIdx] ?? FALLBACK_VOICES[0];
  if (!current) return null;

  return (
    <section className="w-full border-t border-[#EFE7DC] bg-[#FAF7F1] py-14 sm:py-20">
      <div className="mx-auto max-w-[1380px] px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <span className="oh-eyebrow">Household Stories</span>
          <h2 className="oh-editorial-heading mt-2 text-3xl sm:text-4xl">
            The Voices of Organic HILLS™
          </h2>
        </div>

        <div className="mt-9 overflow-hidden rounded-3xl border border-[#EAE0D3] bg-white shadow-elevated lg:grid lg:grid-cols-12">
          <div className="relative lg:col-span-5">
            <img
              src={current.photoUrl}
              alt={current.author}
              className="h-full min-h-[260px] max-h-[400px] w-full object-cover transition-all duration-500"
            />
          </div>

          <div className="relative flex flex-col justify-between p-7 sm:p-10 lg:col-span-7 lg:p-12">
            <Quote
              className="pointer-events-none absolute right-8 top-8 h-14 w-14 text-[#F2E7DA]"
              aria-hidden="true"
            />

            <div className="relative space-y-5">
              <div className="flex items-center gap-1 text-[#D49A2A]">
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    className={`h-4 w-4 ${star <= current.rating ? 'fill-current' : 'opacity-25'}`}
                  />
                ))}
              </div>
              <blockquote className="font-display text-xl font-normal italic leading-relaxed text-[#00422B] sm:text-[26px]">
                &ldquo;{current.quote}&rdquo;
              </blockquote>
            </div>

            <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-[#EFE7DC] pt-5">
              <div>
                <p className="text-sm font-bold text-[#161514]">{current.author}</p>
                <p className="text-xs font-medium text-[#3F3A35]">{current.subtitle}</p>
              </div>

              {stories.length > 1 ? (
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1.5">
                    {stories.map((story, sIdx) => (
                      <button
                        key={story.id}
                        type="button"
                        onClick={() => setIdx(sIdx)}
                        aria-label={`Read story by ${story.author}`}
                        className={`h-1.5 rounded-full transition-all ${
                          sIdx === activeIdx
                            ? 'w-6 bg-[#056340]'
                            : 'w-1.5 bg-[#D8C8B8] hover:bg-[#A03315]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIdx((p) => (p - 1 + stories.length) % stories.length)}
                      aria-label="Previous customer story"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#A03315] hover:bg-[#A03315] hover:text-white"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setIdx((p) => (p + 1) % stories.length)}
                      aria-label="Next customer story"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-[#E6DDD2] bg-white text-[#00422B] transition hover:border-[#A03315] hover:bg-[#A03315] hover:text-white"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
