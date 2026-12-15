'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, ExternalLink, XCircle } from 'lucide-react';
import { ApiClientError, generateIdempotencyKey } from '@/lib/api-client';
import { P2P_STATUS_LABELS } from '@/lib/copy';
import { p2pApi } from '@/lib/finance-api';
import { useAuthority } from '@/lib/use-authority';
import { formatIstDateTime } from '@/lib/format';
import type { P2pPaymentDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge, p2pTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { ReceiptZoomViewer } from './ReceiptZoomViewer';

export function PaymentReviewDrawer({
  payment,
  onClose,
  onUpdated,
}: {
  payment: P2pPaymentDto | null;
  onClose: () => void;
  onUpdated: (updated: P2pPaymentDto) => void;
}) {
  const { showToast } = useToast();
  const { canEdit, syncIfAuthorityError } = useAuthority();
  const allowReview = canEdit('finance_payments');
  const [note, setNote] = useState('');
  const [attemptKey, setAttemptKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [rejectOpen, setRejectOpen] = useState(false);

  useEffect(() => {
    if (payment) {
      setNote('');
      setAttemptKey(generateIdempotencyKey(`fin_app_${payment.id}`));
      setRejectOpen(false);
    }
  }, [payment]);

  const handleApprove = async () => {
    if (!payment || submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const updated = await p2pApi.approve(
        payment.id,
        note.trim() || undefined,
        attemptKey,
      );
      showToast('Payment approved and added to customer balance.');
      onUpdated(updated);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        showToast(err.userMessage, 'info');
        try {
          const fresh = await p2pApi.getById(payment.id);
          onUpdated(fresh);
        } catch {
          // ignore
        }
      } else {
        syncIfAuthorityError(err);
        showToast(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not approve this payment.',
          'error',
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const handleReject = async (reason: string) => {
    if (!payment || submittingRef.current || submitting) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const updated = await p2pApi.reject(payment.id, reason);
      showToast('Payment marked as not approved.');
      setRejectOpen(false);
      onUpdated(updated);
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        showToast(err.userMessage, 'info');
        setRejectOpen(false);
        try {
          const fresh = await p2pApi.getById(payment.id);
          onUpdated(fresh);
        } catch {
          // ignore
        }
      } else {
        syncIfAuthorityError(err);
        showToast(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not update payment status.',
          'error',
        );
      }
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  return (
    <>
      <SlideOverDrawer
        open={Boolean(payment)}
        onClose={onClose}
        title={payment ? `Payment Check · ${payment.amountFormatted}` : 'Payment Check'}
        subtitle={
          payment
            ? `${payment.customer.fullName} · ${payment.customer.phone}`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {payment ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  label={P2P_STATUS_LABELS[payment.status]}
                  tone={p2pTone(payment.status)}
                />
                {payment.isOverridden ? (
                  <StatusBadge label="Admin updated" tone="brown" />
                ) : null}
              </div>
              <Link
                href={`/accounts/${payment.customerId}`}
                className="inline-flex items-center gap-1 text-xs font-semibold text-hills-green hover:underline"
              >
                View customer ledger
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>

            <ReceiptZoomViewer
              paymentId={payment.id}
              customerName={payment.customer.fullName}
            />

            <div className="grid grid-cols-1 gap-3 rounded-xl border border-hills-border bg-white p-4 text-sm sm:grid-cols-2">
              <div>
                <p className="text-xs text-hills-muted">Customer Reference Note</p>
                <p className="mt-0.5 font-medium text-hills-text">
                  {payment.referenceNote || 'No note provided'}
                </p>
              </div>
              <div>
                <p className="text-xs text-hills-muted">Current Customer Balance</p>
                <p className="mt-0.5 font-semibold tabular-nums text-hills-text">
                  {payment.customer.balanceFormatted}
                </p>
              </div>
              <div>
                <p className="text-xs text-hills-muted">Uploaded On</p>
                <p className="mt-0.5 text-hills-secondary">
                  {formatIstDateTime(payment.createdAt)}
                </p>
              </div>
            </div>

            {/* Finance Decision History */}
            {payment.reviewedAt ? (
              <div className="rounded-xl border border-hills-border bg-white p-4 text-sm space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  {payment.reviewedByUser?.role === 'SUPER_ADMIN'
                    ? 'Super Admin Decision'
                    : 'Finance Team Decision'}
                </p>
                <p className="text-hills-text">
                  Reviewed by{' '}
                  <strong>{payment.reviewedByUser?.fullName ?? 'Finance Team'}</strong>{' '}
                  on {formatIstDateTime(payment.reviewedAt)}
                </p>
                {payment.reviewReason ? (
                  <p className="text-xs text-hills-secondary">
                    Note: {payment.reviewReason}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Super Admin Override History (always shown when isOverridden) */}
            {payment.isOverridden ? (
              <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-sm space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  Admin Override History
                </p>
                <p className="text-hills-text">
                  Super Admin{' '}
                  <strong>{payment.overriddenByUser?.fullName ?? 'Admin'}</strong>{' '}
                  changed this payment from{' '}
                  <strong>{payment.originalStatusLabel ?? 'Previous'}</strong> to{' '}
                  <strong>{P2P_STATUS_LABELS[payment.status]}</strong> on{' '}
                  {formatIstDateTime(payment.overriddenAt)}.
                </p>
                {payment.overrideReason ? (
                  <p className="text-xs text-amber-950">
                    Reason: {payment.overrideReason}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Pending Review Actions */}
            {payment.status === 'PENDING_REVIEW' && allowReview ? (
              <div className="rounded-2xl border border-hills-border bg-hills-canvas/70 p-4 space-y-3">
                <div>
                  <label
                    htmlFor="fin-approve-note"
                    className="block text-xs font-medium text-hills-secondary"
                  >
                    Approval note (optional)
                  </label>
                  <input
                    id="fin-approve-note"
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Verified UTR match in bank statement"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleApprove()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {submitting ? 'Approving...' : 'Approve Payment'}
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => setRejectOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-hills-danger hover:bg-red-50 disabled:opacity-60"
                  >
                    <XCircle className="h-4 w-4" />
                    Not Approve
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      <ConfirmDialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        onConfirm={(reason) => void handleReject(reason)}
        isSubmitting={submitting}
        title="Mark this payment as not approved?"
        description="The customer's balance will not be credited, and they will see your reason."
        confirmLabel="Mark Not Approved"
        tone="danger"
        requireReason
        reasonLabel="Reason"
      />
    </>
  );
}
