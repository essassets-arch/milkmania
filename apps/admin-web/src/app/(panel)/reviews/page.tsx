'use client';

import React, { Suspense, useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Camera,
  CheckCircle2,
  EyeOff,
  Film,
  MessageSquareReply,
  Package,
  Receipt,
  RefreshCw,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  addonsApi,
  reviewsApi,
  type AdminReviewDto,
  type AdminReviewSummaryDto,
} from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { resolveAdminMediaUrl } from '@/lib/env';
import { formatIstDateTime } from '@/lib/format';
import type { AddonProductDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

type StatusTab = 'ALL' | 'PENDING' | 'PUBLISHED' | 'UNREPLIED';

const STATUS_TAB_LABELS: Record<StatusTab, string> = {
  ALL: 'All reviews',
  PENDING: 'Waiting approval',
  PUBLISHED: 'Published',
  UNREPLIED: 'Needs reply',
};

function ReviewsPageContent() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { isSuperAdmin, canEdit } = useAuthority();
  const canEditReview = canEdit('admin_reviews');

  const statusFilter: StatusTab = (() => {
    const raw = (searchParams.get('status') ?? '').toUpperCase();
    if (raw === 'PENDING' || raw === 'HIDDEN') return 'PENDING';
    if (raw === 'PUBLISHED' || raw === 'APPROVED') return 'PUBLISHED';
    if (raw === 'UNREPLIED') return 'UNREPLIED';
    return 'ALL';
  })();
  const ratingFilter = Math.min(5, Math.max(0, Number(searchParams.get('rating') ?? '0') || 0));
  const productFilter = searchParams.get('productId') ?? '';
  const searchQuery = searchParams.get('search') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  const updateParams = useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (
          v === undefined ||
          v === '' ||
          (k === 'page' && Number(v) === 1) ||
          (k === 'status' && v === 'ALL') ||
          (k === 'rating' && Number(v) === 0)
        ) {
          sp.delete(k);
        } else {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const [items, setItems] = useState<AdminReviewDto[]>([]);
  const [summary, setSummary] = useState<AdminReviewSummaryDto>({
    total: 0,
    publishedCount: 0,
    pendingCount: 0,
    unrepliedCount: 0,
    averageRating: 0,
  });
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [products, setProducts] = useState<AddonProductDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [selectedReview, setSelectedReview] = useState<AdminReviewDto | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxCaption, setLightboxCaption] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<AdminReviewDto | null>(null);

  const notifyBadgeRefresh = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('oh-badges-refresh'));
    }
  };

  useEffect(() => {
    const c = new AbortController();
    void addonsApi
      .list({ limit: 100 }, c.signal)
      .then((res) => setProducts(res.items ?? []))
      .catch(() => {
        // Non-blocking catalog dropdown fetch
      });
    return () => c.abort();
  }, []);

  const loadReviews = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await reviewsApi.list(
          {
            page,
            limit,
            status: statusFilter !== 'ALL' ? statusFilter : undefined,
            rating: ratingFilter > 0 ? ratingFilter : undefined,
            productId: productFilter || undefined,
            search: searchQuery || undefined,
          },
          signal,
        );
        setItems(res.items ?? []);
        if (res.summary) {
          setSummary(res.summary);
        }
        setMeta(
          res.meta ?? {
            page,
            limit,
            total: res.items?.length ?? 0,
            totalPages: (res.items?.length ?? 0) > 0 ? 1 : 0,
          },
        );
        setSelectedReview((prev) => {
          if (!prev) return null;
          const refreshed = (res.items ?? []).find((item) => item.id === prev.id);
          return refreshed ?? prev;
        });
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Could not load reviews.');
      } finally {
        setLoading(false);
      }
    },
    [page, limit, statusFilter, ratingFilter, productFilter, searchQuery],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadReviews(c.signal);
    return () => c.abort();
  }, [loadReviews]);

  useEffect(() => {
    if (!lightboxUrl) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxUrl(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxUrl]);

  const openManageReview = (review: AdminReviewDto) => {
    setSelectedReview(review);
    setReplyDraft(review.adminReply ?? '');
  };

  const handleModerate = async (review: AdminReviewDto) => {
    if (busyId) return;
    setBusyId(review.id);
    try {
      const nextApproved = !review.isApproved;
      await reviewsApi.moderate(review.id, nextApproved);
      showToast(
        nextApproved
          ? 'Review approved and published on the Customer Website.'
          : 'Review hidden from the Customer Website.',
      );
      setSelectedReview((prev) =>
        prev && prev.id === review.id ? { ...prev, isApproved: nextApproved } : prev,
      );
      await loadReviews();
      notifyBadgeRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update review status.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSaveReply = async (review: AdminReviewDto, nextText: string) => {
    if (busyId) return;
    setBusyId(review.id);
    try {
      const res = await reviewsApi.reply(review.id, nextText);
      showToast(res.message || 'Official reply saved.');
      setReplyDraft(res.adminReply ?? '');
      setSelectedReview((prev) =>
        prev && prev.id === review.id
          ? {
              ...prev,
              adminReply: res.adminReply,
              repliedAt: res.repliedAt,
              repliedByName: res.repliedByName,
            }
          : prev,
      );
      await loadReviews();
      notifyBadgeRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save reply right now.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    try {
      await reviewsApi.remove(deleteTarget.id);
      showToast('Review permanently deleted.');
      if (selectedReview?.id === deleteTarget.id) {
        setSelectedReview(null);
      }
      setDeleteTarget(null);
      await loadReviews();
      notifyBadgeRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not delete review.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const chips: ActiveFilterChip[] = [];
  if (statusFilter !== 'ALL') {
    chips.push({
      key: 'status',
      label: `Status: ${STATUS_TAB_LABELS[statusFilter]}`,
      onRemove: () => updateParams({ status: undefined, page: 1 }),
    });
  }
  if (ratingFilter > 0) {
    chips.push({
      key: 'rating',
      label: `Rating: ${ratingFilter} ${ratingFilter === 1 ? 'Star' : 'Stars'}`,
      onRemove: () => updateParams({ rating: undefined, page: 1 }),
    });
  }
  if (productFilter) {
    const matchedProductLabel =
      productFilter === '__GENERAL__'
        ? 'Daily Milk / General'
        : (products.find((p) => p.id === productFilter)?.name ?? 'Selected product');
    chips.push({
      key: 'productId',
      label: `Product: ${matchedProductLabel}`,
      onRemove: () => updateParams({ productId: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<AdminReviewDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (r) => r.customerName,
      render: (r) => (
        <div className="min-w-[150px]">
          <p className="font-semibold text-hills-text">{r.customerName}</p>
          <p className="text-xs text-hills-secondary">{r.customerPhone}</p>
          <p className="mt-0.5 text-[11px] text-hills-muted">{formatIstDateTime(r.createdAt)}</p>
        </div>
      ),
    },
    {
      key: 'product',
      header: 'Product / Order',
      sortValue: (r) => r.productName ?? 'Daily Milk / Store',
      render: (r) => (
        <div className="space-y-1 min-w-[150px]">
          {r.productName ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-hills-green-soft/60 px-2.5 py-0.5 text-xs font-semibold text-hills-green">
              <Package className="h-3 w-3 shrink-0" />
              {r.productName}
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-xs font-medium text-hills-secondary">
              Daily Milk / Store
            </span>
          )}
          {r.orderNumber ? (
            <div>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-hills-muted">
                <Receipt className="h-3 w-3 text-hills-green" />
                Order #{r.orderNumber}
              </span>
            </div>
          ) : null}
        </div>
      ),
    },
    {
      key: 'review',
      header: 'Rating & Feedback',
      sortValue: (r) => r.rating,
      render: (r) => (
        <div className="max-w-md space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-0.5">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Star
                  key={idx}
                  className={`h-3.5 w-3.5 ${
                    idx < r.rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                  }`}
                />
              ))}
            </div>
            <span className="text-xs font-bold tabular-nums text-hills-text">{r.rating} / 5</span>
            {r.mediaType === 'PHOTO' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green">
                <Camera className="h-3 w-3" />
                Photo
              </span>
            ) : r.mediaType === 'VIDEO' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green">
                <Film className="h-3 w-3" />
                Video
              </span>
            ) : null}
          </div>
          {r.comment ? (
            <p className="line-clamp-2 text-xs leading-relaxed text-hills-secondary sm:text-sm">
              {r.comment}
            </p>
          ) : (
            <p className="text-xs italic text-hills-muted">No written comment</p>
          )}
        </div>
      ),
    },
    {
      key: 'reply',
      header: 'Official Reply',
      sortValue: (r) => (r.adminReply ? 1 : 0),
      render: (r) => (
        <div className="max-w-[220px]">
          {r.adminReply ? (
            <div className="space-y-0.5">
              <p className="line-clamp-2 text-xs text-hills-text">{r.adminReply}</p>
              {r.repliedAt ? (
                <p className="text-[10px] text-hills-green font-medium">
                  Replied {formatIstDateTime(r.repliedAt)}
                </p>
              ) : null}
            </div>
          ) : (
            <span className="text-xs text-hills-muted">No reply yet</span>
          )}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Website Status',
      sortValue: (r) => (r.isApproved ? 1 : 0),
      render: (r) => (
        <StatusBadge
          label={r.isApproved ? 'Published' : 'Waiting for approval'}
          tone={r.isApproved ? 'green' : 'amber'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => {
        const isBusy = busyId === r.id;
        return (
          <div
            className="flex flex-wrap items-center justify-end gap-1.5"
            onClick={(e) => e.stopPropagation()}
          >
            {canEditReview ? (
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void handleModerate(r)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition disabled:opacity-60 ${
                  r.isApproved
                    ? 'border border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
                    : 'bg-hills-green text-white hover:bg-hills-green-hover'
                }`}
              >
                {r.isApproved ? (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    Hide
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve
                  </>
                )}
              </button>
            ) : null}

            <button
              type="button"
              disabled={isBusy}
              onClick={() => openManageReview(r)}
              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
            >
              <MessageSquareReply className="h-3.5 w-3.5 text-hills-green" />
              {canEditReview ? (r.adminReply ? 'View / Edit' : 'Reply') : 'View'}
            </button>

            {isSuperAdmin ? (
              <button
                type="button"
                disabled={isBusy}
                aria-label={`Delete review by ${r.customerName}`}
                title="Delete review"
                onClick={() => setDeleteTarget(r)}
                className="inline-flex items-center justify-center rounded-lg border border-red-200 bg-red-50 p-1.5 text-hills-danger hover:bg-red-100 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        );
      },
    },
  ];

  const selectedMediaSrc = selectedReview ? resolveAdminMediaUrl(selectedReview.mediaUrl) : null;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Customer Reviews &amp; Replies
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Approve customer ratings to publish them on the website and product cards, inspect
            photos/videos, and post official Organic HILLS™ replies
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReviews()}
          className="inline-flex items-center gap-1.5 self-start rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium hover:bg-hills-subtle sm:self-auto"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Total Reviews</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">{summary.total}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-medium text-amber-900">Waiting for Approval</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-800">
            {summary.pendingCount}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Published on Website</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
            {summary.publishedCount}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Average Rating</p>
          <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums text-amber-600">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            {summary.total > 0 ? summary.averageRating.toFixed(1) : '—'}
          </p>
        </div>
      </div>

      {/* Status Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'ALL', label: `All (${summary.total})` },
            { id: 'PENDING', label: `Waiting Approval (${summary.pendingCount})` },
            { id: 'PUBLISHED', label: `Published (${summary.publishedCount})` },
            { id: 'UNREPLIED', label: `Needs Reply (${summary.unrepliedCount})` },
          ] as Array<{ id: StatusTab; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => updateParams({ status: tab.id, page: 1 })}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === tab.id
                ? 'border-hills-green bg-hills-green text-white'
                : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Search + Product & Rating Dropdowns */}
      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={(val) => updateParams({ search: val || undefined, page: 1 })}
        searchPlaceholder="Search customer, phone, product, order #, or comment..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter reviews by product"
            value={productFilter}
            onChange={(e) => updateParams({ productId: e.target.value || undefined, page: 1 })}
            className="min-w-[190px] rounded-lg border border-hills-border bg-white px-3 py-2 text-xs font-medium text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
          >
            <option value="">All Products &amp; Milk</option>
            <option value="__GENERAL__">Daily Milk / General Store</option>
            {products.map((prod) => (
              <option key={prod.id} value={prod.id}>
                {prod.name} ({prod.unitLabel})
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by star rating"
            value={ratingFilter}
            onChange={(e) =>
              updateParams({ rating: Number(e.target.value) || undefined, page: 1 })
            }
            className="rounded-lg border border-hills-border bg-white px-3 py-2 text-xs font-medium text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
          >
            <option value={0}>All Ratings</option>
            <option value={5}>5 Stars</option>
            <option value={4}>4 Stars</option>
            <option value={3}>3 Stars</option>
            <option value={2}>2 Stars</option>
            <option value={1}>1 Star</option>
          </select>
        </div>
      </SearchFilterBar>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadReviews()} /> : null}

      {/* Paginated Reviews Table */}
      {loading && items.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : items.length === 0 ? (
        <EmptyState
          title={summary.total === 0 ? 'No customer reviews yet' : 'No matching reviews'}
          description={
            summary.total === 0
              ? 'Reviews submitted by customers on the storefront appear here for approval and replies.'
              : 'Try adjusting your search, status tab, product, or star rating filter.'
          }
          actionLabel={chips.length > 0 || searchQuery ? 'Clear filters' : undefined}
          onAction={
            chips.length > 0 || searchQuery ? () => router.replace(pathname) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={items}
          rowKey={(r) => r.id}
          onRowClick={openManageReview}
          meta={meta}
          onPageChange={(p) => updateParams({ page: p })}
          onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
        />
      )}

      {/* Full-Screen Review Detail, Media & Official Reply Workspace */}
      <SlideOverDrawer
        open={Boolean(selectedReview)}
        onClose={() => setSelectedReview(null)}
        title={selectedReview ? `Review by ${selectedReview.customerName}` : 'Customer Review'}
        subtitle={
          selectedReview
            ? `${selectedReview.customerPhone} · Submitted ${formatIstDateTime(selectedReview.createdAt)}`
            : undefined
        }
        footer={
          selectedReview ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {isSuperAdmin ? (
                <button
                  type="button"
                  disabled={busyId === selectedReview.id}
                  onClick={() => setDeleteTarget(selectedReview)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-sm font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-60"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete Review
                </button>
              ) : (
                <span />
              )}

              {canEditReview ? (
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={busyId === selectedReview.id}
                    onClick={() => void handleModerate(selectedReview)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition disabled:opacity-60 ${
                      selectedReview.isApproved
                        ? 'border border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
                        : 'bg-hills-green text-white hover:bg-hills-green-hover'
                    }`}
                  >
                    {selectedReview.isApproved ? (
                      <>
                        <EyeOff className="h-4 w-4" />
                        Hide from Website
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Approve &amp; Publish to Website
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === selectedReview.id || !replyDraft.trim()}
                    onClick={() => void handleSaveReply(selectedReview, replyDraft)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-hills-brown px-5 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                    Save Official Reply
                  </button>
                </div>
              ) : null}
            </div>
          ) : null
        }
      >
        {selectedReview ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left: Review Content & Media */}
            <div className="space-y-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hills-border bg-hills-canvas/60 p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Star
                        key={idx}
                        className={`h-5 w-5 ${
                          idx < selectedReview.rating
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-stone-300'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-sm font-bold text-hills-text">
                    {selectedReview.rating} / 5
                  </span>
                  {selectedReview.productName ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-hills-green">
                      <Package className="h-3.5 w-3.5" />
                      {selectedReview.productName}
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-hills-border bg-white px-2.5 py-0.5 text-xs font-medium text-hills-secondary">
                      Daily Milk / Store
                    </span>
                  )}
                  {selectedReview.orderNumber ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-white px-2.5 py-0.5 text-xs font-semibold text-hills-secondary">
                      <Receipt className="h-3.5 w-3.5 text-hills-green" />
                      Order #{selectedReview.orderNumber}
                    </span>
                  ) : null}
                </div>
                <StatusBadge
                  label={selectedReview.isApproved ? 'Published on Website' : 'Waiting for approval'}
                  tone={selectedReview.isApproved ? 'green' : 'amber'}
                />
              </div>

              <div className="rounded-2xl border border-hills-border bg-white p-5 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-hills-muted">
                  Customer Feedback
                </p>
                {selectedReview.comment ? (
                  <p className="text-sm leading-relaxed text-hills-text whitespace-pre-wrap">
                    {selectedReview.comment}
                  </p>
                ) : (
                  <p className="text-sm italic text-hills-muted">
                    Customer submitted a star rating without a written comment.
                  </p>
                )}
              </div>

              {selectedMediaSrc && selectedReview.mediaType === 'PHOTO' ? (
                <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-hills-muted">
                    Attached Photo
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLightboxUrl(selectedMediaSrc);
                      setLightboxCaption(
                        `${selectedReview.customerName} (${selectedReview.rating}/5)`,
                      );
                    }}
                    className="group relative block w-full overflow-hidden rounded-xl border border-hills-border bg-hills-canvas text-left"
                  >
                    <img
                      src={selectedMediaSrc}
                      alt={`Review photo by ${selectedReview.customerName}`}
                      className="max-h-96 w-full object-contain bg-hills-canvas"
                    />
                    <span className="absolute bottom-3 right-3 rounded-lg bg-black/65 px-3 py-1 text-xs font-medium text-white">
                      Click to enlarge
                    </span>
                  </button>
                </div>
              ) : selectedMediaSrc && selectedReview.mediaType === 'VIDEO' ? (
                <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-2.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-hills-muted">
                    Attached Video
                  </p>
                  <div className="overflow-hidden rounded-xl border border-hills-border bg-black">
                    <video
                      controls
                      preload="metadata"
                      src={selectedMediaSrc}
                      className="max-h-96 w-full"
                    />
                  </div>
                </div>
              ) : null}
            </div>

            {/* Right: Official Organic HILLS™ Reply Panel */}
            <div className="space-y-4 lg:col-span-5">
              <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/35 p-5 space-y-3.5">
                <div>
                  <h3 className="text-sm font-bold text-hills-text">
                    Official Organic HILLS™ Reply
                  </h3>
                  <p className="mt-0.5 text-xs text-hills-secondary">
                    Visible to the customer in &ldquo;My Reviews&rdquo; and on the public website
                    once this review is published.
                  </p>
                </div>

                {selectedReview.adminReply ? (
                  <div className="rounded-xl border border-emerald-200 bg-white p-3.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-hills-green">
                        Current Published Reply
                        {selectedReview.repliedByName ? ` · ${selectedReview.repliedByName}` : ''}
                      </span>
                      {selectedReview.repliedAt ? (
                        <span className="text-[11px] text-hills-muted">
                          {formatIstDateTime(selectedReview.repliedAt)}
                        </span>
                      ) : null}
                    </div>
                    <p className="leading-relaxed text-hills-secondary">
                      {selectedReview.adminReply}
                    </p>
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="review-official-reply"
                    className="block text-xs font-semibold text-hills-text"
                  >
                    {selectedReview.adminReply ? 'Update Reply' : 'Write Reply'}
                  </label>
                  <textarea
                    id="review-official-reply"
                    rows={5}
                    maxLength={1000}
                    value={replyDraft}
                    onChange={(e) => setReplyDraft(e.target.value)}
                    placeholder="Thank the customer for their kind words or address their feedback clearly..."
                    className="mt-1.5 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-hills-muted">
                    <span>{replyDraft.length} / 1000 characters</span>
                    {selectedReview.adminReply ? (
                      <button
                        type="button"
                        disabled={busyId === selectedReview.id}
                        onClick={() => void handleSaveReply(selectedReview, '')}
                        className="font-semibold text-hills-danger hover:underline disabled:opacity-50"
                      >
                        Clear Reply
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Photo Lightbox */}
      {lightboxUrl ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[80] flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-3xl space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-medium text-white/90">
              <span>{lightboxCaption}</span>
              <button
                type="button"
                aria-label="Close photo"
                onClick={() => setLightboxUrl(null)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 text-white hover:bg-white/25"
              >
                <X className="h-4 w-4" />
                Close
              </button>
            </div>
            <img
              src={lightboxUrl}
              alt={lightboxCaption}
              className="max-h-[82vh] w-auto rounded-2xl object-contain bg-black"
            />
          </div>
        </div>
      ) : null}

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        title="Delete customer review?"
        description={
          deleteTarget
            ? `This will permanently remove the ${deleteTarget.rating}-star review by ${deleteTarget.customerName} along with any attached photo or video.`
            : ''
        }
        confirmLabel="Delete Permanently"
        tone="danger"
        isSubmitting={Boolean(deleteTarget && busyId === deleteTarget.id)}
      />
    </div>
  );
}

export default function AdminReviewsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={6} />}>
      <ReviewsPageContent />
    </Suspense>
  );
}
