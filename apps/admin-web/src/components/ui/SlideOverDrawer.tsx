'use client';

import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, X } from 'lucide-react';

export function SlideOverDrawer({
  open,
  onClose,
  title,
  subtitle,
  children,
  footer,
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
    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div
      className="fixed inset-0 z-[70] !m-0 flex h-dvh w-screen flex-col bg-hills-surface"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      {/* Sticky Edge-to-Edge Full-Screen Header */}
      <header className="shrink-0 border-b border-hills-border bg-hills-surface">
        <div className="flex w-full items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Back to list"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text transition hover:bg-hills-subtle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hills-green sm:text-sm"
            >
              <ArrowLeft className="h-4 w-4 text-hills-green" />
              <span>Back</span>
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold tracking-tight text-hills-text sm:text-xl">
                {title}
              </h2>
              {subtitle ? (
                <p className="mt-0.5 truncate text-xs text-hills-secondary sm:text-sm">
                  {subtitle}
                </p>
              ) : null}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close panel"
            className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-muted transition hover:bg-hills-subtle hover:text-hills-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-hills-green"
          >
            <X className="h-4 w-4" />
            <span className="hidden sm:inline">Close</span>
          </button>
        </div>
      </header>

      {/* Edge-to-Edge Full-Width Scrollable Form Body */}
      <div className="no-scrollbar flex-1 overflow-y-auto overscroll-contain bg-hills-surface">
        <div className="w-full px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </div>
      </div>

      {/* Optional Sticky Edge-to-Edge Footer */}
      {footer ? (
        <footer className="shrink-0 border-t border-hills-border bg-hills-canvas/60">
          <div className="w-full px-4 py-3.5 sm:px-6 lg:px-8">
            {footer}
          </div>
        </footer>
      ) : null}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(content, document.body);
  }
  return content;
}
