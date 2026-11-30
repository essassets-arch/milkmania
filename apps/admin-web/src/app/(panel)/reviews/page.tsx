'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, Star } from 'lucide-react';
import { reviewsApi, type AdminReviewDto } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function ReviewsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<AdminReviewDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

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

  const handleModerate = async (review: AdminReviewDto) => {
    try {
      await reviewsApi.moderate(review.id, !review.isApproved);
      showToast(review.isApproved ? 'Review hidden from storefront.' : 'Review published.');
      await loadReviews();
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.userMessage : 'Could not update review.', 'error');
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
            Approve or hide customer ratings with photo and video attachments
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadReviews()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadReviews()} /> : null}

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="No customer reviews yet"
          description="Photo and video reviews submitted by customers appear here for moderation."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {items.map((r) => (
            <div key={r.id} className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-3">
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
                {Array.from({ length: r.rating }).map((_, idx) => (
                  <Star key={idx} className="h-4 w-4 fill-amber-400" />
                ))}
                <span className="ml-1 text-xs font-bold text-hills-text">{r.rating} / 5</span>
                {r.mediaType !== 'NONE' ? (
                  <span className="ml-2 rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green">
                    {r.mediaType === 'VIDEO' ? 'Video Attached' : 'Photo Attached'}
                  </span>
                ) : null}
              </div>
              {r.comment ? <p className="text-sm text-hills-secondary">{r.comment}</p> : null}
              <button
                type="button"
                onClick={() => void handleModerate(r)}
                className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
              >
                {r.isApproved ? 'Hide Review' : 'Publish Review'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
