'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  Clock,
  Image as ImageIcon,
  MessageSquarePlus,
  MessageSquareQuote,
  Package,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import {
  storeApi,
  type CustomerMyReviewItem,
  type CustomerOrder,
  type PublicReviewItem,
  type PublicReviewSummary,
} from '@/lib/store-api';
import { resolveStoreMediaUrl } from '@/lib/env';
import { useStore } from '@/components/StoreContext';
import { StoreShell } from '@/components/StoreChrome';

const RATING_LABELS: Record<number, string> = {
  1: 'Needs work',
  2: 'Could be better',
  3: 'Good experience',
  4: 'Very good',
  5: 'Loved it!',
};

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      timeZone: 'Asia/Kolkata',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

function ReviewsPageContent() {
  const searchParams = useSearchParams();
  const { user, catalog, openAuthModal } = useStore();
  const userId = user?.id ?? null;

  const initialTab = searchParams.get('tab') === 'my' ? 'MY' : 'COMMUNITY';
  const initialProductId = searchParams.get('productId') ?? '';
  const initialOrderId = searchParams.get('orderId') ?? '';
  const shouldOpenComposer =
    searchParams.get('compose') === '1' || Boolean(initialOrderId);

  const [activeTab, setActiveTab] = useState<'COMMUNITY' | 'MY'>(initialTab);
  const [reviews, setReviews] = useState<PublicReviewItem[]>([]);
  const [summary, setSummary] = useState<PublicReviewSummary | null>(null);
  const [publicMeta, setPublicMeta] = useState({ page: 1, limit: 12, total: 0, totalPages: 0 });
  const [publicPage, setPublicPage] = useState(1);
  const [myReviews, setMyReviews] = useState<CustomerMyReviewItem[]>([]);
  const [myOrders, setMyOrders] = useState<CustomerOrder[]>([]);
  const [loadingPublic, setLoadingPublic] = useState(true);
  const [loadingMine, setLoadingMine] = useState(false);

  // Community filters
  const [ratingFilter, setRatingFilter] = useState<number>(0);
  const [mediaOnly, setMediaOnly] = useState(false);
  const [productFilter, setProductFilter] = useState<string>(initialProductId);

  // Review composer
  const [composerOpen, setComposerOpen] = useState(shouldOpenComposer);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<string>(initialOrderId);
  const [selectedProductId, setSelectedProductId] = useState<string>(initialProductId);
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const composerRef = useRef<HTMLFormElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadPublicReviews = useCallback(async () => {
    setLoadingPublic(true);
    try {
      const res = await storeApi.getPublicReviews({
        productId: productFilter || undefined,
        rating: ratingFilter > 0 ? ratingFilter : undefined,
        hasMedia: mediaOnly || undefined,
        page: publicPage,
        limit: 12,
      });
      setReviews(res.items ?? []);
      setSummary(res.summary ?? null);
      setPublicMeta(
        res.meta ?? {
          page: publicPage,
          limit: 12,
          total: res.items?.length ?? 0,
          totalPages: (res.items?.length ?? 0) > 0 ? 1 : 0,
        },
      );
    } catch {
      setReviews([]);
    } finally {
      setLoadingPublic(false);
    }
  }, [productFilter, ratingFilter, mediaOnly, publicPage]);

  const loadMine = useCallback(async () => {
    if (!userId) {
      setMyReviews([]);
      setMyOrders([]);
      return;
    }
    setLoadingMine(true);
    try {
      const [revRes, ordRes] = await Promise.all([
        storeApi.getMyReviews().catch(() => ({ items: [] })),
        storeApi.getMyOrders().catch(() => ({ items: [] })),
      ]);
      setMyReviews(revRes.items ?? []);
      setMyOrders(ordRes.items ?? []);
    } finally {
      setLoadingMine(false);
    }
  }, [userId]);

  useEffect(() => {
    void loadPublicReviews();
  }, [loadPublicReviews]);

  useEffect(() => {
    void loadMine();
  }, [loadMine]);

  useEffect(() => {
    if (!mediaFile) {
      setMediaPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(mediaFile);
    setMediaPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [mediaFile]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  const products = useMemo(() => catalog?.products ?? [], [catalog?.products]);

  const handleOpenComposer = () => {
    if (!user) {
      openAuthModal({
        step: 'PHONE',
        onSuccess: () => {
          setComposerOpen(true);
        },
      });
      return;
    }
    setFormErr(null);
    setFormMsg(null);
    setComposerOpen((prev) => {
      const next = !prev;
      if (next) {
        setTimeout(() => {
          composerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
      }
      return next;
    });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setFormErr(null);
    if (!file) {
      setMediaFile(null);
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setFormErr('Please choose a photo or short video under 25 MB.');
      e.target.value = '';
      return;
    }
    setMediaFile(file);
  };

  const handleOrderSelect = (nextOrderId: string) => {
    setSelectedOrderId(nextOrderId);
    if (nextOrderId && !selectedProductId) {
      const match = myOrders.find((o) => o.id === nextOrderId);
      const firstItemProductId = match?.items?.[0]?.addonProductId;
      if (firstItemProductId) {
        setSelectedProductId(firstItemProductId);
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      openAuthModal({ step: 'PHONE' });
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    setFormErr(null);
    setFormMsg(null);
    try {
      const res = await storeApi.submitReview({
        rating,
        comment: comment.trim() || undefined,
        addonOrderId: selectedOrderId || undefined,
        addonProductId: selectedProductId || undefined,
        media: mediaFile,
      });
      setComment('');
      setRating(5);
      setSelectedOrderId('');
      setSelectedProductId('');
      setMediaFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setComposerOpen(false);
      setFormMsg(
        res.message ||
          'Thank you! Your review has been sent to our team for quick verification.',
      );
      setActiveTab('MY');
      await Promise.all([loadMine(), loadPublicReviews()]);
    } catch (err) {
      setFormErr(
        err instanceof Error ? err.message : 'Could not submit your review right now.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalCount = summary?.totalCount ?? reviews.length;
  const averageRating =
    summary && summary.totalCount > 0 ? summary.averageRating.toFixed(1) : null;

  return (
    <StoreShell>
      <div className="space-y-6">
        {/* Hero Summary Banner */}
        <section className="rounded-4xl border border-hills-border bg-white p-6 shadow-soft sm:p-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-center">
            <div className="space-y-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-hills-green-soft px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-hills-forest">
                <Sparkles className="h-3.5 w-3.5 text-hills-green" />
                Verified Customer Community
              </span>
              <h1 className="font-display text-3xl font-bold text-hills-text sm:text-4xl">
                Customer Reviews &amp; Stories
              </h1>
              <p className="max-w-xl text-xs leading-relaxed text-hills-secondary sm:text-sm">
                Read honest morning feedback from Organic HILLS™ households, check ratings for our
                daily farm milk and A2 products, or share your own experience with our team.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={handleOpenComposer}
                  className="inline-flex items-center gap-2 rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover sm:text-sm"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  {composerOpen ? 'Hide Review Form' : 'Write a Review'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void loadPublicReviews();
                    if (userId) void loadMine();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-hills-border bg-hills-canvas px-4 py-2.5 text-xs font-bold text-hills-text hover:bg-hills-subtle"
                >
                  <RefreshCw className="h-3.5 w-3.5 text-hills-green" />
                  Refresh
                </button>
              </div>
            </div>

            {/* Rating Breakdown Card */}
            <div className="w-full rounded-3xl border border-amber-200/80 bg-hills-gold-soft/75 p-5 lg:w-[340px]">
              <div className="flex items-center gap-4">
                <div className="text-center">
                  <p className="font-display text-4xl font-bold text-hills-brown tabular-nums">
                    {averageRating ?? '—'}
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          averageRating && s <= Math.round(Number(averageRating))
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-stone-300'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-hills-secondary">
                    {totalCount} {totalCount === 1 ? 'review' : 'reviews'}
                  </p>
                </div>

                <div className="flex-1 space-y-1.5">
                  {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                    const count = summary?.ratingBreakdown?.[starKey] ?? 0;
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <button
                        key={starKey}
                        type="button"
                      onClick={() => {
                        setActiveTab('COMMUNITY');
                        setPublicPage(1);
                        setRatingFilter((prev) =>
                          prev === Number(starKey) ? 0 : Number(starKey),
                        );
                      }}
                        className="flex w-full items-center gap-2 text-left text-[11px] font-semibold text-hills-secondary hover:text-hills-text"
                      >
                        <span className="w-6 shrink-0 font-bold text-hills-brown">{starKey}★</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/80">
                          <div
                            className="h-full rounded-full bg-amber-400 transition-all"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-6 shrink-0 text-right tabular-nums text-hills-muted">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Success Feedback Banner */}
        {formMsg ? (
          <div className="flex items-start justify-between gap-3 rounded-3xl border border-emerald-200 bg-hills-green-soft px-5 py-4 text-xs font-semibold text-hills-forest shadow-soft sm:text-sm">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-hills-green" />
              <div>
                <p>{formMsg}</p>
                <p className="mt-0.5 text-xs font-normal text-hills-secondary">
                  You can track your review status and any official reply from Organic HILLS™ under{' '}
                  <strong>My Reviews</strong> below.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFormMsg(null)}
              aria-label="Dismiss message"
              className="rounded-lg p-1 text-hills-forest hover:bg-white/60"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        ) : null}

        {/* Review Composer */}
        {composerOpen ? (
          <form
            ref={composerRef}
            onSubmit={handleSubmit}
            className="rounded-4xl border border-emerald-200 bg-white p-5 shadow-soft sm:p-7 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-bold text-hills-text">
                  Share Your Organic HILLS™ Experience
                </h2>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  Your review goes directly to our Super Admin team and is published once verified.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="rounded-xl border border-hills-border p-1.5 text-hills-muted hover:bg-hills-subtle"
                aria-label="Close review form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!user ? (
              <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:flex-row sm:items-center">
                <p className="text-xs font-semibold text-amber-950">
                  Please sign in with your mobile number so we can verify your review and connect it
                  to your Organic HILLS™ account.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal({ step: 'PHONE' })}
                  className="shrink-0 rounded-xl bg-hills-green px-4 py-2 text-xs font-bold text-white hover:bg-hills-green-hover"
                >
                  Sign In to Review
                </button>
              </div>
            ) : (
              <>
                {/* Star Rating Picker */}
                <div className="rounded-2xl border border-hills-border bg-hills-canvas/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-hills-secondary">
                      Overall Rating *
                    </span>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          aria-label={`${star} star${star > 1 ? 's' : ''}`}
                          onClick={() => setRating(star)}
                          className="rounded-lg p-1 transition hover:scale-110"
                        >
                          <Star
                            className={`h-7 w-7 ${
                              star <= rating
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-stone-300'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 rounded-full bg-hills-gold-soft px-3 py-1 text-xs font-extrabold text-hills-brown">
                        {rating} / 5 · {RATING_LABELS[rating]}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Optional Order & Product Link */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-hills-text">
                      What are you reviewing? (Optional)
                    </label>
                    <select
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="w-full rounded-2xl border border-hills-border bg-white px-3.5 py-2.5 text-xs font-semibold text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
                    >
                      <option value="">Daily Farm Milk &amp; Overall Service</option>
                      {products.map((prod) => (
                        <option key={prod.id} value={prod.id}>
                          {prod.name} ({prod.unitLabel})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-hills-text">
                      Link to one of your orders (Optional)
                    </label>
                    <select
                      value={selectedOrderId}
                      onChange={(e) => handleOrderSelect(e.target.value)}
                      className="w-full rounded-2xl border border-hills-border bg-white px-3.5 py-2.5 text-xs font-semibold text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
                    >
                      <option value="">Not linked to a specific order</option>
                      {myOrders.map((ord) => (
                        <option key={ord.id} value={ord.id}>
                          Order #{ord.orderNumber} · {ord.totalAmountFormatted} ({ord.statusLabel})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Comment */}
                <div>
                  <label className="mb-1.5 block text-xs font-bold text-hills-text">
                    Your Experience
                  </label>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share how the morning milk freshness, thick malai, delivery timing, or A2 ghee tasted for your family..."
                    className="w-full rounded-2xl border border-hills-border bg-hills-canvas/40 px-4 py-3 text-sm text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
                  />
                  <p className="mt-1 text-right text-[11px] text-hills-muted">
                    {comment.length} / 1000 characters
                  </p>
                </div>

                {/* Media Upload + Preview */}
                <div className="space-y-3">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-2xl border border-hills-border bg-hills-canvas px-4 py-2.5 text-xs font-bold text-hills-text hover:bg-hills-subtle">
                        <Camera className="h-4 w-4 text-hills-green" />
                        <span className="max-w-[240px] truncate">
                          {mediaFile ? mediaFile.name : 'Attach Photo or Short Video (Optional)'}
                        </span>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                      </label>
                      {mediaFile ? (
                        <button
                          type="button"
                          onClick={() => {
                            setMediaFile(null);
                            if (fileInputRef.current) fileInputRef.current.value = '';
                          }}
                          className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-hills-danger hover:bg-red-100"
                        >
                          <X className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="rounded-2xl bg-hills-green px-6 py-2.5 text-xs font-bold text-white shadow-soft transition hover:bg-hills-green-hover disabled:opacity-60 sm:text-sm"
                    >
                      {submitting ? 'Submitting Review...' : 'Submit Verified Review'}
                    </button>
                  </div>

                  {mediaPreviewUrl && mediaFile ? (
                    <div className="overflow-hidden rounded-2xl border border-hills-border bg-hills-canvas p-2 max-w-xs">
                      {mediaFile.type.startsWith('video/') ? (
                        <video
                          src={mediaPreviewUrl}
                          controls
                          className="max-h-44 w-full rounded-xl bg-black"
                        />
                      ) : (
                        <img
                          src={mediaPreviewUrl}
                          alt="Selected review attachment"
                          className="max-h-44 w-full rounded-xl object-cover"
                        />
                      )}
                    </div>
                  ) : null}
                </div>

                {formErr ? (
                  <p className="rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-hills-danger">
                    {formErr}
                  </p>
                ) : null}
              </>
            )}
          </form>
        ) : null}

        {/* Segmented Tabs: Community Reviews vs My Reviews */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('COMMUNITY')}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition sm:text-sm ${
                activeTab === 'COMMUNITY'
                  ? 'bg-hills-forest text-white shadow-soft'
                  : 'border border-hills-border bg-white text-hills-secondary hover:border-hills-green/40 hover:text-hills-text'
              }`}
            >
              <Star className="h-4 w-4" />
              Community Reviews ({totalCount})
            </button>
            <button
              type="button"
              onClick={() => {
                if (!user) {
                  openAuthModal({
                    step: 'PHONE',
                    onSuccess: () => setActiveTab('MY'),
                  });
                  return;
                }
                setActiveTab('MY');
              }}
              className={`inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-bold transition sm:text-sm ${
                activeTab === 'MY'
                  ? 'bg-hills-forest text-white shadow-soft'
                  : 'border border-hills-border bg-white text-hills-secondary hover:border-hills-green/40 hover:text-hills-text'
              }`}
            >
              <MessageSquareQuote className="h-4 w-4" />
              My Reviews{user ? ` (${myReviews.length})` : ''}
            </button>
          </div>
        </div>

        {/* TAB 1: COMMUNITY REVIEWS */}
        {activeTab === 'COMMUNITY' ? (
          <div className="space-y-4">
            {/* Filters Bar */}
            <div className="flex flex-col gap-3 rounded-3xl border border-hills-border bg-white p-4 shadow-soft sm:flex-row sm:items-center sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setRatingFilter(0);
                    setMediaOnly(false);
                    setPublicPage(1);
                  }}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    ratingFilter === 0 && !mediaOnly
                      ? 'bg-hills-green text-white'
                      : 'border border-hills-border bg-hills-canvas text-hills-secondary hover:text-hills-text'
                  }`}
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMediaOnly((prev) => !prev);
                    setPublicPage(1);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                    mediaOnly
                      ? 'bg-hills-green text-white'
                      : 'border border-hills-border bg-hills-canvas text-hills-secondary hover:text-hills-text'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  With Photos / Videos
                </button>
                {[5, 4, 3, 2, 1].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => {
                      setRatingFilter((prev) => (prev === star ? 0 : star));
                      setPublicPage(1);
                    }}
                    className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                      ratingFilter === star
                        ? 'bg-amber-500 text-white'
                        : 'border border-hills-border bg-hills-canvas text-hills-secondary hover:text-hills-text'
                    }`}
                  >
                    {star}★
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <select
                  aria-label="Filter reviews by product"
                  value={productFilter}
                  onChange={(e) => {
                    setProductFilter(e.target.value);
                    setPublicPage(1);
                  }}
                  className="w-full rounded-xl border border-hills-border bg-hills-canvas px-3 py-1.5 text-xs font-semibold text-hills-text focus:border-hills-green focus:outline-none sm:w-56"
                >
                  <option value="">All Products &amp; Milk</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loadingPublic ? (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div key={n} className="h-44 animate-pulse rounded-3xl bg-hills-subtle" />
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="rounded-4xl border border-hills-border bg-white p-10 text-center shadow-soft space-y-3">
                <p className="font-display text-lg font-bold text-hills-text">
                  No published reviews match this filter yet
                </p>
                <p className="text-xs text-hills-secondary">
                  Be the first household to share your Organic HILLS™ experience!
                </p>
                <button
                  type="button"
                  onClick={handleOpenComposer}
                  className="inline-flex items-center gap-2 rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover"
                >
                  <MessageSquarePlus className="h-4 w-4" />
                  Write a Review
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {reviews.map((rev) => {
                  const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                  const initial = (rev.customerName || 'O').trim().charAt(0).toUpperCase();
                  return (
                    <article
                      key={rev.id}
                      className="flex flex-col justify-between rounded-3xl border border-hills-border bg-white p-5 shadow-soft space-y-3.5"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-hills-cream font-display text-sm font-bold text-hills-brown">
                              {initial}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-hills-text">
                                {rev.customerName}
                              </p>
                              <p className="text-[11px] text-hills-muted">
                                {formatDate(rev.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-0.5 pt-0.5">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`h-3.5 w-3.5 ${
                                  s <= rev.rating
                                    ? 'fill-amber-400 text-amber-400'
                                    : 'text-stone-200'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Product / Verified badges */}
                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-hills-green-soft px-2.5 py-0.5 text-[10px] font-bold text-hills-forest">
                            <ShieldCheck className="h-3 w-3 text-hills-green" />
                            {rev.isVerifiedPurchase ? 'Verified Order' : 'Verified Family'}
                          </span>
                          {rev.productName ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                              <Package className="h-3 w-3 text-hills-green" />
                              {rev.productName}
                            </span>
                          ) : null}
                        </div>

                        {rev.comment ? (
                          <p className="text-sm leading-relaxed text-hills-secondary">
                            &ldquo;{rev.comment}&rdquo;
                          </p>
                        ) : (
                          <p className="text-xs italic text-hills-muted">
                            Rated {rev.rating} out of 5 stars.
                          </p>
                        )}

                        {mediaSrc && rev.mediaType === 'PHOTO' ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(mediaSrc)}
                            className="group relative block w-full overflow-hidden rounded-2xl border border-hills-border bg-hills-canvas"
                          >
                            <img
                              src={mediaSrc}
                              alt={`Photo shared by ${rev.customerName}`}
                              className="h-44 w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            <span className="absolute bottom-2 right-2 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white">
                              Tap to zoom
                            </span>
                          </button>
                        ) : null}

                        {mediaSrc && rev.mediaType === 'VIDEO' ? (
                          <div className="overflow-hidden rounded-2xl border border-hills-border bg-black">
                            <video
                              src={mediaSrc}
                              controls
                              playsInline
                              preload="metadata"
                              className="max-h-52 w-full"
                            />
                          </div>
                        ) : null}
                      </div>

                      {rev.adminReply ? (
                        <div className="rounded-2xl border border-emerald-200/80 bg-hills-green-soft/60 p-3 text-xs">
                          <p className="font-bold text-hills-forest">
                            Reply from Organic HILLS™
                          </p>
                          <p className="mt-1 leading-relaxed text-hills-secondary">
                            {rev.adminReply}
                          </p>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}

            {publicMeta.totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-hills-border bg-white px-5 py-3.5 text-xs shadow-soft">
                <span className="font-medium text-hills-secondary">
                  Showing {(publicMeta.page - 1) * publicMeta.limit + 1}–
                  {Math.min(publicMeta.page * publicMeta.limit, publicMeta.total)} of{' '}
                  {publicMeta.total} reviews
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={publicPage <= 1}
                    onClick={() => setPublicPage((p) => Math.max(1, p - 1))}
                    className="rounded-xl border border-hills-border bg-hills-canvas px-3.5 py-1.5 font-bold text-hills-text hover:bg-hills-subtle disabled:opacity-45"
                  >
                    Previous
                  </button>
                  <span className="font-semibold text-hills-text tabular-nums">
                    Page {publicMeta.page} of {publicMeta.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={publicPage >= publicMeta.totalPages}
                    onClick={() => setPublicPage((p) => Math.min(publicMeta.totalPages, p + 1))}
                    className="rounded-xl border border-hills-border bg-hills-canvas px-3.5 py-1.5 font-bold text-hills-text hover:bg-hills-subtle disabled:opacity-45"
                  >
                    Next
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          /* TAB 2: MY SUBMITTED REVIEWS */
          <div className="space-y-4">
            {!user ? (
              <div className="rounded-4xl border border-hills-border bg-white p-10 text-center shadow-soft space-y-3">
                <p className="font-display text-lg font-bold text-hills-text">
                  Sign in to see your submitted reviews
                </p>
                <p className="text-xs text-hills-secondary">
                  Track approval status and read replies from the Organic HILLS™ team.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal({ step: 'PHONE' })}
                  className="inline-flex items-center gap-2 rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover"
                >
                  Sign In with OTP
                </button>
              </div>
            ) : loadingMine ? (
              <div className="space-y-3">
                {[1, 2].map((n) => (
                  <div key={n} className="h-32 animate-pulse rounded-3xl bg-hills-subtle" />
                ))}
              </div>
            ) : myReviews.length === 0 ? (
              <div className="rounded-4xl border border-hills-border bg-white p-10 text-center shadow-soft space-y-3">
                <p className="font-display text-lg font-bold text-hills-text">
                  You haven&apos;t written a review yet
                </p>
                <p className="text-xs text-hills-secondary">
                  Tell us about your daily farm milk or recent farm store orders.
                </p>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="inline-flex items-center gap-2 rounded-2xl bg-hills-green px-5 py-2.5 text-xs font-bold text-white hover:bg-hills-green-hover"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    Write Your First Review
                  </button>
                  <Link
                    href="/orders"
                    className="inline-flex items-center gap-2 rounded-2xl border border-hills-border bg-hills-canvas px-4 py-2.5 text-xs font-bold text-hills-text hover:bg-hills-subtle"
                  >
                    View My Orders
                  </Link>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {myReviews.map((rev) => {
                  const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                  return (
                    <article
                      key={rev.id}
                      className="rounded-3xl border border-hills-border bg-white p-5 shadow-soft space-y-3.5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={`h-4 w-4 ${
                                    s <= rev.rating
                                      ? 'fill-amber-400 text-amber-400'
                                      : 'text-stone-200'
                                  }`}
                                />
                              ))}
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                rev.isApproved
                                  ? 'border border-emerald-200 bg-hills-green-soft text-hills-forest'
                                  : 'border border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {rev.isApproved ? (
                                <CheckCircle2 className="h-3 w-3 text-hills-green" />
                              ) : (
                                <Clock className="h-3 w-3 text-amber-600" />
                              )}
                              {rev.statusLabel}
                            </span>
                            {rev.productName ? (
                              <span className="rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-[11px] font-semibold text-hills-secondary">
                                {rev.productName}
                              </span>
                            ) : null}
                            {rev.orderNumber ? (
                              <span className="rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-[11px] font-semibold text-hills-secondary">
                                Order #{rev.orderNumber}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-hills-muted">
                            Submitted {formatDate(rev.createdAt)}
                          </p>
                        </div>
                      </div>

                      {rev.comment ? (
                        <p className="text-sm leading-relaxed text-hills-text">{rev.comment}</p>
                      ) : (
                        <p className="text-xs italic text-hills-muted">
                          Rated {rev.rating} out of 5 stars.
                        </p>
                      )}

                      {mediaSrc && rev.mediaType === 'PHOTO' ? (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(mediaSrc)}
                          className="overflow-hidden rounded-2xl border border-hills-border bg-hills-canvas"
                        >
                          <img
                            src={mediaSrc}
                            alt="Your review photo"
                            className="max-h-48 w-auto object-cover"
                          />
                        </button>
                      ) : null}

                      {mediaSrc && rev.mediaType === 'VIDEO' ? (
                        <div className="max-w-sm overflow-hidden rounded-2xl border border-hills-border bg-black">
                          <video src={mediaSrc} controls playsInline preload="metadata" className="max-h-52 w-full" />
                        </div>
                      ) : null}

                      {rev.adminReply ? (
                        <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/65 p-3.5 text-xs">
                          <p className="font-bold text-hills-forest">
                            Reply from Organic HILLS™
                            {rev.repliedAt ? ` · ${formatDate(rev.repliedAt)}` : ''}
                          </p>
                          <p className="mt-1 leading-relaxed text-hills-secondary">
                            {rev.adminReply}
                          </p>
                        </div>
                      ) : !rev.isApproved ? (
                        <p className="text-xs text-hills-muted">
                          Our Organic HILLS™ team reviews submissions quickly before publishing them
                          to the community wall.
                        </p>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Photo Lightbox */}
      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="relative max-h-[88vh] max-w-3xl" onClick={(e) => e.stopPropagation()}>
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
              alt="Customer review photo"
              className="max-h-[82vh] w-auto rounded-2xl object-contain"
            />
          </div>
        </div>
      ) : null}
    </StoreShell>
  );
}

export default function ReviewsPage() {
  return (
    <Suspense
      fallback={
        <StoreShell>
          <div className="space-y-4">
            <div className="h-44 animate-pulse rounded-4xl bg-hills-subtle" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-40 animate-pulse rounded-3xl bg-hills-subtle" />
              ))}
            </div>
          </div>
        </StoreShell>
      }
    >
      <ReviewsPageContent />
    </Suspense>
  );
}
