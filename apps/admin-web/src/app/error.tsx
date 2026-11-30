'use client';

import React from 'react';
import Link from 'next/link';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-hills-canvas p-6">
      <div className="w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-6 text-center shadow-sm">
        <h1 className="text-lg font-semibold text-hills-text">
          Something unexpected happened
        </h1>
        <p className="mt-2 text-sm text-hills-secondary">
          Please try loading this page again or go back to Overview.
        </p>
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-hills-green px-4 py-2 text-sm font-medium text-white hover:bg-hills-green-hover"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-hills-border bg-white px-4 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
          >
            Back to overview
          </Link>
        </div>
      </div>
    </div>
  );
}
