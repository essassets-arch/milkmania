'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  Clock,
  Image as ImageIcon,
  MessageSquarePlus,
  MessageSquareQuote,
  Package,
  ShieldCheck,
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
  const shouldOpenComposer = searchParams.get('compose') === '1' || Boolean(initialOrderId);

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
      setFormErr(err instanceof Error ? err.message : 'Could not submit your review right now.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetFilters = () => {
    setRatingFilter(0);
    setMediaOnly(false);
    setProductFilter('');
    setPublicPage(1);
  };

  const hasActiveFilter = ratingFilter > 0 || mediaOnly || Boolean(productFilter);
  const totalCount = summary?.totalCount ?? reviews.length;
  const averageRating =
    summary && summary.totalCount > 0 ? summary.averageRating.toFixed(1) : null;

  return (
    <StoreShell mainClassName="w-full flex-1 bg-white">
      {/* Full-Width Warm Ivory Editorial Header + Live Rating Breakdown */}
      <section className="w-full border-b border-[#EAE0D3] bg-[#FAF7F1] py-8 sm:py-12">
        <div className="mx-auto grid max-w-[1380px] grid-cols-1 items-center gap-8 px-4 sm:px-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-7">
            <h1 className="oh-editorial-heading text-3xl sm:text-[42px] sm:leading-[1.12]">
              Customer Reviews &amp; Stories
            </h1>
            <p className="max-w-xl text-xs leading-relaxed text-[#52463D] sm:text-sm">
              Read honest morning feedback from Organic HILLS™ households, see real ratings for our
              daily Gir cow A2 milk and bilona ghee, or share your family&apos;s experience.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleOpenComposer}
                className="btn-terra inline-flex min-h-[44px] items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm sm:text-sm"
              >
                <MessageSquarePlus className="h-4 w-4" />
                {composerOpen ? 'Hide Review Form' : 'Write a Review'}
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#00422B]">
                <ShieldCheck className="h-4 w-4 text-[#056340]" />
                100% Verified Household Feedback
              </span>
            </div>
          </div>

          {/* Sculpted Rating Breakdown Panel (No Blank "0 reviews" Flash While Loading) */}
          <div className="rounded-3xl border border-[#E5D9C8] bg-white p-5 shadow-[0_14px_38px_-24px_rgba(35,26,19,0.16)] sm:p-6 lg:col-span-5">
            {loadingPublic && !summary ? (
              <div className="flex items-center gap-5 py-2">
                <div className="h-20 w-24 animate-pulse rounded-2xl bg-[#FAF7F1]" />
                <div className="flex-1 space-y-2.5">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <div key={n} className="h-2.5 w-full animate-pulse rounded-full bg-[#FAF7F1]" />
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-5">
                <div className="shrink-0 border-b border-[#EFE7DC] pb-4 text-center sm:border-b-0 sm:border-r sm:pb-0 sm:pr-5">
                  <p className="font-display text-4xl font-semibold tabular-nums text-[#00422B] sm:text-[44px]">
                    {averageRating ?? '5.0'}
                  </p>
                  <div className="mt-1 flex items-center justify-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`h-3.5 w-3.5 ${
                          averageRating && s <= Math.round(Number(averageRating))
                            ? 'fill-[#D49A2A] text-[#D49A2A]'
                            : totalCount === 0
                              ? 'fill-[#E8C478] text-[#E8C478]'
                              : 'text-[#DDD2C2]'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-[11px] font-semibold text-[#5A4E44]">
                    {totalCount > 0
                      ? `${totalCount} verified ${totalCount === 1 ? 'review' : 'reviews'}`
                      : 'Fresh community wall'}
                  </p>
                </div>

                <div className="flex-1 space-y-1.5">
                  {(['5', '4', '3', '2', '1'] as const).map((starKey) => {
                    const count = summary?.ratingBreakdown?.[starKey] ?? 0;
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    const active = ratingFilter === Number(starKey);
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
                        className={`flex w-full items-center gap-2 rounded-lg px-1.5 py-0.5 text-left text-[11px] font-semibold transition ${
                          active
                            ? 'bg-[#FAF7F1] text-[#00422B]'
                            : 'text-[#5A4E44] hover:text-[#00422B]'
                        }`}
                      >
                        <span className="w-6 shrink-0 font-bold text-[#00422B]">{starKey}★</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#F2EBE1]">
                          <div
                            className="h-full rounded-full bg-[#D49A2A] transition-all duration-300"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="w-5 shrink-0 text-right tabular-nums text-[#6D6358]">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Main Content Workspace */}
      <div className="mx-auto max-w-[1380px] space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        {/* Success Feedback Banner */}
        {formMsg ? (
          <div className="flex items-start justify-between gap-3 rounded-2xl border border-[#056340]/30 bg-[#E7F4EE] px-5 py-4 text-xs font-semibold text-[#00422B] sm:text-sm">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#056340]" />
              <div>
                <p>{formMsg}</p>
                <p className="mt-0.5 text-xs font-normal text-[#4A4038]">
                  Track your review status and any official reply from Organic HILLS™ under{' '}
                  <strong>My Reviews</strong> below.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setFormMsg(null)}
              aria-label="Dismiss message"
              className="rounded-lg p-1 text-[#00422B] hover:bg-white/60"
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
            className="space-y-5 rounded-3xl border border-[#056340]/30 bg-[#FAF7F1] p-5 shadow-sm sm:p-7"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="oh-editorial-heading text-2xl">
                  Share Your Organic HILLS™ Experience
                </h2>
                <p className="mt-0.5 text-xs text-[#52463D]">
                  Your feedback goes directly to our farm care team and appears once verified.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-[#E2D5C5] bg-white text-[#52463D] hover:bg-[#FAF7F1]"
                aria-label="Close review form"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!user ? (
              <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-[#E5D9C8] bg-white p-4 sm:flex-row sm:items-center">
                <p className="text-xs font-semibold text-[#161514]">
                  Sign in with your mobile number so we can verify your review and connect it to
                  your Organic HILLS™ household account.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal({ step: 'PHONE' })}
                  className="btn-terra shrink-0 rounded-full px-5 py-2 text-xs font-bold"
                >
                  Sign In to Review
                </button>
              </div>
            ) : (
              <>
                <div className="rounded-2xl border border-[#E5D9C8] bg-white p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#5A4E44]">
                      Overall Rating *
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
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
                                ? 'fill-[#D49A2A] text-[#D49A2A]'
                                : 'text-[#DDD2C2]'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="ml-2 rounded-full bg-[#FAF7F1] px-3 py-1 text-xs font-extrabold text-[#00422B] ring-1 ring-[#E5D9C8]">
                        {rating} / 5 · {RATING_LABELS[rating]}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#00422B]">
                      What are you reviewing? (Optional)
                    </label>
                    <div className="relative">
                      <select
                        value={selectedProductId}
                        onChange={(e) => setSelectedProductId(e.target.value)}
                        className="w-full appearance-none rounded-2xl border border-[#E2D5C5] bg-white py-2.5 pl-3.5 pr-9 text-xs font-semibold text-[#161514] focus:border-[#056340] focus:outline-none sm:text-sm"
                      >
                        <option value="">Daily Farm Milk &amp; Overall Service</option>
                        {products.map((prod) => (
                          <option key={prod.id} value={prod.id}>
                            {prod.name} ({prod.unitLabel})
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A4E44]" />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#00422B]">
                      Link to one of your orders (Optional)
                    </label>
                    <div className="relative">
                      <select
                        value={selectedOrderId}
                        onChange={(e) => handleOrderSelect(e.target.value)}
                        className="w-full appearance-none rounded-2xl border border-[#E2D5C5] bg-white py-2.5 pl-3.5 pr-9 text-xs font-semibold text-[#161514] focus:border-[#056340] focus:outline-none sm:text-sm"
                      >
                        <option value="">Not linked to a specific order</option>
                        {myOrders.map((ord) => (
                          <option key={ord.id} value={ord.id}>
                            Order #{ord.orderNumber} · {ord.totalAmountFormatted} ({ord.statusLabel}
                            )
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5A4E44]" />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-bold text-[#00422B]">
                    Your Experience
                  </label>
                  <textarea
                    rows={4}
                    maxLength={1000}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Share how the morning milk freshness, thick malai, delivery timing, or A2 ghee tasted for your family..."
                    className="w-full rounded-2xl border border-[#E2D5C5] bg-white px-4 py-3 text-sm text-[#161514] placeholder:text-[#7D7368] focus:border-[#056340] focus:outline-none"
                  />
                  <p className="mt-1 text-right text-[11px] text-[#6D6358]">
                    {comment.length} / 1000 characters
                  </p>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#E2D5C5] bg-white px-4 py-2.5 text-xs font-bold text-[#00422B] hover:border-[#056340]">
                        <Camera className="h-4 w-4 text-[#056340]" />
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
                          className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-hills-danger hover:bg-red-100"
                        >
                          <X className="h-3.5 w-3.5" />
                          Remove
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="submit"
                      disabled={submitting}
                      className="btn-terra rounded-full px-6 py-2.5 text-xs font-bold shadow-sm disabled:opacity-60 sm:text-sm"
                    >
                      {submitting ? 'Submitting Review...' : 'Submit Verified Review'}
                    </button>
                  </div>

                  {mediaPreviewUrl && mediaFile ? (
                    <div className="max-w-xs overflow-hidden rounded-2xl border border-[#E5D9C8] bg-white p-2">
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

        {/* Unified Controls Toolbar (Tabs + Filters + Custom-Chevron Product Selector) */}
        <div className="space-y-3 rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1]/80 p-3.5 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTab('COMMUNITY')}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition sm:text-[13px] ${
                  activeTab === 'COMMUNITY'
                    ? 'bg-[#00422B] text-white shadow-sm'
                    : 'border border-[#E5D9C8] bg-white text-[#4E463E] hover:border-[#056340]/50 hover:text-[#00422B]'
                }`}
              >
                <Star className="h-3.5 w-3.5" />
                Community Reviews{summary ? ` (${totalCount})` : ''}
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
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition sm:text-[13px] ${
                  activeTab === 'MY'
                    ? 'bg-[#00422B] text-white shadow-sm'
                    : 'border border-[#E5D9C8] bg-white text-[#4E463E] hover:border-[#056340]/50 hover:text-[#00422B]'
                }`}
              >
                <MessageSquareQuote className="h-3.5 w-3.5" />
                My Reviews{user ? ` (${myReviews.length})` : ''}
              </button>
            </div>

            {activeTab === 'COMMUNITY' ? (
              <div className="relative sm:w-60">
                <select
                  aria-label="Filter reviews by product"
                  value={productFilter}
                  onChange={(e) => {
                    setProductFilter(e.target.value);
                    setPublicPage(1);
                  }}
                  className="min-h-[40px] w-full appearance-none rounded-full border border-[#E2D5C5] bg-white py-2 pl-4 pr-9 text-xs font-bold text-[#161514] focus:border-[#056340] focus:outline-none"
                >
                  <option value="">All Products &amp; Milk</option>
                  {products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5A4E44]" />
              </div>
            ) : null}
          </div>

          {activeTab === 'COMMUNITY' ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EAE0D3]/80 pt-3">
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
                      ? 'bg-[#056340] text-white'
                      : 'border border-[#E5D9C8] bg-white text-[#52463D] hover:border-[#056340]/45 hover:text-[#00422B]'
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
                      ? 'bg-[#056340] text-white'
                      : 'border border-[#E5D9C8] bg-white text-[#52463D] hover:border-[#056340]/45 hover:text-[#00422B]'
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
                        ? 'bg-[#D49A2A] text-white'
                        : 'border border-[#E5D9C8] bg-white text-[#52463D] hover:border-[#D49A2A]/70 hover:text-[#00422B]'
                    }`}
                  >
                    {star}★
                  </button>
                ))}
              </div>

              {hasActiveFilter ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-bold text-[#A03315] underline underline-offset-4 hover:text-[#056340]"
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* TAB 1: COMMUNITY REVIEWS */}
        {activeTab === 'COMMUNITY' ? (
          <div className="space-y-6">
            {loadingPublic ? (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((n) => (
                  <div key={n} className="h-52 animate-pulse rounded-3xl bg-[#FAF7F1]" />
                ))}
              </div>
            ) : reviews.length === 0 ? (
              <div className="space-y-3 rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] p-10 text-center">
                <p className="oh-editorial-heading text-2xl">
                  No published reviews match this filter yet
                </p>
                <p className="text-xs text-[#5A4E44] sm:text-sm">
                  {hasActiveFilter
                    ? 'Try clearing your filters or browse all household feedback.'
                    : 'Be the first household to share your Organic HILLS™ morning experience.'}
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-2">
                  {hasActiveFilter ? (
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] hover:bg-[#056340] hover:text-white"
                    >
                      Show All Reviews
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    Write a Review
                  </button>
                </div>
              </div>
            ) : reviews.length === 1 ? (
              /* Balanced 12-Column Spotlight When 1 Review Exists (Zero Empty Columns) */
              <div className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                {reviews.map((rev) => {
                  const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                  const initial = (rev.customerName || 'O').trim().charAt(0).toUpperCase();
                  return (
                    <article
                      key={rev.id}
                      className="flex flex-col justify-between space-y-5 rounded-3xl border border-[#E5D9C8] bg-white p-6 shadow-[0_14px_40px_-24px_rgba(35,26,19,0.16)] sm:p-8 lg:col-span-7"
                    >
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#00422B] font-display text-base font-medium italic text-[#E8C478]">
                              {initial}
                            </span>
                            <div>
                              <p className="text-sm font-extrabold text-[#161514]">
                                {rev.customerName}
                              </p>
                              <p className="text-xs text-[#6D6358]">{formatDate(rev.createdAt)}</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((s) => (
                              <Star
                                key={s}
                                className={`h-4 w-4 ${
                                  s <= rev.rating
                                    ? 'fill-[#D49A2A] text-[#D49A2A]'
                                    : 'text-[#DDD2C2]'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F4EE] px-3 py-1 text-[11px] font-bold text-[#00422B]">
                            <ShieldCheck className="h-3.5 w-3.5 text-[#056340]" />
                            {rev.isVerifiedPurchase ? 'Verified Order' : 'Verified Family'}
                          </span>
                          {rev.productName ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-3 py-1 text-[11px] font-semibold text-[#52463D]">
                              <Package className="h-3.5 w-3.5 text-[#056340]" />
                              {rev.productName}
                            </span>
                          ) : null}
                        </div>

                        <blockquote className="font-display text-xl italic leading-relaxed text-[#00422B] sm:text-2xl">
                          &ldquo;
                          {rev.comment || `Rated ${rev.rating} out of 5 stars for Organic HILLS™.`}
                          &rdquo;
                        </blockquote>

                        {mediaSrc && rev.mediaType === 'PHOTO' ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(mediaSrc)}
                            className="group relative block max-w-md overflow-hidden rounded-2xl border border-[#E5D9C8] bg-[#FAF7F1]"
                          >
                            <img
                              src={mediaSrc}
                              alt={`Photo shared by ${rev.customerName}`}
                              className="h-52 w-full object-cover transition duration-300 group-hover:scale-105"
                            />
                            <span className="absolute bottom-2.5 right-2.5 rounded-full bg-black/65 px-2.5 py-1 text-[10px] font-semibold text-white">
                              Tap to zoom
                            </span>
                          </button>
                        ) : null}

                        {mediaSrc && rev.mediaType === 'VIDEO' ? (
                          <div className="max-w-md overflow-hidden rounded-2xl border border-[#E5D9C8] bg-black">
                            <video
                              src={mediaSrc}
                              controls
                              playsInline
                              preload="metadata"
                              className="max-h-56 w-full"
                            />
                          </div>
                        ) : null}
                      </div>

                      {rev.adminReply ? (
                        <div className="rounded-2xl border border-[#056340]/20 bg-[#E7F4EE]/60 p-4 text-xs">
                          <p className="font-bold text-[#00422B]">Reply from Organic HILLS™</p>
                          <p className="mt-1 leading-relaxed text-[#3A3530]">{rev.adminReply}</p>
                        </div>
                      ) : null}
                    </article>
                  );
                })}

                {/* Editorial Share-Your-Story Companion Card */}
                <div className="flex flex-col justify-center gap-5 rounded-3xl border border-[#0D5239] bg-gradient-to-br from-[#003F29] via-[#013422] to-[#002618] p-6 text-white shadow-[0_20px_48px_-24px_rgba(0,45,28,0.55)] sm:p-8 lg:col-span-5">
                  <div className="space-y-2.5">
                    <h2 className="font-display text-2xl font-medium italic text-white sm:text-3xl">
                      Share Your Family&apos;s Morning Story
                    </h2>
                    <p className="text-xs leading-relaxed text-emerald-100/85 sm:text-sm">
                      Receiving our daily A2 Gir cow milk or cooking with our wooden-bilona ghee?
                      Your honest words help neighbourhood families choose pure, honest dairy.
                    </p>
                  </div>

                  <ul className="space-y-2 border-y border-white/15 py-4 text-xs font-medium text-emerald-50/90">
                    {[
                      'Attach a photo or short video of your morning malai or ghee',
                      'Every review is verified against real Organic HILLS™ households',
                      'Direct response from our farm care team',
                    ].map((pt) => (
                      <li key={pt} className="flex items-start gap-2">
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#E8C478]" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleOpenComposer}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#F7E8C8] px-6 py-2.5 text-xs font-extrabold text-[#003321] shadow-sm transition hover:bg-white"
                    >
                      <MessageSquarePlus className="h-4 w-4" />
                      Write a Review
                    </button>
                    <Link
                      href="/milk-plan"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-2.5 text-xs font-bold text-white transition hover:bg-white/20"
                    >
                      Try Daily A2 Milk
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 gap-5 ${
                  reviews.length === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-3'
                }`}
              >
                {reviews.map((rev) => {
                  const mediaSrc = resolveStoreMediaUrl(rev.mediaUrl);
                  const initial = (rev.customerName || 'O').trim().charAt(0).toUpperCase();
                  return (
                    <article
                      key={rev.id}
                      className="flex flex-col justify-between space-y-3.5 rounded-3xl border border-[#EAE0D3] bg-white p-5 shadow-[0_8px_28px_-20px_rgba(35,26,19,0.16)] transition duration-300 hover:border-[#C9B39B]"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#00422B] font-display text-sm font-medium italic text-[#E8C478]">
                              {initial}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-[#161514]">
                                {rev.customerName}
                              </p>
                              <p className="text-[11px] text-[#6D6358]">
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
                                    ? 'fill-[#D49A2A] text-[#D49A2A]'
                                    : 'text-[#DDD2C2]'
                                }`}
                              />
                            ))}
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F4EE] px-2.5 py-0.5 text-[10px] font-bold text-[#00422B]">
                            <ShieldCheck className="h-3 w-3 text-[#056340]" />
                            {rev.isVerifiedPurchase ? 'Verified Order' : 'Verified Family'}
                          </span>
                          {rev.productName ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-2.5 py-0.5 text-[10px] font-semibold text-[#52463D]">
                              <Package className="h-3 w-3 text-[#056340]" />
                              {rev.productName}
                            </span>
                          ) : null}
                        </div>

                        {rev.comment ? (
                          <p className="text-sm leading-relaxed text-[#3A3530]">
                            &ldquo;{rev.comment}&rdquo;
                          </p>
                        ) : (
                          <p className="text-xs italic text-[#6D6358]">
                            Rated {rev.rating} out of 5 stars.
                          </p>
                        )}

                        {mediaSrc && rev.mediaType === 'PHOTO' ? (
                          <button
                            type="button"
                            onClick={() => setLightboxUrl(mediaSrc)}
                            className="group relative block w-full overflow-hidden rounded-2xl border border-[#E5D9C8] bg-[#FAF7F1]"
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
                          <div className="overflow-hidden rounded-2xl border border-[#E5D9C8] bg-black">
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
                        <div className="rounded-2xl border border-[#056340]/20 bg-[#E7F4EE]/60 p-3 text-xs">
                          <p className="font-bold text-[#00422B]">Reply from Organic HILLS™</p>
                          <p className="mt-1 leading-relaxed text-[#3A3530]">{rev.adminReply}</p>
                        </div>
                      ) : null}
                    </article>
                  );
                })}
              </div>
            )}

            {publicMeta.totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#EAE0D3] bg-[#FAF7F1] px-5 py-3.5 text-xs">
                <span className="font-medium text-[#52463D]">
                  Showing {(publicMeta.page - 1) * publicMeta.limit + 1}–
                  {Math.min(publicMeta.page * publicMeta.limit, publicMeta.total)} of{' '}
                  {publicMeta.total} reviews
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={publicPage <= 1}
                    onClick={() => setPublicPage((p) => Math.max(1, p - 1))}
                    className="rounded-full border border-[#E2D5C5] bg-white px-4 py-1.5 font-bold text-[#00422B] hover:border-[#056340] disabled:opacity-45"
                  >
                    Previous
                  </button>
                  <span className="font-semibold tabular-nums text-[#161514]">
                    Page {publicMeta.page} of {publicMeta.totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={publicPage >= publicMeta.totalPages}
                    onClick={() => setPublicPage((p) => Math.min(publicMeta.totalPages, p + 1))}
                    className="rounded-full border border-[#E2D5C5] bg-white px-4 py-1.5 font-bold text-[#00422B] hover:border-[#056340] disabled:opacity-45"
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
              <div className="space-y-3 rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] p-10 text-center">
                <p className="oh-editorial-heading text-2xl">
                  Sign in to view your submitted reviews
                </p>
                <p className="text-xs text-[#5A4E44]">
                  Track verification status and read replies from our Organic HILLS™ care team.
                </p>
                <button
                  type="button"
                  onClick={() => openAuthModal({ step: 'PHONE' })}
                  className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm"
                >
                  Sign In With Mobile
                </button>
              </div>
            ) : loadingMine ? (
              <div className="space-y-3">
                {[1, 2].map((n) => (
                  <div key={n} className="h-32 animate-pulse rounded-3xl bg-[#FAF7F1]" />
                ))}
              </div>
            ) : myReviews.length === 0 ? (
              <div className="space-y-3 rounded-3xl border border-[#E5D9C8] bg-[#FAF7F1] p-10 text-center">
                <p className="oh-editorial-heading text-2xl">
                  You haven&apos;t written a review yet
                </p>
                <p className="text-xs text-[#5A4E44]">
                  Tell us about your daily farm milk or recent farm store orders.
                </p>
                <div className="flex flex-wrap justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={handleOpenComposer}
                    className="btn-terra inline-flex items-center gap-2 rounded-full px-6 py-2.5 text-xs font-bold shadow-sm"
                  >
                    <MessageSquarePlus className="h-4 w-4" />
                    Write Your First Review
                  </button>
                  <Link
                    href="/orders"
                    className="inline-flex items-center gap-2 rounded-full border border-[#056340]/45 bg-white px-5 py-2.5 text-xs font-bold text-[#056340] hover:bg-[#056340] hover:text-white"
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
                      className="space-y-3.5 rounded-3xl border border-[#EAE0D3] bg-white p-6 shadow-sm"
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
                                      ? 'fill-[#D49A2A] text-[#D49A2A]'
                                      : 'text-[#DDD2C2]'
                                  }`}
                                />
                              ))}
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                rev.isApproved
                                  ? 'border border-emerald-200 bg-[#E7F4EE] text-[#00422B]'
                                  : 'border border-amber-200 bg-amber-50 text-amber-800'
                              }`}
                            >
                              {rev.isApproved ? (
                                <CheckCircle2 className="h-3 w-3 text-[#056340]" />
                              ) : (
                                <Clock className="h-3 w-3 text-amber-600" />
                              )}
                              {rev.statusLabel}
                            </span>
                            {rev.productName ? (
                              <span className="rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#52463D]">
                                {rev.productName}
                              </span>
                            ) : null}
                            {rev.orderNumber ? (
                              <span className="rounded-full border border-[#E5D9C8] bg-[#FAF7F1] px-2.5 py-0.5 text-[11px] font-semibold text-[#52463D]">
                                Order #{rev.orderNumber}
                              </span>
                            ) : null}
                          </div>
                          <p className="text-[11px] text-[#6D6358]">
                            Submitted {formatDate(rev.createdAt)}
                          </p>
                        </div>
                      </div>

                      {rev.comment ? (
                        <p className="text-sm leading-relaxed text-[#3A3530]">{rev.comment}</p>
                      ) : (
                        <p className="text-xs italic text-[#6D6358]">
                          Rated {rev.rating} out of 5 stars.
                        </p>
                      )}

                      {mediaSrc && rev.mediaType === 'PHOTO' ? (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(mediaSrc)}
                          className="overflow-hidden rounded-2xl border border-[#E5D9C8] bg-[#FAF7F1]"
                        >
                          <img
                            src={mediaSrc}
                            alt="Your review photo"
                            className="max-h-48 w-auto object-cover"
                          />
                        </button>
                      ) : null}

                      {mediaSrc && rev.mediaType === 'VIDEO' ? (
                        <div className="max-w-sm overflow-hidden rounded-2xl border border-[#E5D9C8] bg-black">
                          <video
                            src={mediaSrc}
                            controls
                            playsInline
                            preload="metadata"
                            className="max-h-52 w-full"
                          />
                        </div>
                      ) : null}

                      {rev.adminReply ? (
                        <div className="rounded-2xl border border-[#056340]/20 bg-[#E7F4EE]/65 p-3.5 text-xs">
                          <p className="font-bold text-[#00422B]">
                            Reply from Organic HILLS™
                            {rev.repliedAt ? ` · ${formatDate(rev.repliedAt)}` : ''}
                          </p>
                          <p className="mt-1 leading-relaxed text-[#3A3530]">{rev.adminReply}</p>
                        </div>
                      ) : !rev.isApproved ? (
                        <p className="text-xs text-[#6D6358]">
                          Our Organic HILLS™ team verifies submissions quickly before publishing
                          them to the community wall.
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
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
        <StoreShell mainClassName="w-full flex-1 bg-white">
          <div className="mx-auto max-w-[1380px] space-y-6 px-4 py-12 sm:px-6">
            <div className="h-44 animate-pulse rounded-3xl bg-[#FAF7F1]" />
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-48 animate-pulse rounded-3xl bg-[#FAF7F1]" />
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
