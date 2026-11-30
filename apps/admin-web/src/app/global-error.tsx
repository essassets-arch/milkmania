'use client';

import React from 'react';

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body className="flex min-h-screen items-center justify-center bg-[#FAF8F4] p-6 text-[#231A13]">
        <div className="w-full max-w-md rounded-2xl border border-[#E4DDD3] bg-white p-6 text-center shadow-sm">
          <h1 className="text-lg font-semibold">We could not show this page</h1>
          <p className="mt-2 text-sm text-[#5C4A3B]">
            Please try refreshing the page in a moment.
          </p>
          <button
            type="button"
            onClick={() => reset()}
            className="mt-5 rounded-lg bg-[#0E7A3E] px-4 py-2 text-sm font-medium text-white hover:bg-[#095E2F]"
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
