import React from 'react';
import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react';

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="overflow-hidden rounded-xl border border-hills-border bg-hills-surface">
      <div className="border-b border-hills-border bg-hills-subtle/60 px-4 py-3">
        <div className="h-4 w-40 animate-pulse rounded bg-hills-border/80" />
      </div>
      <div className="divide-y divide-hills-border">
        {Array.from({ length: rows }).map((_, r) => (
          <div
            key={r}
            className="grid gap-4 px-4 py-3.5"
            style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}
          >
            {Array.from({ length: cols }).map((__, c) => (
              <div key={c} className="h-4 animate-pulse rounded bg-hills-subtle" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-hills-border bg-hills-surface px-6 py-10 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-full bg-hills-subtle text-hills-brown">
        {icon ?? <Inbox className="h-5 w-5" />}
      </div>
      <h3 className="mt-3 text-base font-semibold text-hills-text">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-hills-secondary">{description}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex items-center gap-2 rounded-lg bg-hills-green px-4 py-2 text-sm font-medium text-white shadow-sm transition hover:bg-hills-green-hover"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorBanner({
  title = 'Could not load this section right now',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-xl border border-red-200 bg-red-50/90 p-4 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-hills-danger" />
        <div>
          <p className="text-sm font-semibold text-red-950">{title}</p>
          <p className="mt-0.5 text-sm text-red-800">{message}</p>
        </div>
      </div>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-900 shadow-sm hover:bg-red-50"
        >
          <RefreshCw className="h-4 w-4" />
          Try again
        </button>
      ) : null}
    </div>
  );
}
