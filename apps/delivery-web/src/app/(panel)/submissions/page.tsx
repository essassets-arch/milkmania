'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { deliveryApi, type SubmittedCustomer } from '@/lib/delivery-api';

export default function MySubmissionsPage() {
  const [items, setItems] = useState<SubmittedCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await deliveryApi.listMySubmissions({ limit: 50 });
      setItems(res.items);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load your submitted customer requests.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            My Customer Requests
          </h1>
          <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
            Track Super Admin approval status for customers you submitted
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
        >
          <RefreshCw className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-hills-danger">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="h-36 animate-pulse rounded-2xl bg-hills-subtle" />
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-hills-border bg-white p-10 text-center text-sm text-hills-muted">
          You have not submitted any new customer requests yet.
        </div>
      ) : (
        <div className="space-y-3">
          {items.map((c) => (
            <div
              key={c.id}
              className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-hills-text">{c.fullName}</h2>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                    c.approvalStatus === 'APPROVED'
                      ? 'bg-hills-green-soft text-hills-green'
                      : c.approvalStatus === 'REJECTED'
                        ? 'bg-red-50 text-hills-danger'
                        : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {c.approvalStatusLabel}
                </span>
              </div>
              <p className="text-xs text-hills-secondary">
                {c.phone} · {c.addressLine}
              </p>
              {c.zone ? (
                <p className="text-xs font-medium text-hills-green">
                  Assigned Area: {c.zone.name}
                </p>
              ) : null}
              {c.rejectionReason ? (
                <p className="text-xs text-hills-danger">
                  Reason: {c.rejectionReason}
                </p>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
