'use client';

import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  tone = 'danger',
  requireReason = false,
  reasonLabel = 'Reason',
  reasonPlaceholder = 'Write a short reason (at least 3 characters)',
  isSubmitting = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'primary';
  requireReason?: boolean;
  reasonLabel?: string;
  reasonPlaceholder?: string;
  isSubmitting?: boolean;
}) {
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setReason('');
      setError(null);
    }
  }, [open]);

  if (!open) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = reason.trim();
    if (requireReason && trimmed.length < 3) {
      setError('Please enter at least 3 characters.');
      return;
    }
    setError(null);
    await onConfirm(trimmed);
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div
        className="fixed inset-0 bg-hills-text/50 backdrop-blur-[1px]"
        onClick={() => (!isSubmitting ? onClose() : undefined)}
        aria-hidden="true"
      />
      <form
        onSubmit={submit}
        className="relative z-10 w-full max-w-md rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
                tone === 'danger'
                  ? 'bg-red-100 text-hills-danger'
                  : 'bg-hills-green-soft text-hills-green'
              }`}
            >
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-hills-text">{title}</h3>
              <p className="mt-1 text-sm text-hills-secondary">{description}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1 text-hills-muted hover:bg-hills-subtle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {requireReason ? (
          <div className="mt-4">
            <label
              htmlFor="fin-confirm-reason"
              className="block text-sm font-medium text-hills-text"
            >
              {reasonLabel} <span className="text-hills-danger">*</span>
            </label>
            <textarea
              id="fin-confirm-reason"
              rows={3}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                if (error) setError(null);
              }}
              placeholder={reasonPlaceholder}
              className="mt-1.5 w-full rounded-lg border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
            />
            {error ? (
              <p className="mt-1 text-xs font-medium text-hills-danger">{error}</p>
            ) : null}
          </div>
        ) : null}

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onClose}
            className="rounded-lg border border-hills-border bg-white px-4 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="submit"
            disabled={isSubmitting}
            className={`rounded-lg px-4 py-2 text-sm font-medium text-white shadow-sm disabled:opacity-60 ${
              tone === 'danger'
                ? 'bg-hills-danger hover:bg-red-800'
                : 'bg-hills-green hover:bg-hills-green-hover'
            }`}
          >
            {isSubmitting ? 'Saving...' : confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
