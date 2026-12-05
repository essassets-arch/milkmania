'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, RefreshCw, Search, Star, Trash2, X } from 'lucide-react';
import { reviewsApi, type AdminReviewDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { resolveAdminMediaUrl } from '@/lib/env';
import { formatIstDateTime } from '@/lib/format';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function ReviewsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<AdminReviewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'HIDDEN'>('ALL');
  const [ratingFilter, setRatingFilter] = useState<number>(0);

  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const [lightboxCaption, setLightboxCaption] = useState<string>('');
  const [deleteTarget, setDeleteTarget] = useState<AdminReviewDto | null>(null);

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
    const hidden = total - published;
    const avg =
      total > 0 ? (items.reduce((acc, r) => acc + r.rating, 0) / total).toFixed(1) : '—';
    return { total, published, hidden, avg };
  }, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((r) => {
      if (statusFilter === 'PUBLISHED' && !r.isApproved) return false;
      if (statusFilter === 'HIDDEN' && r.isApproved) return false;
      if (ratingFilter > 0 && r.rating !== ratingFilter) return false;
      if (
        q &&
        !r.customerName.toLowerCase().includes(q) &&
        !r.customerPhone.toLowerCase().includes(q) &&
        !(r.comment ?? '').toLowerCase().includes(q)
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
      showToast(review.isApproved ? 'Review hidden from storefront.' : 'Review published.');
      await loadReviews();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update review.',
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
            Customer Photo &amp; Video Reviews
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Preview customer photos &amp; videos, publish to storefront, or remove spam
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
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Published on Store</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">{summary.published}</p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
          <p className="text-xs text-hills-secondary">Hidden</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-muted">{summary.hidden}</p>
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
            placeholder="Search by customer name, phone, or comment..."
            className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(['ALL', 'PUBLISHED', 'HIDDEN'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                statusFilter === tab
                  ? 'bg-hills-green text-white'
                  : 'border border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {tab === 'ALL' ? 'All' : tab === 'PUBLISHED' ? 'Published' : 'Hidden'}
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
              ? 'Photo and video reviews submitted by customers on the storefront appear here for moderation.'
              : 'Try adjusting your search or filter selections.'
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((r) => {
            const mediaSrc = resolveAdminMediaUrl(r.mediaUrl);
            const isBusy = busyId === r.id;
            return (
              <div
                key={r.id}
                className="flex flex-col justify-between rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-3"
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
                      label={r.isApproved ? 'Published' : 'Hidden'}
                      tone={r.isApproved ? 'green' : 'neutral'}
                    />
                  </div>

                  <div className="flex items-center gap-1 text-amber-500">
                    {Array.from({ length: 5 }).map((_, idx) => (
                      <Star
                        key={idx}
                        className={`h-4 w-4 ${
                          idx < r.rating ? 'fill-amber-400 text-amber-400' : 'text-stone-300'
                        }`}
                      />
                    ))}
                    <span className="ml-1 text-xs font-bold text-hills-text">{r.rating} / 5</span>
                    {r.mediaType !== 'NONE' ? (
                      <span className="ml-2 rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green">
                        {r.mediaType === 'VIDEO' ? 'Video' : 'Photo'}
                      </span>
                    ) : null}
                  </div>

                  {r.comment ? (
                    <p className="text-sm leading-relaxed text-hills-secondary">{r.comment}</p>
                  ) : null}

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
                </div>

                <div className="flex items-center justify-between gap-2 border-t border-hills-border pt-3">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleModerate(r)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
                  >
                    {r.isApproved ? (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Hide from Store
                      </>
                    ) : (
                      <>
                        <Eye className="h-3.5 w-3.5 text-hills-green" />
                        Publish to Store
                      </>
                    )}
                  </button>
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
