'use client';

import React, { useEffect, useState } from 'react';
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
    <section id="prepaid-packs" className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-gold-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-brown">
            <Sparkles className="h-3.5 w-3.5 text-hills-accent" />
            Smart Family Savings
          </span>
          <h2 className="mt-2 font-display text-2xl font-bold text-hills-text sm:text-3xl">
            {t.prepaidPacksTitle}
          </h2>
          <p className="mt-1 text-xs text-hills-secondary sm:text-sm">{t.prepaidPacksSub}</p>
        </div>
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
              className={`relative flex flex-col justify-between overflow-hidden rounded-4xl border p-6 transition duration-300 hover:-translate-y-0.5 hover:shadow-elevated sm:p-7 ${
                isFeatured
                  ? 'border-hills-forest bg-gradient-to-br from-hills-forest via-emerald-950 to-hills-brown text-white shadow-glass'
                  : 'border-hills-border bg-gradient-to-br from-white via-hills-cream/70 to-hills-gold-soft/60 text-hills-text shadow-soft'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-wider ${
                        isFeatured
                          ? 'bg-amber-400 text-hills-brown'
                          : 'bg-hills-green-soft text-hills-forest'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {pack.badgeText || (isFeatured ? 'Most Popular' : 'Family Saver')}
                    </span>
                    <h3
                      className={`mt-3 font-display text-xl font-bold sm:text-2xl ${
                        isFeatured ? 'text-white' : 'text-hills-text'
                      }`}
                    >
                      {pack.title}
                    </h3>
                    {pack.subtitle ? (
                      <p
                        className={`mt-1 text-xs leading-relaxed ${
                          isFeatured ? 'text-emerald-100/85' : 'text-hills-secondary'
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
                          ? 'bg-white/15 text-amber-200 ring-1 ring-white/25'
                          : 'bg-hills-green text-white'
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
                      : 'border border-hills-border/80 bg-white/90'
                  }`}
                >
                  <div>
                    <p
                      className={`text-[10px] font-semibold uppercase ${
                        isFeatured ? 'text-emerald-200/80' : 'text-hills-muted'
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
                        isFeatured ? 'text-emerald-200/80' : 'text-hills-muted'
                      }`}
                    >
                      Effective Rate
                    </p>
                    <p
                      className={`mt-0.5 text-sm font-extrabold tabular-nums ${
                        isFeatured ? 'text-amber-300' : 'text-hills-green'
                      }`}
                    >
                      {pack.effectiveUnitPriceFormatted}/L
                    </p>
                  </div>
                  <div>
                    <p
                      className={`text-[10px] font-semibold uppercase ${
                        isFeatured ? 'text-emerald-200/80' : 'text-hills-muted'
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
                  isFeatured ? 'border-white/15' : 'border-hills-border'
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
                          isFeatured ? 'text-emerald-200/60' : 'text-hills-muted'
                        }`}
                      >
                        {pack.regularPriceFormatted}
                      </span>
                    ) : null}
                  </div>
                  <p
                    className={`text-[11px] font-medium ${
                      isFeatured ? 'text-emerald-200' : 'text-hills-green'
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
                  className={`inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-extrabold shadow-soft transition disabled:opacity-60 sm:text-sm ${
                    isFeatured
                      ? 'bg-amber-400 text-hills-brown hover:bg-amber-300'
                      : 'bg-hills-green text-white hover:bg-hills-green-hover'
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
  const [productReviews, setProductReviews] = useState<PublicReviewItem[]>([]);
  const [productReviewSummary, setProductReviewSummary] = useState<PublicReviewSummary | null>(
    null,
  );

  useEffect(() => {
    setNotifyDone(false);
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

  const imgSrc = resolveStoreMediaUrl(product.imageUrl);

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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-4xl bg-white shadow-elevated sm:rounded-4xl animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="grid grid-cols-1 sm:grid-cols-12">
          {/* Left Visual Column */}
          <div className="relative bg-hills-cream sm:col-span-5">
            {imgSrc ? (
              <img
                src={imgSrc}
                alt={product.name}
                className="aspect-[4/3] h-full w-full object-cover sm:aspect-auto"
              />
            ) : (
              <div className="flex aspect-[4/3] h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-hills-cream to-hills-green-soft/60 p-6 text-center sm:aspect-auto">
                <Leaf className="h-10 w-10 text-hills-green/60" />
                <p className="font-display text-sm font-bold text-hills-brown">
                  {product.categoryLabel}
                </p>
              </div>
            )}
            {product.discountPercent && product.discountPercent > 0 ? (
              <span className="absolute left-3.5 top-3.5 rounded-full bg-hills-forest px-3 py-1 text-xs font-extrabold text-white shadow-sm">
                {product.discountPercent}% OFF
              </span>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="absolute right-3.5 top-3.5 rounded-full bg-white/90 p-2 text-hills-text shadow-sm hover:bg-white sm:hidden"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Right Editorial Info Column */}
          <div className="flex flex-col justify-between p-5 sm:col-span-7 sm:p-6 space-y-4">
            <div className="space-y-3.5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="inline-block rounded-full bg-hills-green-soft px-2.5 py-0.5 text-[11px] font-bold text-hills-forest">
                    {product.categoryLabel}
                  </span>
                  <h3 className="mt-1.5 font-display text-2xl font-bold leading-tight text-hills-text">
                    {product.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-hills-muted">
                    Pack size: {product.unitLabel}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    aria-label={wishlisted ? 'Remove from saved' : 'Save for later'}
                    className={`rounded-xl border p-2 transition ${
                      wishlisted
                        ? 'border-red-200 bg-red-50 text-red-600'
                        : 'border-hills-border bg-white text-hills-muted hover:bg-hills-subtle'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="Close product details"
                    className="hidden rounded-xl border border-hills-border p-2 text-hills-muted hover:bg-hills-subtle sm:inline-flex"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Price Row */}
              <div className="flex items-baseline gap-2.5">
                <span className="text-2xl font-black text-hills-brown tabular-nums">
                  {product.priceFormatted}
                </span>
                {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
                  <span className="text-sm font-medium text-hills-muted line-through tabular-nums">
                    {product.mrpFormatted}
                  </span>
                ) : null}
                <span className="text-xs font-semibold text-hills-green">
                  {product.stockQty > 0 ? 'In Stock · Fresh Batch' : 'Currently Sold Out'}
                </span>
              </div>

              {product.description ? (
                <p className="text-xs leading-relaxed text-hills-secondary sm:text-sm">
                  {product.description}
                </p>
              ) : null}

              {/* Nutrition & Freshness */}
              <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-hills-border bg-hills-canvas/70 p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-extrabold text-hills-text">Purity &amp; Ingredients</p>
                  <p className="mt-0.5 text-hills-secondary">
                    {product.nutritionInfo ?? '100% Pure Organic Farm Produce · Zero Preservatives'}
                  </p>
                </div>
                <div>
                  <p className="font-extrabold text-hills-text">Freshness Window</p>
                  <p className="mt-0.5 text-hills-secondary">
                    {product.shelfLifeDays
                      ? `Best enjoyed within ${product.shelfLifeDays} days`
                      : 'Harvested & delivered fresh every morning'}
                  </p>
                </div>
              </div>

              {/* Reassurance & Payment Info */}
              <div className="space-y-1.5 rounded-2xl border border-emerald-100 bg-hills-green-soft/50 p-3 text-xs text-hills-forest">
                <p className="flex items-center gap-2 font-semibold">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-hills-green" />
                  <span>{paymentSummary}</span>
                </p>
                <p className="flex items-center gap-2 text-[11px] text-hills-secondary">
                  <Truck className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  <span>
                    Free delivery on daily milk plans &amp; store orders above{' '}
                    {formatInrFromMinor(freeDeliveryThresholdMinor)}
                  </span>
                </p>
              </div>

              {/* Customer Ratings & Product Reviews */}
              <div className="rounded-2xl border border-hills-border bg-white p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-400" />
                    <span className="text-xs font-extrabold text-hills-text">
                      {productReviewSummary && productReviewSummary.totalCount > 0
                        ? `${productReviewSummary.averageRating.toFixed(1)} · ${productReviewSummary.totalCount} ${productReviewSummary.totalCount === 1 ? 'review' : 'reviews'}`
                        : 'Customer Reviews'}
                    </span>
                  </div>
                  <Link
                    href={`/reviews?productId=${encodeURIComponent(product.id)}&compose=1`}
                    onClick={onClose}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-hills-green hover:underline"
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                    Write a Review
                  </Link>
                </div>

                {productReviews.length > 0 ? (
                  <div className="space-y-2.5">
                    <div className="max-h-60 space-y-2.5 overflow-y-auto pr-1">
                      {productReviews.map((rev) => {
                        const revMediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                        return (
                          <div
                            key={rev.id}
                            className="rounded-xl border border-hills-border/80 bg-hills-canvas/60 px-3 py-2.5 text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span className="truncate font-bold text-hills-text">
                                  {rev.customerName}
                                </span>
                                <span className="shrink-0 rounded-full bg-hills-green-soft px-2 py-0.5 text-[9px] font-bold text-hills-forest">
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
                              <p className="text-[11px] leading-relaxed text-hills-secondary">
                                &ldquo;{rev.comment}&rdquo;
                              </p>
                            ) : null}
                            {revMediaSrc && rev.mediaType === 'PHOTO' ? (
                              <img
                                src={revMediaSrc}
                                alt={`Review photo by ${rev.customerName}`}
                                className="max-h-32 w-auto rounded-lg border border-hills-border object-cover"
                              />
                            ) : revMediaSrc && rev.mediaType === 'VIDEO' ? (
                              <video
                                src={revMediaSrc}
                                controls
                                playsInline
                                preload="metadata"
                                className="max-h-36 w-full rounded-lg border border-hills-border bg-black"
                              />
                            ) : null}
                            {rev.adminReply ? (
                              <div className="rounded-lg border border-emerald-200/80 bg-hills-green-soft/60 px-2.5 py-1.5 text-[11px]">
                                <span className="font-bold text-hills-forest">
                                  Organic HILLS™ Reply:{' '}
                                </span>
                                <span className="text-hills-secondary">{rev.adminReply}</span>
                              </div>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                    <Link
                      href={`/reviews?productId=${encodeURIComponent(product.id)}`}
                      onClick={onClose}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-hills-forest hover:underline"
                    >
                      View all reviews for this product
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  </div>
                ) : (
                  <p className="text-[11px] text-hills-muted">
                    Tried {product.name}? Be the first household to share a review.
                  </p>
                )}
              </div>
            </div>

            {/* Action Area */}
            {product.stockQty > 0 ? (
              <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-hills-border">
                {cartQty > 0 && onAdjustCart ? (
                  <div className="flex flex-1 items-center justify-between rounded-2xl border-2 border-hills-green bg-hills-green-soft px-3 py-2">
                    <button
                      type="button"
                      onClick={() => onAdjustCart(product.id, -1)}
                      aria-label="Decrease quantity"
                      className="rounded-xl bg-white p-1.5 text-hills-green shadow-sm"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <span className="text-sm font-extrabold text-hills-forest tabular-nums">
                      {cartQty} in Basket · {formatInrFromMinor(product.priceMinor * cartQty)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAdjustCart(product.id, 1)}
                      aria-label="Increase quantity"
                      className="rounded-xl bg-hills-green p-1.5 text-white shadow-sm"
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
                    className="flex-1 rounded-2xl bg-hills-green px-5 py-3 text-sm font-bold text-white shadow-soft transition hover:bg-hills-green-hover"
                  >
                    Add to Basket · {product.priceFormatted}
                  </button>
                )}
                {product.isSubscriptionEligible ? (
                  <Link
                    href="/milk-plan"
                    onClick={onClose}
                    className="inline-flex items-center justify-center gap-1.5 rounded-2xl border border-hills-green bg-white px-4 py-3 text-xs font-bold text-hills-green hover:bg-hills-green-soft sm:text-sm"
                  >
                    <Calendar className="h-4 w-4" />
                    Subscribe
                  </Link>
                ) : null}
              </div>
            ) : (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-3.5 space-y-2">
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-900">
                  <Bell className="h-4 w-4" />
                  Fresh batch coming soon — Get a WhatsApp alert!
                </p>
                {notifyDone ? (
                  <p className="flex items-center gap-1.5 text-xs font-bold text-hills-green">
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
                      className="flex-1 rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs"
                    />
                    <button
                      type="submit"
                      className="rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-800"
                    >
                      Notify Me
                    </button>
                  </form>
                )}
              </div>
            )}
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
      const res = await storeApi.getPublicReviews({ limit: 12 });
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
    <section id="customer-reviews" className="space-y-5">
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-hills-border bg-white p-5 shadow-soft sm:flex-row sm:items-center sm:p-6">
        <div className="flex flex-wrap items-center gap-4">
          {avgRating ? (
            <div className="flex items-center gap-2.5 rounded-2xl bg-hills-gold-soft px-4 py-2.5">
              <span className="font-display text-3xl font-bold text-hills-brown tabular-nums">
                {avgRating}
              </span>
              <div>
                <div className="flex items-center gap-0.5">
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star key={s} className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <p className="text-[11px] font-semibold text-hills-secondary">
                  {totalVerifiedCount} verified {totalVerifiedCount === 1 ? 'review' : 'reviews'}
                </p>
              </div>
            </div>
          ) : null}
          <div>
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-hills-green">
              Loved Across Neighbourhoods
            </span>
            <h2 className="font-display text-2xl font-bold text-hills-text">
              Verified Customer Stories
            </h2>
            <p className="text-xs text-hills-secondary sm:text-sm">
              Real morning tables, fresh cream malai, and honest feedback from our community.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/reviews"
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-2xl border border-hills-border bg-hills-canvas px-4 py-2.5 text-xs font-bold text-hills-text transition hover:bg-hills-subtle sm:text-sm"
          >
            View All Reviews
            <ArrowRight className="h-3.5 w-3.5 text-hills-green" />
          </Link>
          <button
            type="button"
            onClick={handleOpenComposer}
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl border border-hills-green bg-hills-green-soft px-5 py-2.5 text-xs font-bold text-hills-forest transition hover:bg-hills-green hover:text-white sm:text-sm"
          >
            <MessageSquarePlus className="h-4 w-4" />
            {composerOpen ? 'Close Form' : 'Write a Review'}
          </button>
        </div>
      </div>

      {formMsg ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-xs font-semibold text-hills-forest">
          <span>{formMsg}</span>
          <Link href="/reviews?tab=my" className="font-bold text-hills-green underline">
            Track in My Reviews →
          </Link>
        </div>
      ) : null}

      {composerOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft space-y-4 sm:p-6 animate-fade-up"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-display text-base font-bold text-hills-text">
              Share Your Morning Experience
            </p>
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
              <span className="ml-2 text-xs font-extrabold text-hills-brown">{rating} / 5</span>
            </div>
          </div>

          {products.length > 0 ? (
            <div>
              <label
                htmlFor="home-review-product"
                className="mb-1 block text-xs font-bold text-hills-text"
              >
                Which product are you reviewing? (Optional)
              </label>
              <select
                id="home-review-product"
                value={selectedProductId}
                onChange={(e) => setSelectedProductId(e.target.value)}
                className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-xs font-semibold text-hills-text focus:border-hills-green focus:bg-white focus:outline-none sm:text-sm"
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
            className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-4 py-3 text-sm focus:border-hills-green focus:bg-white focus:outline-none"
          />

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-hills-border bg-hills-canvas px-4 py-2.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle">
              <Camera className="h-4 w-4 text-hills-green" />
              <span className="truncate max-w-[240px]">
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
              className="rounded-2xl bg-hills-green px-6 py-2.5 text-xs font-bold text-white shadow-soft hover:bg-hills-green-hover disabled:opacity-60 sm:text-sm"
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
            <div key={n} className="h-36 animate-pulse rounded-3xl bg-hills-subtle" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-3xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted shadow-soft">
          Be the first family to share your Organic HILLS™ morning delivery story!
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.slice(0, 6).map((rev) => {
            const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
            const initial = (rev.customerName || 'O').trim().charAt(0).toUpperCase();
            return (
              <div
                key={rev.id}
                className="flex flex-col justify-between rounded-3xl border border-hills-border bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-elevated space-y-3"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hills-cream font-display text-sm font-bold text-hills-brown">
                        {initial}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-hills-text">
                          {rev.customerName}
                        </p>
                        <p className="text-[10px] font-semibold text-hills-green">
                          Verified Customer
                        </p>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-3.5 w-3.5 ${
                            idx < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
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
                        className="inline-block rounded-full border border-emerald-200 bg-hills-green-soft/60 px-2.5 py-0.5 text-[10px] font-semibold text-hills-forest transition hover:bg-hills-green hover:text-white"
                      >
                        {rev.productName}
                      </button>
                    ) : (
                      <span className="inline-block rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                        {rev.productName}
                      </span>
                    )
                  ) : null}

                  {rev.comment ? (
                    <p className="text-xs leading-relaxed text-hills-secondary sm:text-sm">
                      &ldquo;{rev.comment}&rdquo;
                    </p>
                  ) : null}

                  {mediaSrc && rev.mediaType === 'PHOTO' ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(mediaSrc)}
                      className="block w-full overflow-hidden rounded-2xl border border-hills-border bg-hills-canvas"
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
                      className="max-h-44 w-full rounded-2xl border border-hills-border bg-black"
                    />
                  ) : null}

                  {rev.adminReply ? (
                    <div className="rounded-2xl border border-emerald-200/80 bg-hills-green-soft/60 p-3 text-xs">
                      <p className="font-bold text-hills-forest">Reply from Organic HILLS™</p>
                      <p className="mt-1 leading-relaxed text-hills-secondary">{rev.adminReply}</p>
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
