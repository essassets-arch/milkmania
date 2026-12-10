'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Heart,
  Leaf,
  MessageSquarePlus,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Star,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { formatInrFromMinor, STORE_TRANSLATIONS, type StoreLocale } from '@milkmania/shared';
import { resolveStoreMediaUrl } from '@/lib/env';
import { resolveProductDisplayImage } from '@/lib/storefront-helpers';
import {
  storeApi,
  type PrepaidPackOfferPublic,
  type PublicCatalogProduct,
  type PublicReviewItem,
  type PublicReviewSummary,
  type StoreUser,
} from '@/lib/store-api';

export function PrepaidSaverPacksSection({
  packs,
  user,
  locale,
  onRequireAuth,
  onPurchased,
}: {
  packs: PrepaidPackOfferPublic[];
  user: StoreUser | null;
  locale: StoreLocale;
  onRequireAuth: () => void;
  onPurchased: (msg: string, newBalanceMinor: number) => void;
}) {
  const t = STORE_TRANSLATIONS[locale];
  const [buyingId, setBuyingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (packs.length === 0) return null;

  const handleBuy = async (pack: PrepaidPackOfferPublic) => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setBuyingId(pack.id);
    setErrorMsg(null);
    try {
      const res = await storeApi.purchasePrepaidPack(pack.id);
      onPurchased(
        `🎉 ${pack.title} activated! ${res.creditedValueFormatted} credited to your wallet (You saved ${res.savingsFormatted}!).`,
        res.newBalanceMinor,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not activate prepaid pack.');
    } finally {
      setBuyingId(null);
    }
  };

  return (
    <section id="prepaid-packs" className="space-y-6">
      <div className="mx-auto max-w-2xl text-center">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FDF2EE] px-3.5 py-1 text-[11px] font-bold uppercase tracking-wider text-[#A03315]">
          <Sparkles className="h-3.5 w-3.5" />
          Smart Family Savings
        </span>
        <h2 className="oh-editorial-heading mt-2 text-3xl sm:text-4xl">{t.prepaidPacksTitle}</h2>
        <p className="mt-1.5 text-xs text-[#727373] sm:text-sm">{t.prepaidPacksSub}</p>
      </div>

      {errorMsg ? (
        <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-hills-danger">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
        {packs.map((pack, idx) => {
          const isFeatured = idx === 0;
          return (
            <div
              key={pack.id}
              className={`relative flex flex-col justify-between overflow-hidden rounded-3xl border p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-elevated sm:p-7 ${
                isFeatured
                  ? 'border-[#00422B] bg-gradient-to-br from-[#00422B] via-[#056340] to-[#00422B] text-white shadow-elevated'
                  : 'border-[#A03315]/60 bg-white text-[#101010] shadow-soft'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                        isFeatured
                          ? 'bg-[#FFF0E0] text-[#A03315]'
                          : 'bg-[#E7F4EE] text-[#056340]'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {pack.badgeText || (isFeatured ? 'Most Popular' : 'Family Saver')}
                    </span>
                    <h3
                      className={`mt-3 font-display text-2xl font-medium italic sm:text-3xl ${
                        isFeatured ? 'text-white' : 'text-[#056340]'
                      }`}
                    >
                      {pack.title}
                    </h3>
                    {pack.subtitle ? (
                      <p
                        className={`mt-1 text-xs leading-relaxed ${
                          isFeatured ? 'text-emerald-100/90' : 'text-[#727373]'
                        }`}
                      >
                        {pack.subtitle}
                      </p>
                    ) : null}
                  </div>

                  {pack.savingsMinor > 0 ? (
                    <div
                      className={`shrink-0 rounded-2xl px-3.5 py-2 text-center shadow-sm ${
                        isFeatured
                          ? 'bg-white/15 text-[#FFF0E0] ring-1 ring-white/25'
                          : 'bg-[#A03315] text-white'
                      }`}
                    >
                      <p className="text-[9px] font-extrabold uppercase tracking-wider opacity-90">
                        {t.saveLabel}
                      </p>
                      <p className="text-base font-black tabular-nums">{pack.savingsFormatted}</p>
                    </div>
                  ) : null}
                </div>

                <div
                  className={`mt-5 grid grid-cols-3 gap-2 rounded-2xl p-3.5 text-center ${
                    isFeatured
                      ? 'border border-white/15 bg-white/10 backdrop-blur-sm'
                      : 'border border-[#E8D9C6] bg-[#FFFFF0]'
                  }`}
                >
                  <div>
                    <p
                      className={`text-[10px] font-semibold uppercase ${
                        isFeatured ? 'text-emerald-100/80' : 'text-[#727373]'
                      }`}
                    >
                      Milk Included
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {pack.litresIncluded} Litres
                    </p>
                  </div>
                  <div>
                    <p
                      className={`text-[10px] font-semibold uppercase ${
                        isFeatured ? 'text-emerald-100/80' : 'text-[#727373]'
                      }`}
                    >
                      Effective Rate
                    </p>
                    <p
                      className={`mt-0.5 text-sm font-extrabold tabular-nums ${
                        isFeatured ? 'text-[#FFF0E0]' : 'text-[#056340]'
                      }`}
                    >
                      {pack.effectiveUnitPriceFormatted}/L
                    </p>
                  </div>
                  <div>
                    <p
                      className={`text-[10px] font-semibold uppercase ${
                        isFeatured ? 'text-emerald-100/80' : 'text-[#727373]'
                      }`}
                    >
                      Wallet Credit
                    </p>
                    <p className="mt-0.5 text-sm font-extrabold tabular-nums">
                      {pack.regularPriceFormatted}
                    </p>
                  </div>
                </div>
              </div>

              <div
                className={`mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4 ${
                  isFeatured ? 'border-white/15' : 'border-[#E8D9C6]'
                }`}
              >
                <div>
                  <div className="flex items-baseline gap-2">
                    <span className="text-2xl font-black tabular-nums">
                      {pack.offerPriceFormatted}
                    </span>
                    {pack.savingsMinor > 0 ? (
                      <span
                        className={`text-sm font-semibold line-through tabular-nums ${
                          isFeatured ? 'text-emerald-100/60' : 'text-[#727373]'
                        }`}
                      >
                        {pack.regularPriceFormatted}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`text-[11px] font-medium ${
                      isFeatured ? 'text-emerald-100' : 'text-[#056340]'
                    }`}
                  >
                    Instant {pack.regularPriceFormatted} wallet value · Valid {pack.validityDays}{' '}
                    days
                  </p>
                </div>

                <button
                  type="button"
                  disabled={buyingId === pack.id}
                  onClick={() => void handleBuy(pack)}
                  className={`inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-extrabold shadow-soft transition disabled:opacity-60 sm:text-sm ${
                    isFeatured
                      ? 'bg-[#FFF0E0] text-[#A03315] hover:bg-white'
                      : 'btn-terra'
                  }`}
                >
                  <Wallet className="h-4 w-4" />
                  {buyingId === pack.id ? 'Activating...' : t.buyPack}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function ProductDetailModal({
  product,
  wishlisted,
  cartQty = 0,
  freeDeliveryThresholdMinor = 50000,
  onToggleWishlist,
  onAddToCart,
  onAdjustCart,
  onClose,
}: {
  product: PublicCatalogProduct | null;
  wishlisted: boolean;
  cartQty?: number;
  freeDeliveryThresholdMinor?: number;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: PublicCatalogProduct) => void;
  onAdjustCart?: (productId: string, delta: number) => void;
  onClose: () => void;
}) {
  const [notifyPhone, setNotifyPhone] = useState('');
  const [notifyDone, setNotifyDone] = useState(false);
  const [openAccordion, setOpenAccordion] = useState<'DESC' | 'PURITY' | 'DELIVERY'>('DESC');
  const [productReviews, setProductReviews] = useState<PublicReviewItem[]>([]);
  const [productReviewSummary, setProductReviewSummary] = useState<PublicReviewSummary | null>(
    null,
  );

  useEffect(() => {
    setNotifyDone(false);
    setOpenAccordion('DESC');
    if (!product?.id) {
      setProductReviews([]);
      setProductReviewSummary(null);
      return;
    }
    let cancelled = false;
    void storeApi
      .getPublicReviews({ productId: product.id, limit: 10 })
      .then((res) => {
        if (cancelled) return;
        setProductReviews(res.items ?? []);
        setProductReviewSummary(res.summary ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        setProductReviews([]);
        setProductReviewSummary(null);
      });
    return () => {
      cancelled = true;
    };
  }, [product?.id]);

  if (!product) return null;

  const imgSrc = resolveProductDisplayImage(product);

  const handleNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (notifyPhone.replace(/\D/g, '').length < 10) return;
    await storeApi.requestBackInStock(product.id, notifyPhone.trim());
    setNotifyDone(true);
  };

  const paymentSummary = product.allowCod
    ? 'Pay online (UPI / Card), from Wallet, or Cash at Doorstep'
    : product.allowPartialCod
      ? `Pay ${Math.round(product.partialCodBps / 100)}% online now and remaining balance in cash on delivery`
      : 'Quick & secure online payment (UPI / Card / Wallet)';

  const accordions: Array<{ id: 'DESC' | 'PURITY' | 'DELIVERY'; title: string; body: string }> = [
    {
      id: 'DESC',
      title: 'Description & Farm Craft',
      body:
        product.description ||
        `Freshly harvested ${product.name} sourced directly from our Organic HILLS™ partner farms with zero middlemen or preservatives.`,
    },
    {
      id: 'PURITY',
      title: 'Purity & Nutrition',
      body:
        product.nutritionInfo ??
        '100% Pure Organic Farm Produce · Lab-Checked Purity · Zero Chemical Preservatives or Adulterants.',
    },
    {
      id: 'DELIVERY',
      title: 'Freshness & Morning Delivery',
      body: `${
        product.shelfLifeDays
          ? `Best enjoyed within ${product.shelfLifeDays} days. `
          : 'Harvested & delivered fresh every morning. '
      }${paymentSummary}. Free delivery on store orders above ${formatInrFromMinor(freeDeliveryThresholdMinor)}.`,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-t-3xl bg-white shadow-elevated sm:rounded-3xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12">
          {/* Left Studio Frame */}
          <div className="relative bg-gradient-to-b from-[#EFE3D4] to-[#E5D3BD] sm:col-span-5">
            {imgSrc ? (
              <img
                src={imgSrc}
                alt={product.name}
                className="aspect-square h-full w-full object-cover sm:aspect-auto"
              />
            ) : (
              <div className="flex aspect-square h-full w-full flex-col items-center justify-center gap-2 p-6 text-center sm:aspect-auto">
                <Leaf className="h-12 w-12 text-[#056340]/60" />
                <p className="oh-editorial-heading text-base">{product.categoryLabel}</p>
              </div>
            )}
            {product.discountPercent && product.discountPercent > 0 ? (
              <span className="absolute left-3.5 top-3.5 rounded-full bg-[#056340] px-3 py-1 text-xs font-extrabold text-white shadow-sm">
                {product.discountPercent}% OFF
              </span>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="absolute right-3.5 top-3.5 rounded-full bg-white/95 p-2 text-[#101010] shadow-sm hover:bg-white sm:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Right Editorial Buy-Box */}
          <div className="flex flex-col justify-between space-y-4 p-5 sm:col-span-7 sm:p-7">
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block rounded-full border border-[#056340]/25 bg-[#FFFFF0] px-2.5 py-0.5 text-[11px] font-bold text-[#056340]">
                    {product.categoryLabel}
                  </span>
                  <h3 className="oh-editorial-heading mt-1.5 text-2xl leading-tight sm:text-3xl">
                    {product.name}
                  </h3>
                  <p className="mt-1 text-[11px] font-semibold tracking-wide text-[#727373]">
                    100% Pure Organic &nbsp;|&nbsp; Farm-Direct &nbsp;|&nbsp; Zero Preservatives
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={wishlisted ? 'Remove from saved' : 'Save for later'}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border transition ${
                      wishlisted
                        ? 'border-red-200 bg-red-50 text-red-600'
                        : 'border-[#E8D9C6] bg-white text-[#727373] hover:text-[#A03315]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close product details"
                    className="hidden h-9 w-9 items-center justify-center rounded-full border border-[#E8D9C6] text-[#101010] hover:bg-[#FFFFF0] sm:inline-flex"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Price & Pack Chip */}
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-2xl font-black tabular-nums text-[#101010]">
                  {product.priceFormatted}
                </span>
                {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
                  <span className="text-sm font-medium tabular-nums text-[#727373] line-through">
                    {product.mrpFormatted}
                  </span>
                ) : null}
                <span className="rounded-full border border-[#056340] bg-[#FFFFF0] px-3 py-0.5 text-xs font-bold text-[#056340]">
                  {product.unitLabel}
                </span>
                <span className="text-xs font-semibold text-[#056340]">
                  {product.stockQty > 0 ? '● In Stock' : 'Currently Sold Out'}
                </span>
              </div>

              {/* Green Triangle Highlights */}
              <div className="grid grid-cols-1 gap-1.5 rounded-2xl bg-[#FFFFF0] p-3.5 text-xs sm:grid-cols-2">
                <p className="flex items-start gap-1.5 font-semibold text-[#101010]">
                  <span className="text-[#056340]">▸</span>
                  <span>Single-origin farm batch</span>
                </p>
                <p className="flex items-start gap-1.5 font-semibold text-[#101010]">
                  <span className="text-[#056340]">▸</span>
                  <span>
                    {product.shelfLifeDays
                      ? `Fresh up to ${product.shelfLifeDays} days`
                      : 'Packed fresh each morning'}
                  </span>
                </p>
                <p className="flex items-start gap-1.5 font-semibold text-[#101010]">
                  <span className="text-[#056340]">▸</span>
                  <span>Free delivery above {formatInrFromMinor(freeDeliveryThresholdMinor)}</span>
                </p>
                <p className="flex items-start gap-1.5 font-semibold text-[#101010]">
                  <span className="text-[#056340]">▸</span>
                  <span>Easy replacement guarantee</span>
                </p>
              </div>

              {/* Action Buy-Box */}
              {product.stockQty > 0 ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  {cartQty > 0 && onAdjustCart ? (
                    <div className="flex min-h-[46px] flex-1 items-center justify-between rounded-full border-2 border-[#056340] bg-[#E7F4EE] px-3 py-1.5">
                      <button
                        type="button"
                        onClick={() => onAdjustCart(product.id, -1)}
                        aria-label="Decrease quantity"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-[#056340] shadow-sm"
                      >
                        <Minus className="h-4 w-4" />
                      </button>
                      <span className="text-sm font-extrabold tabular-nums text-[#00422B]">
                        {cartQty} in Basket · {formatInrFromMinor(product.priceMinor * cartQty)}
                      </span>
                      <button
                        type="button"
                        onClick={() => onAdjustCart(product.id, 1)}
                        aria-label="Increase quantity"
                        className="flex h-8 w-8 items-center justify-center rounded-full bg-[#056340] text-white shadow-sm"
                      >
                        <Plus className="h-4 w-4" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onAddToCart(product);
                        onClose();
                      }}
                      className="btn-terra min-h-[46px] flex-1 rounded-full px-6 py-3 text-sm font-bold shadow-soft"
                    >
                      Add To Cart · {product.priceFormatted}
                    </button>
                  )}
                  {product.isSubscriptionEligible ? (
                    <Link
                      href="/milk-plan"
                      onClick={onClose}
                      className="inline-flex min-h-[46px] items-center justify-center gap-1.5 rounded-full bg-[#056340] px-5 py-3 text-xs font-bold text-white shadow-soft transition hover:bg-[#00422B] sm:text-sm"
                    >
                      <Calendar className="h-4 w-4" />
                      Subscribe Daily
                    </Link>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-3.5">
                  <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <Bell className="h-4 w-4" />
                    Fresh batch coming soon — Get a WhatsApp alert!
                  </p>
                  {notifyDone ? (
                    <p className="flex items-center gap-1.5 text-xs font-bold text-[#056340]">
                      <CheckCircle2 className="h-4 w-4" />
                      We&apos;ll message you as soon as {product.name} returns!
                    </p>
                  ) : (
                    <form onSubmit={handleNotify} className="flex gap-2">
                      <input
                        type="tel"
                        required
                        value={notifyPhone}
                        onChange={(e) => setNotifyPhone(e.target.value)}
                        placeholder="Your WhatsApp number"
                        className="flex-1 rounded-full border border-amber-300 bg-white px-3.5 py-2 text-xs"
                      />
                      <button
                        type="submit"
                        className="btn-terra rounded-full px-4 py-2 text-xs font-bold"
                      >
                        Notify Me
                      </button>
                    </form>
                  )}
                </div>
              )}

              {/* Expandable + / - Accordions */}
              <div className="divide-y divide-[#E8D9C6] rounded-2xl border border-[#E8D9C6] bg-white">
                {accordions.map((acc) => {
                  const isOpen = openAccordion === acc.id;
                  return (
                    <div key={acc.id}>
                      <button
                        type="button"
                        onClick={() => setOpenAccordion(acc.id)}
                        className="flex w-full items-center justify-between px-4 py-3 text-left text-xs font-bold text-[#101010] hover:text-[#056340]"
                      >
                        <span>{acc.title}</span>
                        <span className="text-[#056340]">
                          {isOpen ? <Minus className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
                        </span>
                      </button>
                      {isOpen ? (
                        <p className="px-4 pb-3.5 text-xs leading-relaxed text-[#4E4C4A]">
                          {acc.body}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Customer Ratings & Product Reviews */}
              <div className="space-y-2.5 rounded-2xl border border-[#E8D9C6] bg-[#FFFFF0]/60 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    <span className="text-xs font-extrabold text-[#101010]">
                      {productReviewSummary && productReviewSummary.totalCount > 0
                        ? `${productReviewSummary.averageRating.toFixed(1)} · ${productReviewSummary.totalCount} ${productReviewSummary.totalCount === 1 ? 'review' : 'reviews'}`
                        : 'Customer Reviews'}
                    </span>
                  </div>
                  <Link
                    href={`/reviews?productId=${encodeURIComponent(product.id)}&compose=1`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#A03315] hover:underline"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Write a Review
                  </Link>
                </div>

                {productReviews.length > 0 ? (
                  <div className="space-y-2">
                    <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                      {productReviews.map((rev) => {
                        const revMediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                        return (
                          <div
                            key={rev.id}
                            className="space-y-1.5 rounded-xl border border-[#E8D9C6] bg-white px-3 py-2.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-bold text-[#101010]">
                                  {rev.customerName}
                                </span>
                                <span className="shrink-0 rounded-full bg-[#E7F4EE] px-2 py-0.5 text-[9px] font-bold text-[#056340]">
                                  {rev.isVerifiedPurchase ? 'Verified Order' : 'Verified'}
                                </span>
                              </div>
                              <div className="flex shrink-0 items-center gap-0.5">
                                {[1, 2, 3, 4, 5].map((s) => (
                                  <Star
                                    key={s}
                                    className={`h-3 w-3 ${
                                      s <= rev.rating
                                        ? 'fill-amber-400 text-amber-400'
                                        : 'text-stone-300'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                            {rev.comment ? (
                              <p className="text-[11px] leading-relaxed text-[#4E4C4A]">
                                &ldquo;{rev.comment}&rdquo;
                              </p>
                            ) : null}
                            {revMediaSrc && rev.mediaType === 'PHOTO' ? (
                              <img
                                src={revMediaSrc}
                                alt={`Review photo by ${rev.customerName}`}
                                className="max-h-28 w-auto rounded-lg border border-[#E8D9C6] object-cover"
                              />
                            ) : revMediaSrc && rev.mediaType === 'VIDEO' ? (
                              <video
                                src={revMediaSrc}
                                controls
                                playsInline
                                preload="metadata"
                                className="max-h-32 w-full rounded-lg border border-[#E8D9C6] bg-black"
                              />
                            ) : null}
                            {rev.adminReply ? (
                              <div className="rounded-lg border border-[#056340]/20 bg-[#E7F4EE] px-2.5 py-1.5 text-[11px]">
                                <span className="font-bold text-[#00422B]">
                                  Organic HILLS™ Reply:{' '}
                                </span>
                                <span className="text-[#4E4C4A]">{rev.adminReply}</span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <Link
                      href={`/reviews?productId=${encodeURIComponent(product.id)}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[#056340] hover:underline"
                    >
                      View all reviews for this product
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ) : (
                  <p className="text-[11px] text-[#727373]">
                    Tried {product.name}? Be the first household to share a review.
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 border-t border-[#E8D9C6] pt-3 text-[11px] font-semibold text-[#727373]">
              <ShieldCheck className="h-3.5 w-3.5 text-[#056340]" />
              <span>Pure Gir Farm Quality</span>
              <span>·</span>
              <Truck className="h-3.5 w-3.5 text-[#A03315]" />
              <span>Doorstep Morning Delivery</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CustomerReviewsSection({
  user,
  products = [],
  onSelectProduct,
  onRequireAuth,
}: {
  user: StoreUser | null;
  products?: PublicCatalogProduct[];
  onSelectProduct?: (productId: string) => void;
  onRequireAuth: () => void;
}) {
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [reviewSummary, setReviewSummary] = useState<PublicReviewSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [mediaFilter, setMediaFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO' | 'FIVE_STAR'>('ALL');
  const [composerOpen, setComposerOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [selectedProductId, setSelectedProductId] = useState('');
  const [comment, setComment] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadReviews = async () => {
    try {
      const res = await storeApi.getPublicReviews({ limit: 18 });
      setReviews(res.items ?? []);
      setReviewSummary(res.summary ?? null);
    } catch {
      // Non-blocking public reviews fetch
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReviews();
  }, []);

  const filteredReviews = useMemo(() => {
    if (mediaFilter === 'PHOTO') return reviews.filter((r) => r.mediaType === 'PHOTO');
    if (mediaFilter === 'VIDEO') return reviews.filter((r) => r.mediaType === 'VIDEO');
    if (mediaFilter === 'FIVE_STAR') return reviews.filter((r) => r.rating === 5);
    return reviews;
  }, [reviews, mediaFilter]);

  const totalVerifiedCount = reviewSummary?.totalCount ?? reviews.length;
  const avgRating =
    reviewSummary && reviewSummary.totalCount > 0
      ? reviewSummary.averageRating.toFixed(1)
      : reviews.length > 0
        ? (reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length).toFixed(1)
        : null;

  const handleOpenComposer = () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    setFormMsg(null);
    setFormErr(null);
    setComposerOpen((prev) => !prev);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setFormErr(null);
    setFormMsg(null);
    try {
      const res = await storeApi.submitReview({
        rating,
        comment: comment.trim() || undefined,
        addonProductId: selectedProductId || undefined,
        media: mediaFile,
      });
      setComment('');
      setRating(5);
      setSelectedProductId('');
      setMediaFile(null);
      setComposerOpen(false);
      setFormMsg(
        res.message ||
          'Thank you! Your review has been sent to our team for quick verification.',
      );
      await loadReviews();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Could not submit your review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="customer-reviews" className="space-y-6">
      {/* Refined Editorial Summary Banner */}
      <div className="flex flex-col justify-between gap-5 rounded-3xl border border-[#EAE0D3] bg-white p-6 shadow-soft sm:flex-row sm:items-center sm:p-7">
        <div className="flex flex-wrap items-center gap-5">
          {avgRating ? (
            <div className="flex items-center gap-3.5 rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] px-4 py-3">
              <span className="font-display text-3xl font-semibold tabular-nums text-[#00422B]">
                {avgRating}
              </span>
              <div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="h-3.5 w-3.5 fill-[#D49A2A] text-[#D49A2A]" />
                  ))}
                </div>
                <p className="mt-0.5 text-[11px] font-semibold text-[#3F3A35]">
                  {totalVerifiedCount} verified {totalVerifiedCount === 1 ? 'review' : 'reviews'}
                </p>
              </div>
            </div>
          ) : null}
          <div>
            <span className="oh-eyebrow">Loved Across Neighbourhoods</span>
            <h2 className="oh-editorial-heading mt-1 text-2xl sm:text-3xl">
              Verified Customer Reviews
            </h2>
            <p className="mt-0.5 text-xs text-[#3F3A35] sm:text-sm">
              Honest household feedback, fresh malai photos, and official farm team replies.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/reviews"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#E6DDD2] bg-white px-5 py-2.5 text-xs font-bold text-[#00422B] transition hover:border-[#056340] hover:bg-[#FAF7F1] sm:text-sm"
          >
            View All Reviews
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={handleOpenComposer}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-[#00422B] px-5 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-[#056340] sm:text-sm"
          >
            <MessageSquarePlus className="h-4 w-4" />
            {composerOpen ? 'Close Form' : 'Write a Review'}
          </button>
        </div>
      </div>

      {/* Filter Pills Row */}
      {reviews.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'ALL', label: `All Reviews (${reviews.length})` },
              { id: 'FIVE_STAR', label: '5 ★ Only' },
              { id: 'PHOTO', label: 'With Photos' },
              { id: 'VIDEO', label: 'With Videos' },
            ] as const
          ).map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => setMediaFilter(chip.id)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                mediaFilter === chip.id
                  ? 'bg-[#056340] text-white'
                  : 'border border-[#E8D9C6] bg-white text-[#4E4C4A] hover:border-[#A03315] hover:text-[#A03315]'
              }`}
            >
              {chip.label}
            </button>
          ))}
        </div>
      ) : null}

      {formMsg ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#056340]/30 bg-[#E7F4EE] px-4 py-3 text-xs font-semibold text-[#00422B]">
          <span>{formMsg}</span>
          <Link href="/reviews?tab=my" className="font-bold text-[#056340] underline">
            Track in My Reviews →
          </Link>
        </div>
      ) : null}

      {composerOpen ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-4 rounded-3xl border border-[#A03315]/45 bg-white p-5 shadow-soft sm:p-6 animate-fade-up"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="oh-editorial-heading text-xl">Share Your Morning Experience</p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  onClick={() => setRating(star)}
                  className="p-0.5 transition hover:scale-110"
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-xs font-extrabold text-[#101010]">{rating} / 5</span>
            </div>
          </div>

          {products.length > 0 ? (
            <div>
              <label
                htmlFor="home-review-product"
                className="mb-1 block text-xs font-bold text-[#101010]"
              >
                Which product are you reviewing? (Optional)
              </label>
              <select
                id="home-review-product"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full rounded-xl border border-[#E8D9C6] bg-[#FFFFF0]/60 px-3.5 py-2.5 text-xs font-semibold text-[#101010] focus:border-[#056340] focus:bg-white focus:outline-none sm:text-sm"
              >
                <option value="">Daily Farm Milk &amp; Overall Service</option>
                {products.map((prod) => (
                  <option key={prod.id} value={prod.id}>
                    {prod.name} ({prod.unitLabel})
                  </option>
                ))}
              </select>
            </div>
          ) : null}

          <textarea
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell neighbours about milk freshness, rich malai, timely morning delivery, or desi ghee aroma..."
            className="w-full rounded-xl border border-[#E8D9C6] bg-[#FFFFF0]/60 px-4 py-3 text-sm focus:border-[#056340] focus:bg-white focus:outline-none"
          />

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E8D9C6] bg-[#FFFFF0] px-4 py-2 text-xs font-semibold text-[#101010] hover:border-[#056340]">
              <Camera className="h-4 w-4 text-[#056340]" />
              <span className="max-w-[240px] truncate">
                {mediaFile ? mediaFile.name : 'Attach Photo or Short Video (Optional)'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                onChange={(e) => setMediaFile(e.target.files?.[0] ?? null)}
                className="hidden"
              />
            </label>
            <button
              type="submit"
              disabled={submitting}
              className="btn-terra rounded-full px-6 py-2.5 text-xs font-bold shadow-soft disabled:opacity-60 sm:text-sm"
            >
              {submitting ? 'Sharing Review...' : 'Post Verified Review'}
            </button>
          </div>

          {formErr ? <p className="text-xs font-semibold text-hills-danger">{formErr}</p> : null}
        </form>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-40 animate-pulse rounded-2xl bg-white" />
          ))}
        </div>
      ) : filteredReviews.length === 0 ? (
        <div className="rounded-3xl border border-[#E8D9C6] bg-white p-8 text-center text-sm text-[#727373] shadow-soft">
          {mediaFilter === 'ALL'
            ? 'Be the first family to share your Organic HILLS™ morning delivery story!'
            : 'No reviews match this filter yet. Try switching back to All Reviews.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredReviews.slice(0, 6).map((rev) => {
            const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
            const initial = (rev.customerName || 'O').trim().charAt(0).toUpperCase();
            return (
              <div
                key={rev.id}
                className="flex flex-col justify-between space-y-3 rounded-2xl border border-[#EAE0D3] bg-white p-5 shadow-[0_2px_14px_rgba(35,26,19,0.04)] transition duration-300 hover:-translate-y-0.5 hover:border-[#C9B39B] hover:shadow-elevated"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F6EDE4] font-display text-sm font-bold text-[#A03315]">
                        {initial}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-[#161514]">
                          {rev.customerName}
                        </p>
                        <p className="text-[10px] font-semibold text-[#056340]">
                          Verified Customer
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-3.5 w-3.5 ${
                            idx < rev.rating ? 'fill-[#D49A2A] text-[#D49A2A]' : 'text-stone-300'
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {rev.productName ? (
                    rev.addonProductId && onSelectProduct ? (
                      <button
                        type="button"
                        onClick={() => onSelectProduct(rev.addonProductId!)}
                        className="inline-block rounded-full border border-[#056340]/25 bg-[#FFFFF0] px-2.5 py-0.5 text-[10px] font-semibold text-[#056340] transition hover:bg-[#056340] hover:text-white"
                      >
                        {rev.productName}
                      </button>
                    ) : (
                      <span className="inline-block rounded-full border border-[#E8D9C6] bg-[#FFFFF0] px-2.5 py-0.5 text-[10px] font-semibold text-[#4E4C4A]">
                        {rev.productName}
                      </span>
                    )
                  ) : null}

                  {rev.comment ? (
                    <p className="text-xs leading-relaxed text-[#4E4C4A] sm:text-sm">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                  ) : null}

                  {mediaSrc && rev.mediaType === 'PHOTO' ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(mediaSrc)}
                      className="block w-full overflow-hidden rounded-xl border border-[#E8D9C6] bg-[#FFFFF0]"
                    >
                      <img
                        src={mediaSrc}
                        alt={`Review by ${rev.customerName}`}
                        className="h-40 w-full object-cover transition duration-300 hover:scale-105"
                      />
                    </button>
                  ) : mediaSrc && rev.mediaType === 'VIDEO' ? (
                    <video
                      controls
                      preload="metadata"
                      src={mediaSrc}
                      className="max-h-44 w-full rounded-xl border border-[#E8D9C6] bg-black"
                    />
                  ) : null}

                  {rev.adminReply ? (
                    <div className="rounded-xl border border-[#056340]/25 bg-[#E7F4EE]/70 p-3 text-xs">
                      <p className="font-bold text-[#00422B]">Reply from Organic HILLS™</p>
                      <p className="mt-1 leading-relaxed text-[#4E4C4A]">{rev.adminReply}</p>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-3xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close photo"
              onClick={() => setLightboxUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-black/65 p-2 text-white hover:bg-black/85"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt="Customer review"
              className="max-h-[82vh] w-auto rounded-2xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
