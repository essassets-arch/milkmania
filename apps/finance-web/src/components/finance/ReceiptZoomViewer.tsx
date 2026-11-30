'use client';

import React, { useEffect, useState } from 'react';
import { Maximize2, RefreshCw, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { p2pApi } from '@/lib/finance-api';

export function ReceiptZoomViewer({
  paymentId,
  customerName,
}: {
  paymentId: string;
  customerName: string;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [lightbox, setLightbox] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    setLoading(true);
    setErrorMsg(null);
    setZoom(1);
    setRotation(0);

    p2pApi
      .getScreenshotBlob(paymentId, controller.signal)
      .then((blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load receipt photo.',
        );
      })
      .finally(() => setLoading(false));

    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [paymentId, retryCount]);

  return (
    <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
          Uploaded Payment Receipt
        </p>
        {url ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))
              }
              aria-label="Zoom out receipt"
              className="rounded-lg border border-hills-border p-1.5 text-hills-secondary hover:bg-hills-subtle"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-1 text-xs font-medium tabular-nums text-hills-muted">
              {zoom}x
            </span>
            <button
              type="button"
              onClick={() =>
                setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))
              }
              aria-label="Zoom in receipt"
              className="rounded-lg border border-hills-border p-1.5 text-hills-secondary hover:bg-hills-subtle"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => (r + 90) % 360)}
              aria-label="Rotate receipt"
              className="rounded-lg border border-hills-border p-1.5 text-hills-secondary hover:bg-hills-subtle"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setLightbox(true)}
              aria-label="Open full-screen receipt"
              className="rounded-lg border border-hills-border p-1.5 text-hills-secondary hover:bg-hills-subtle"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ) : null}
      </div>

      <div className="flex min-h-[250px] items-center justify-center overflow-auto rounded-xl border border-hills-border bg-hills-canvas/60 p-3">
        {loading ? (
          <p className="text-xs text-hills-muted">Loading receipt photo...</p>
        ) : errorMsg ? (
          <div className="text-center space-y-2">
            <p className="text-xs text-hills-danger">{errorMsg}</p>
            <button
              type="button"
              onClick={() => setRetryCount((c) => c + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Try again
            </button>
          </div>
        ) : url ? (
          <img
            src={url}
            alt={`Payment receipt from ${customerName}`}
            onClick={() => setLightbox(true)}
            style={{
              transform: `scale(${zoom}) rotate(${rotation}deg)`,
              transition: 'transform 150ms ease',
            }}
            className="max-h-80 cursor-zoom-in rounded-lg object-contain"
          />
        ) : null}
      </div>

      {lightbox && url ? (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightbox(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Full size receipt photo"
        >
          <img
            src={url}
            alt="Full size payment receipt"
            className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
          />
        </div>
      ) : null}
    </div>
  );
}
