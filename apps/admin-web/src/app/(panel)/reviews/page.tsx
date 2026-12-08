'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  EyeOff,
  MessageSquareReply,
  Package,
  Receipt,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { reviewsApi, type AdminReviewDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { resolveAdminMediaUrl } from '@/lib/env';
import { formatIstDateTime } from '@/lib/format';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type StatusTab = 'ALL' | 'PENDING' | 'PUBLISHED' | 'UNREPLIED';

function ReviewsPageContent() {
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const initialFilter = (() => {
    const raw = (searchParams.get('status') ?? '').toUpperCase();
    if (raw === 'PENDING' || raw === 'HIDDEN') return 'PENDING';
    if (raw === 'PUBLISHED') return 'PUBLISHED';
    if (raw === 'UNREPLIED') return 'UNREPLIED';
    return 'ALL';
  })();

  const [items, setItems] = useState<AdminReviewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusTab>(initialFilter);
  const [ratingFilter, setRatingFilter] = useState<number>(0);

  const [replyOpenId, setReplyOpenId] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState<string>('');

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxCaption, setLightboxCaption] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<AdminReviewDto | null>(null);

  const notifyBadgeRefresh = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('oh-badges-refresh'));
    }
  };

  const loadReviews = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await reviewsApi.list(signal);
      setItems(res.items);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(err instanceof ApiClientError ? err.userMessage : 'Could not load reviews.');
    } finally {
      setLoading(false);
    }
  }, []);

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

  const summary = useMemo(() => {
    const total = items.length;
    const published = items.filter((r) => r.isApproved).length;
    const pending = total - published;
    const unreplied = items.filter((r) => !r.adminReply?.trim()).length;
    const avg =
      total > 0 ? (items.reduce((acc, r) => acc + r.rating, 0) / total).toFixed(1) : '—';
    return { total, published, pending, unreplied, avg };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (statusFilter === 'PUBLISHED' && !r.isApproved) return false;
      if (statusFilter === 'PENDING' && r.isApproved) return false;
      if (statusFilter === 'UNREPLIED' && Boolean(r.adminReply?.trim())) return false;
      if (ratingFilter > 0 && r.rating !== ratingFilter) return false;
      if (
        q &&
        !r.customerName.toLowerCase().includes(q) &&
        !r.customerPhone.toLowerCase().includes(q) &&
        !(r.comment ?? '').toLowerCase().includes(q) &&
        !(r.productName ?? '').toLowerCase().includes(q) &&
        !(r.orderNumber ?? '').toLowerCase().includes(q) &&
        !(r.adminReply ?? '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, search, statusFilter, ratingFilter]);

  const handleModerate = async (review: AdminReviewDto) => {
    if (busyId) return;
    setBusyId(review.id);
    try {
      await reviewsApi.moderate(review.id, !review.isApproved);
      showToast(
        review.isApproved
          ? 'Review hidden from storefront.'
          : 'Review approved and published to the storefront.',
      );
      await loadReviews();
      notifyBadgeRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update review.',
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
      setReplyOpenId(null);
      setReplyDraft('');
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Customer Reviews &amp; Replies
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Approve customer ratings, inspect linked orders &amp; photos/videos, and post official
            Organic HILLS™ replies
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReviews()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium hover:bg-hills-subtle"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Total Reviews</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">{summary.total}</p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-medium text-amber-900">Waiting for Approval</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-800">{summary.pending}</p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Published on Store</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
            {summary.published}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Average Rating</p>
          <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums text-amber-600">
            <Star className="h-5 w-5 fill-amber-400 text-amber-400" />
            {summary.avg}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search customer, phone, product, order #, or comment..."
            className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: 'ALL', label: `All (${summary.total})` },
              { key: 'PENDING', label: `Waiting Approval (${summary.pending})` },
              { key: 'PUBLISHED', label: `Published (${summary.published})` },
              { key: 'UNREPLIED', label: `Needs Reply (${summary.unreplied})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                statusFilter === tab.key
                  ? 'bg-hills-green text-white'
                  : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
          <select
            aria-label="Filter by star rating"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(Number(e.target.value))}
            className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text"
          >
            <option value={0}>All Ratings</option>
            <option value={5}>5 Stars</option>
            <option value={4}>4 Stars</option>
            <option value={3}>3 Stars</option>
            <option value={2}>2 Stars</option>
            <option value={1}>1 Star</option>
          </select>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadReviews()} /> : null}

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? 'No customer reviews yet' : 'No matching reviews'}
          description={
            items.length === 0
              ? 'Reviews submitted by customers on the storefront appear here for approval and replies.'
              : 'Try adjusting your search or filter selections.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((r) => {
            const mediaSrc = resolveAdminMediaUrl(r.mediaUrl);
            const isBusy = busyId === r.id;
            const isReplying = replyOpenId === r.id;
            return (
              <div
                key={r.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 space-y-3 ${
                  r.isApproved
                    ? 'border-hills-border bg-hills-surface'
                    : 'border-amber-200 bg-amber-50/30'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-hills-text">{r.customerName}</p>
                      <p className="text-xs text-hills-muted">
                        {r.customerPhone} · {formatIstDateTime(r.createdAt)}
                      </p>
                    </div>
                    <StatusBadge
                      label={r.isApproved ? 'Published' : 'Waiting for approval'}
                      tone={r.isApproved ? 'green' : 'amber'}
                    />
                  </div>

                  {/* Rating + Linked Product/Order chips */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex items-center gap-0.5 text-amber-500">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`h-4 w-4 ${
                            idx < r.rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-bold text-hills-text">{r.rating} / 5</span>
                    {r.mediaType !== 'NONE' ? (
                      <span className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green">
                        {r.mediaType === 'VIDEO' ? 'Video' : 'Photo'}
                      </span>
                    ) : null}
                    {r.productName ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-white px-2.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                        <Package className="h-3 w-3 text-hills-green" />
                        {r.productName}
                      </span>
                    ) : null}
                    {r.orderNumber ? (
                      <span className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-white px-2.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                        <Receipt className="h-3 w-3 text-hills-green" />
                        Order #{r.orderNumber}
                      </span>
                    ) : null}
                  </div>

                  {r.comment ? (
                    <p className="text-sm leading-relaxed text-hills-secondary">{r.comment}</p>
                  ) : (
                    <p className="text-xs italic text-hills-muted">No written comment added.</p>
                  )}

                  {mediaSrc && r.mediaType === 'PHOTO' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxUrl(mediaSrc);
                        setLightboxCaption(`${r.customerName} (${r.rating}/5)`);
                      }}
                      className="group relative block w-full overflow-hidden rounded-xl border border-hills-border bg-hills-canvas text-left"
                    >
                      <img
                        src={mediaSrc}
                        alt={`Review photo by ${r.customerName}`}
                        className="h-44 w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                      <span className="absolute bottom-2 right-2 rounded-lg bg-black/65 px-2.5 py-1 text-[11px] font-medium text-white">
                        Click to enlarge
                      </span>
                    </button>
                  ) : mediaSrc && r.mediaType === 'VIDEO' ? (
                    <div className="overflow-hidden rounded-xl border border-hills-border bg-black">
                      <video
                        controls
                        preload="metadata"
                        src={mediaSrc}
                        className="max-h-56 w-full"
                      />
                    </div>
                  ) : null}

                  {/* Existing Official Reply */}
                  {r.adminReply && !isReplying ? (
                    <div className="rounded-xl border border-emerald-200 bg-hills-green-soft/60 p-3 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-hills-forest">
                          Official Organic HILLS™ Reply
                          {r.repliedByName ? ` · ${r.repliedByName}` : ''}
                        </p>
                        {r.repliedAt ? (
                          <span className="text-[10px] text-hills-muted">
                            {formatIstDateTime(r.repliedAt)}
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-1 leading-relaxed text-hills-secondary">{r.adminReply}</p>
                    </div>
                  ) : null}

                  {/* Inline Reply Editor */}
                  {isReplying ? (
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2.5">
                      <label className="block text-xs font-semibold text-hills-text">
                        Official Reply (visible to the customer and on published reviews)
                      </label>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="Thank the customer or address their feedback..."
                        className="w-full rounded-xl border border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-text focus:border-hills-green focus:bg-white focus:outline-none"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isBusy || !replyDraft.trim()}
                            onClick={() => void handleSaveReply(r, replyDraft)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Save Reply
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => {
                              setReplyOpenId(null);
                              setReplyDraft('');
                            }}
                            className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-secondary hover:bg-hills-subtle"
                          >
                            Cancel
                          </button>
                        </div>
                        {r.adminReply ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleSaveReply(r, '')}
                            className="text-xs font-medium text-hills-danger hover:underline"
                          >
                            Clear reply
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-hills-border pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleModerate(r)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                        r.isApproved
                          ? 'border border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
                          : 'bg-hills-green text-white hover:bg-hills-green-hover'
                      }`}
                    >
                      {r.isApproved ? (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          Hide from Store
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve &amp; Publish
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (isReplying) {
                          setReplyOpenId(null);
                          setReplyDraft('');
                        } else {
                          setReplyOpenId(r.id);
                          setReplyDraft(r.adminReply ?? '');
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
                    >
                      <MessageSquareReply className="h-3.5 w-3.5 text-hills-green" />
                      {r.adminReply ? 'Edit Reply' : 'Reply'}
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setDeleteTarget(r)}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Photo Lightbox Modal */}
      {lightboxUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-3 py-2">
              <p className="text-xs font-semibold text-hills-text">{lightboxCaption}</p>
              <button
                type="button"
                aria-label="Close photo preview"
                onClick={() => setLightboxUrl(null)}
                className="rounded-lg p-1 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={lightboxUrl}
              alt={lightboxCaption}
              className="max-h-[78vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete customer review?"
        description={
          deleteTarget
            ? `Permanently delete ${deleteTarget.customerName}'s ${deleteTarget.rating}-star review and any attached photo/video? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Review"
        tone="danger"
        isSubmitting={Boolean(busyId)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

export default function ReviewsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={4} cols={4} />}>
      <ReviewsPageContent />
    </Suspense>
  );
}
