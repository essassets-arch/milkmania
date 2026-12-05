'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Bell,
  Calendar,
  Camera,
  CheckCircle2,
  Heart,
  MapPin,
  MessageSquarePlus,
  ShieldCheck,
  Sparkles,
  Star,
  Wallet,
  X,
} from 'lucide-react';
import { STORE_TRANSLATIONS, type StoreLocale } from '@milkmania/shared';
import { resolveStoreMediaUrl } from '@/lib/env';
import {
  storeApi,
  type PrepaidPackOfferPublic,
  type PublicCatalogProduct,
  type PublicReviewItem,
  type StoreUser,
} from '@/lib/store-api';
import {
  loadSavedPincode,
  saveCheckedPincode,
  type SavedPincodeInfo,
} from '@/lib/store-storage';

export function PincodeServiceabilityBar({
  locale,
  onPincodeChecked,
}: {
  locale: StoreLocale;
  onPincodeChecked?: (info: SavedPincodeInfo) => void;
}) {
  const t = STORE_TRANSLATIONS[locale];
  const [pincode, setPincode] = useState('');
  const [result, setResult] = useState<SavedPincodeInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [waitPhone, setWaitPhone] = useState('');
  const [waitSaved, setWaitSaved] = useState(false);

  useEffect(() => {
    const saved = loadSavedPincode();
    if (saved) {
      setPincode(saved.pincode);
      setResult(saved);
      onPincodeChecked?.(saved);
    }
    // Run once on mount to hydrate saved pincode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = pincode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    setBusy(true);
    setWaitSaved(false);
    try {
      const res = await storeApi.checkPincode(cleaned);
      const info: SavedPincodeInfo = {
        pincode: res.pincode,
        serviceable: res.serviceable,
        city: res.city,
        areaName: res.areaName,
        zoneName: res.zoneName ?? null,
      };
      setResult(info);
      saveCheckedPincode(info);
      onPincodeChecked?.(info);
    } catch {
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  const handleWaitlist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!result || waitPhone.replace(/\D/g, '').length < 10) return;
    setBusy(true);
    try {
      await storeApi.joinPincodeWaitlist({
        pincode: result.pincode,
        phone: waitPhone.trim(),
      });
      setWaitSaved(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl border border-hills-border bg-white px-3.5 py-3 shadow-sm sm:px-4">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-hills-text sm:text-sm">
          <MapPin className="h-4 w-4 shrink-0 text-hills-green" />
          <span>{t.checkPincode}</span>
        </div>
        <form onSubmit={handleCheck} className="flex items-center gap-2">
          <input
            type="text"
            inputMode="numeric"
            maxLength={6}
            value={pincode}
            onChange={(e) => setPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
            placeholder="e.g. 380015"
            className="w-36 rounded-xl border border-hills-border px-3 py-1.5 text-xs font-semibold tracking-wider text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
          />
          <button
            type="submit"
            disabled={busy || pincode.length !== 6}
            className="rounded-xl bg-hills-green px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50 sm:text-sm"
          >
            {busy ? '...' : 'Check'}
          </button>
        </form>
      </div>

      {result ? (
        result.serviceable ? (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-hills-green-soft px-3 py-2 text-xs font-semibold text-hills-green">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>
              {t.serviceableMsg}{' '}
              {result.zoneName
                ? `(${result.zoneName}${result.city ? ` · ${result.city}` : ''})`
                : result.areaName
                  ? `(${result.areaName}, ${result.city})`
                  : result.city}
            </span>
          </div>
        ) : (
          <div className="mt-2.5 space-y-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
            <p className="font-semibold">
              {result.pincode}: {t.notServiceableMsg}
            </p>
            {waitSaved ? (
              <p className="font-bold text-hills-green">
                ✓ Saved! We will message you on WhatsApp as soon as we launch in {result.pincode}.
              </p>
            ) : (
              <form onSubmit={handleWaitlist} className="flex flex-wrap items-center gap-2">
                <input
                  type="tel"
                  required
                  value={waitPhone}
                  onChange={(e) => setWaitPhone(e.target.value)}
                  placeholder="WhatsApp number (+91...)"
                  className="flex-1 min-w-[160px] rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                >
                  {t.notifyMe}
                </button>
              </form>
            )}
          </div>
        )
      ) : null}
    </div>
  );
}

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
    <section className="space-y-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-amber-800">
            <Sparkles className="h-3 w-3" />
            Prepaid Wallet Offers
          </span>
          <h2 className="mt-1 text-lg font-extrabold text-hills-text sm:text-xl">
            {t.prepaidPacksTitle}
          </h2>
          <p className="text-xs text-hills-secondary sm:text-sm">{t.prepaidPacksSub}</p>
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-hills-danger">
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {packs.map((pack) => (
          <div
            key={pack.id}
            className="relative overflow-hidden rounded-3xl border-2 border-hills-green/25 bg-gradient-to-br from-white via-emerald-50/40 to-amber-50/40 p-5 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                {pack.badgeText ? (
                  <span className="inline-block rounded-full bg-hills-green px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    {pack.badgeText}
                  </span>
                ) : null}
                <h3 className="mt-1.5 text-lg font-extrabold text-hills-text">{pack.title}</h3>
                {pack.subtitle ? (
                  <p className="mt-0.5 text-xs text-hills-secondary">{pack.subtitle}</p>
                ) : null}
              </div>

              {pack.savingsMinor > 0 ? (
                <div className="shrink-0 rounded-2xl bg-emerald-600 px-3 py-1.5 text-center text-white shadow-sm">
                  <p className="text-[9px] font-bold uppercase tracking-wider opacity-90">
                    {t.saveLabel}
                  </p>
                  <p className="text-sm font-black tabular-nums">{pack.savingsFormatted}</p>
                </div>
              ) : null}
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl border border-hills-border/80 bg-white/90 p-3 text-center">
              <div>
                <p className="text-[10px] font-semibold uppercase text-hills-muted">Quantity</p>
                <p className="text-sm font-extrabold text-hills-text tabular-nums">
                  {pack.litresIncluded} Litres
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-hills-muted">
                  Effective Rate
                </p>
                <p className="text-sm font-extrabold text-hills-green tabular-nums">
                  {pack.effectiveUnitPriceFormatted}/L
                </p>
              </div>
              <div>
                <p className="text-[10px] font-semibold uppercase text-hills-muted">Wallet Value</p>
                <p className="text-sm font-extrabold text-hills-brown tabular-nums">
                  {pack.regularPriceFormatted}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-baseline gap-2">
                  <span className="text-2xl font-black text-hills-brown tabular-nums">
                    {pack.offerPriceFormatted}
                  </span>
                  {pack.savingsMinor > 0 ? (
                    <span className="text-sm font-semibold text-hills-muted line-through tabular-nums">
                      {pack.regularPriceFormatted}
                    </span>
                  ) : null}
                </div>
                <p className="text-[11px] font-medium text-hills-green">
                  Pay {pack.offerPriceFormatted} → Get {pack.regularPriceFormatted} in Wallet (Valid{' '}
                  {pack.validityDays} days)
                </p>
              </div>

              <button
                type="button"
                disabled={buyingId === pack.id}
                onClick={() => void handleBuy(pack)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-hills-green-hover disabled:opacity-60 sm:text-sm"
              >
                <Wallet className="h-4 w-4" />
                {buyingId === pack.id ? 'Activating...' : t.buyPack}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function ProductDetailModal({
  product,
  wishlisted,
  onToggleWishlist,
  onAddToCart,
  onClose,
}: {
  product: PublicCatalogProduct | null;
  wishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: PublicCatalogProduct) => void;
  onClose: () => void;
}) {
  const [notifyPhone, setNotifyPhone] = useState('');
  const [notifyDone, setNotifyDone] = useState(false);

  if (!product) return null;

  const handleNotify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (notifyPhone.replace(/\D/g, '').length < 10) return;
    await storeApi.requestBackInStock(product.id, notifyPhone.trim());
    setNotifyDone(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="rounded-full bg-hills-canvas px-2.5 py-0.5 text-[11px] font-bold text-hills-brown">
              {product.categoryLabel}
            </span>
            <h3 className="mt-1.5 text-xl font-extrabold text-hills-text">{product.name}</h3>
            <p className="text-xs text-hills-muted">
              {product.unitLabel} {product.sku ? `· SKU: ${product.sku}` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onToggleWishlist(product.id)}
              aria-label="Toggle wishlist"
              className={`rounded-xl border p-2 ${
                wishlisted
                  ? 'border-red-200 bg-red-50 text-red-600'
                  : 'border-hills-border text-hills-muted hover:bg-hills-subtle'
              }`}
            >
              <Heart className={`h-4 w-4 ${wishlisted ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close product details"
              className="rounded-xl border border-hills-border p-2 text-hills-muted hover:bg-hills-subtle"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {product.imageUrl ? (
          <div className="overflow-hidden rounded-2xl border border-hills-border bg-hills-canvas">
            <img
              src={resolveStoreMediaUrl(product.imageUrl) ?? product.imageUrl}
              alt={product.name}
              className="h-52 w-full object-cover"
            />
          </div>
        ) : null}

        <div className="flex items-baseline gap-2.5">
          <span className="text-2xl font-black text-hills-brown tabular-nums">
            {product.priceFormatted}
          </span>
          {product.mrpMinor && product.mrpMinor > product.priceMinor ? (
            <>
              <span className="text-sm text-hills-muted line-through tabular-nums">
                {product.mrpFormatted}
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-extrabold text-emerald-800">
                {product.discountPercent}% OFF
              </span>
            </>
          ) : null}
        </div>

        {product.description ? (
          <p className="text-sm leading-relaxed text-hills-secondary">{product.description}</p>
        ) : null}

        <div className="grid grid-cols-1 gap-2.5 rounded-2xl border border-hills-border bg-hills-canvas p-3.5 text-xs sm:grid-cols-2">
          <div>
            <p className="font-bold text-hills-text">Nutrition &amp; Ingredients</p>
            <p className="mt-0.5 text-hills-secondary">
              {product.nutritionInfo ?? '100% Pure Organic Farm Produce · Zero Preservatives'}
            </p>
          </div>
          <div>
            <p className="font-bold text-hills-text">Shelf Life &amp; Freshness</p>
            <p className="mt-0.5 text-hills-secondary">
              {product.shelfLifeDays
                ? `Best within ${product.shelfLifeDays} days of delivery`
                : 'Delivered fresh every morning'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs text-hills-green font-semibold">
          <ShieldCheck className="h-4 w-4" />
          <span>Direct from farm · Delivery fee waived on subscriptions &amp; orders above ₹500</span>
        </div>

        {product.stockQty > 0 ? (
          <div className="flex flex-wrap gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                onAddToCart(product);
                onClose();
              }}
              className="flex-1 rounded-xl bg-hills-green px-4 py-3 text-sm font-bold text-white hover:bg-hills-green-hover"
            >
              Add to Cart ({product.priceFormatted})
            </button>
            {product.isSubscriptionEligible ? (
              <Link
                href="/milk-plan"
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-hills-green bg-hills-green-soft px-4 py-3 text-sm font-bold text-hills-green"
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
              Currently Out of Stock — Get WhatsApp alert when back!
            </p>
            {notifyDone ? (
              <p className="text-xs font-bold text-hills-green">
                ✓ We will notify you on WhatsApp as soon as {product.name} is back!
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
                  className="rounded-xl bg-amber-700 px-3.5 py-2 text-xs font-bold text-white"
                >
                  Notify Me
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function CustomerReviewsSection({
  user,
  onRequireAuth,
}: {
  user: StoreUser | null;
  onRequireAuth: () => void;
}) {
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [composerOpen, setComposerOpen] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const loadReviews = async () => {
    try {
      const res = await storeApi.getPublicReviews();
      setReviews(res.items ?? []);
    } catch {
      // Non-blocking public reviews fetch
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadReviews();
  }, []);

  const avgRating =
    reviews.length > 0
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
      await storeApi.submitReview({
        rating,
        comment: comment.trim() || undefined,
        media: mediaFile,
      });
      setComment('');
      setRating(5);
      setMediaFile(null);
      setComposerOpen(false);
      setFormMsg('Thank you! Your review has been shared with our farm community.');
      await loadReviews();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'Could not submit your review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-lg font-bold text-hills-text sm:text-xl">
            Verified Customer Reviews
          </h2>
          <p className="text-xs text-hills-secondary sm:text-sm">
            {avgRating
              ? `Rated ${avgRating} / 5 across ${reviews.length} customer ${reviews.length === 1 ? 'review' : 'reviews'}`
              : 'Share your experience with Organic HILLS farm-fresh milk & produce'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenComposer}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-hills-green bg-hills-green-soft px-4 py-2 text-xs font-bold text-hills-green hover:bg-emerald-100"
        >
          <MessageSquarePlus className="h-4 w-4" />
          {composerOpen ? 'Close Form' : 'Write a Review'}
        </button>
      </div>

      {formMsg ? (
        <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-xs font-semibold text-hills-green">
          {formMsg}
        </div>
      ) : null}

      {composerOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-3 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-bold text-hills-text">Rate Your Experience</p>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  aria-label={`${star} star${star > 1 ? 's' : ''}`}
                  onClick={() => setRating(star)}
                  className="p-0.5"
                >
                  <Star
                    className={`h-6 w-6 ${
                      star <= rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-1.5 text-xs font-bold text-hills-brown">{rating} / 5</span>
            </div>
          </div>

          <textarea
            rows={3}
            maxLength={1000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell neighbours about milk freshness, timely delivery, or desi ghee taste..."
            className="w-full rounded-xl border border-hills-border px-3.5 py-2.5 text-sm"
          />

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-hills-border bg-hills-canvas px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle">
              <Camera className="h-4 w-4 text-hills-green" />
              <span>{mediaFile ? mediaFile.name : 'Attach Photo or Short Video (Optional)'}</span>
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
              className="rounded-xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              {submitting ? 'Submitting...' : 'Post Review'}
            </button>
          </div>

          {formErr ? (
            <p className="text-xs font-semibold text-hills-danger">{formErr}</p>
          ) : null}
        </form>
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-32 animate-pulse rounded-2xl bg-hills-subtle" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-hills-border bg-white p-6 text-center text-xs text-hills-muted">
          Be the first customer to review Organic HILLS farm-fresh deliveries!
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {reviews.slice(0, 6).map((rev) => {
            const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
            return (
              <div
                key={rev.id}
                className="flex flex-col justify-between rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate text-sm font-bold text-hills-text">{rev.customerName}</p>
                    <div className="flex items-center gap-0.5">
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
                  {rev.comment ? (
                    <p className="text-xs leading-relaxed text-hills-secondary">{rev.comment}</p>
                  ) : null}
                  {mediaSrc && rev.mediaType === 'PHOTO' ? (
                    <button
                      type="button"
                      onClick={() => setLightboxUrl(mediaSrc)}
                      className="block w-full overflow-hidden rounded-xl border border-hills-border bg-hills-canvas"
                    >
                      <img
                        src={mediaSrc}
                        alt={`Review by ${rev.customerName}`}
                        className="h-36 w-full object-cover"
                      />
                    </button>
                  ) : mediaSrc && rev.mediaType === 'VIDEO' ? (
                    <video
                      controls
                      preload="metadata"
                      src={mediaSrc}
                      className="max-h-40 w-full rounded-xl border border-hills-border bg-black"
                    />
                  ) : null}
                </div>
                <p className="text-[10px] font-medium text-hills-muted">
                  Verified Organic HILLS Customer
                </p>
              </div>
            );
          })}
        </div>
      )}

      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Close photo"
              onClick={() => setLightboxUrl(null)}
              className="absolute right-3 top-3 rounded-full bg-black/60 p-1.5 text-white hover:bg-black/80"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={lightboxUrl}
              alt="Customer review"
              className="max-h-[82vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </section>
  );
}
