'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  Calendar,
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
import { formatCompactInrFromMinor, resolveProductDisplayImage } from '@/lib/storefront-helpers';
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
        `${pack.title} activated! ${res.creditedValueFormatted} credited to your wallet (You saved ${res.savingsFormatted}!).`,
        res.newBalanceMinor,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not activate prepaid pack.');
    } finally {
      setBuyingId(null);
    }
  };

  const gridClass =
    packs.length === 1
      ? 'mx-auto grid max-w-xl grid-cols-1 gap-6'
      : packs.length === 2
        ? 'mx-auto grid max-w-5xl grid-cols-1 gap-6 md:grid-cols-2 lg:gap-7'
        : 'grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3';

  return (
    <div id="prepaid-packs" className="space-y-8">
      <div className="mx-auto max-w-2xl text-center">
        <h2 className="oh-editorial-heading text-3xl sm:text-4xl">{t.prepaidPacksTitle}</h2>
        <p className="mt-2.5 text-sm leading-relaxed text-[#52463D]">{t.prepaidPacksSub}</p>
      </div>

      {errorMsg ? (
        <div className="mx-auto max-w-5xl rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-semibold text-hills-danger">
          {errorMsg}
        </div>
      ) : null}

      <div className={gridClass}>
        {packs.map((pack, idx) => {
          const isFeatured = idx === 0;
          const offerPrice = formatCompactInrFromMinor(pack.offerPriceMinor);
          const regularPrice = formatCompactInrFromMinor(pack.regularPriceMinor);
          const savingsAmount = formatCompactInrFromMinor(pack.savingsMinor);
          const effectiveRate = formatCompactInrFromMinor(pack.effectiveUnitPriceMinor);

          return (
            <article
              key={pack.id}
              className={`relative flex flex-col justify-between overflow-hidden rounded-[28px] border transition-all duration-300 hover:-translate-y-1 ${
                isFeatured
                  ? 'border-[#0D5239] bg-gradient-to-br from-[#003F29] via-[#013422] to-[#002618] text-white shadow-[0_24px_54px_-24px_rgba(0,45,28,0.58)] ring-1 ring-[#E8C478]/20'
                  : 'border-[#E2D4C3] bg-white text-[#161514] shadow-[0_16px_40px_-24px_rgba(35,26,19,0.16)] hover:border-[#056340]/45 hover:shadow-[0_22px_48px_-24px_rgba(35,26,19,0.22)]'
              }`}
            >
              {/* Subtle Ambient Corner Warmth */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full ${
                  isFeatured ? 'bg-[#E8C478]/12 blur-3xl' : 'bg-[#FAF2E4] blur-2xl'
                }`}
              />

              <div className="relative z-10 flex flex-1 flex-col justify-between p-6 sm:p-8">
                <div>
                  {/* Single Balanced Top Badge & Savings Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5">
                    <span
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.12em] ${
                        isFeatured
                          ? 'bg-[#F7E8C8] text-[#003321]'
                          : 'bg-[#E7F4EE] text-[#056340]'
                      }`}
                    >
                      <Sparkles className="h-3 w-3" />
                      {pack.badgeText || (isFeatured ? 'Most Popular' : 'Family Saver')}
                    </span>

                    {pack.savingsMinor > 0 ? (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-[11px] font-bold tracking-wide tabular-nums ${
                          isFeatured
                            ? 'border border-[#E8C478]/35 bg-[#E8C478]/15 text-[#F7E8C8]'
                            : 'border border-[#A03315]/20 bg-[#FFF4EE] text-[#A03315]'
                        }`}
                      >
                        {t.saveLabel} {savingsAmount}
                      </span>
                    ) : null}
                  </div>

                  {/* Pack Title & Concise Note */}
                  <h3
                    className={`mt-5 font-display text-[26px] font-medium italic leading-[1.15] sm:text-[30px] ${
                      isFeatured ? 'text-white' : 'text-[#00422B]'
                    }`}
                  >
                    {pack.title}
                  </h3>
                  {pack.subtitle ? (
                    <p
                      className={`mt-1.5 text-[13px] leading-relaxed ${
                        isFeatured ? 'text-emerald-100/80' : 'text-[#5C534A]'
                      }`}
                    >
                      {pack.subtitle}
                    </p>
                  ) : null}

                  {/* Clean Hero Price Block */}
                  <div className="mt-5 flex flex-wrap items-baseline gap-x-2.5 gap-y-1.5">
                    <span className="text-[36px] font-extrabold leading-none tracking-tight tabular-nums sm:text-[40px]">
                      {offerPrice}
                    </span>
                    {pack.savingsMinor > 0 ? (
                      <span
                        className={`text-base font-medium line-through tabular-nums ${
                          isFeatured ? 'text-emerald-100/55' : 'text-[#7A7066]'
                        }`}
                      >
                        {regularPrice}
                      </span>
                    ) : null}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${
                        isFeatured
                          ? 'bg-white/10 text-[#F7E8C8]'
                          : 'bg-[#E7F4EE] text-[#056340]'
                      }`}
                    >
                      {effectiveRate}/L effective
                    </span>
                  </div>

                  {/* Hairline-Divided 3-Metric Editorial Strip */}
                  <div
                    className={`mt-6 grid grid-cols-3 divide-x border-y py-4 ${
                      isFeatured
                        ? 'divide-white/15 border-white/15'
                        : 'divide-[#EAE0D3] border-[#EAE0D3]'
                    }`}
                  >
                    <div className="pr-2 sm:pr-3">
                      <p
                        className={`text-[9.5px] font-semibold uppercase tracking-wider sm:text-[10px] ${
                          isFeatured ? 'text-emerald-100/70' : 'text-[#6D6358]'
                        }`}
                      >
                        Milk Value
                      </p>
                      <p className="mt-1 text-[13px] font-extrabold tabular-nums sm:text-[15px]">
                        {pack.litresIncluded} Litres
                      </p>
                    </div>
                    <div className="px-2 sm:px-4">
                      <p
                        className={`text-[9.5px] font-semibold uppercase tracking-wider sm:text-[10px] ${
                          isFeatured ? 'text-emerald-100/70' : 'text-[#6D6358]'
                        }`}
                      >
                        Wallet Credit
                      </p>
                      <p
                        className={`mt-1 text-[13px] font-extrabold tabular-nums sm:text-[15px] ${
                          isFeatured ? 'text-[#F7E8C8]' : 'text-[#056340]'
                        }`}
                      >
                        {regularPrice}
                      </p>
                    </div>
                    <div className="pl-2 sm:pl-4">
                      <p
                        className={`text-[9.5px] font-semibold uppercase tracking-wider sm:text-[10px] ${
                          isFeatured ? 'text-emerald-100/70' : 'text-[#6D6358]'
                        }`}
                      >
                        Validity
                      </p>
                      <p className="mt-1 text-[13px] font-extrabold tabular-nums sm:text-[15px]">
                        {pack.validityDays} Days
                      </p>
                    </div>
                  </div>

                  {/* Concise Customer Assurance Points */}
                  <ul
                    className={`mt-5 space-y-2 text-[13px] ${
                      isFeatured ? 'text-emerald-50/90' : 'text-[#3A3530]'
                    }`}
                  >
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isFeatured ? 'text-[#E8C478]' : 'text-[#056340]'
                        }`}
                      />
                      <span>Instant {regularPrice} wallet credit added immediately</span>
                    </li>
                    <li className="flex items-start gap-2.5">
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isFeatured ? 'text-[#E8C478]' : 'text-[#056340]'
                        }`}
                      />
                      <span>Use across daily A2 milk deliveries &amp; fresh farm store</span>
                    </li>
                  </ul>
                </div>

                {/* Full-Width Bottom-Aligned Primary CTA */}
                <div className="mt-7">
                  <button
                    type="button"
                    disabled={buyingId === pack.id}
                    onClick={() => void handleBuy(pack)}
                    className={`group/btn inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-extrabold shadow-sm transition disabled:opacity-60 ${
                      isFeatured
                        ? 'bg-[#F7E8C8] text-[#003321] hover:bg-white'
                        : 'btn-terra'
                    }`}
                  >
                    <Wallet className="h-4 w-4" />
                    <span>{buyingId === pack.id ? 'Activating...' : t.buyPack}</span>
                    <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-0.5" />
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      <p className="mx-auto max-w-2xl text-center text-xs font-medium text-[#5E544A]">
        Zero hidden fees · Unused wallet balance stays safely in your account · Pause or adjust
        deliveries anytime.
      </p>
    </div>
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
