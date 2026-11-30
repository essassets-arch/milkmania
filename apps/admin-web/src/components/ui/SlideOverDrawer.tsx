'use client';

import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
  widthClass = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-hills-text/40 backdrop-blur-[1px] transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`relative z-10 flex h-full w-full ${widthClass} flex-col border-l border-hills-border bg-hills-surface shadow-2xl`}
      >
        <div className="flex items-start justify-between gap-4 border-b border-hills-border bg-hills-canvas/60 px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-hills-text">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-sm text-hills-secondary">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="rounded-lg p-1.5 text-hills-muted transition hover:bg-hills-subtle hover:text-hills-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hills-green"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>

        {footer ? (
          <div className="border-t border-hills-border bg-hills-canvas/60 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
