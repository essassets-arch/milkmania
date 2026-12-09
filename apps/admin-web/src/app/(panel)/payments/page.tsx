'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  CheckCircle2,
  RefreshCw,
  RotateCw,
  ShieldAlert,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { P2pPaymentStatus } from '@milkmania/shared';
import { p2pApi } from '@/lib/admin-api';
import { ApiClientError, generateIdempotencyKey } from '@/lib/api-client';
import { useAuth } from '@/lib/auth-context';
import { P2P_STATUS_LABELS } from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';
import type { P2pPaymentDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge, p2pTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const PAYMENT_TABS: Array<{ id: '' | P2pPaymentStatus; label: string }> = [
  { id: '', label: 'All payments' },
  { id: 'PENDING_REVIEW', label: 'Waiting for check' },
  { id: 'APPROVED', label: 'Approved' },
  { id: 'REJECTED', label: 'Not approved' },
];

function PaymentsInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { showToast } = useToast();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const statusFilter = (searchParams.get('status') ?? '') as '' | P2pPaymentStatus;
  const overriddenFilter = (searchParams.get('isOverridden') ?? '') as
    | ''
    | 'true'
    | 'false';
  const searchQuery = searchParams.get('search') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  const updateParams = useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === undefined || v === '' || (k === 'page' && v === 1)) {
          sp.delete(k);
        } else {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const [rows, setRows] = useState<P2pPaymentDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selected, setSelected] = useState<P2pPaymentDto | null>(null);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);
  const [receiptError, setReceiptError] = useState<string | null>(null);
  const [receiptRetryCount, setReceiptRetryCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const [approveNote, setApproveNote] = useState('');
  const [approveAttemptKey, setApproveAttemptKey] = useState('');
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const reviewingRef = useRef(false);

  const [overrideTargetDecision, setOverrideTargetDecision] = useState<
    'APPROVED' | 'REJECTED' | null
  >(null);
  const [overriding, setOverriding] = useState(false);
  const overridingRef = useRef(false);

  const loadPayments = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await p2pApi.list(
          {
            page,
            limit,
            search: searchQuery || undefined,
            status: statusFilter || undefined,
            isOverridden: overriddenFilter || undefined,
            sortBy: 'createdAt',
            sortOrder: 'desc',
          },
          signal,
        );
        setRows(res.items);
        setMeta(res.meta);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load payments right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, searchQuery, statusFilter, overriddenFilter],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadPayments(c.signal);
    return () => c.abort();
  }, [loadPayments]);

  // Fetch authenticated receipt blob when selected changes
  useEffect(() => {
    if (!selected) {
      setReceiptUrl(null);
      return;
    }

    const controller = new AbortController();
    let createdObjectUrl: string | null = null;
    setReceiptLoading(true);
    setReceiptError(null);
    setZoom(1);
    setRotation(0);
    setApproveNote('');
    setApproveAttemptKey(generateIdempotencyKey(`adm_app_${selected.id}`));
    setRejectOpen(false);

    p2pApi
      .getScreenshotBlob(selected.id, controller.signal)
      .then((blob) => {
        createdObjectUrl = URL.createObjectURL(blob);
        setReceiptUrl(createdObjectUrl);
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setReceiptError(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load receipt photo.',
        );
      })
      .finally(() => {
        setReceiptLoading(false);
      });

    return () => {
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [selected?.id, receiptRetryCount]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxOpen]);

  const notifyBadgesChanged = () => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('oh-badges-refresh'));
    }
  };

  const handleApprovePending = async () => {
    if (!selected || reviewingRef.current || reviewing) return;
    reviewingRef.current = true;
    setReviewing(true);
    try {
      const updated = await p2pApi.approve(
        selected.id,
        approveNote.trim() || undefined,
        approveAttemptKey || generateIdempotencyKey(`adm_app_${selected.id}`),
      );
      showToast(
        `Payment approved and ${updated.amountFormatted} added to ${updated.customer.fullName}'s balance.`,
      );
      setSelected(updated);
      setApproveNote('');
      notifyBadgesChanged();
      await loadPayments();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        showToast(err.userMessage, 'info');
        try {
          const fresh = await p2pApi.getById(selected.id);
          setSelected(fresh);
          notifyBadgesChanged();
          await loadPayments();
        } catch {
          // ignore
        }
      } else {
        showToast(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not approve this payment.',
          'error',
        );
      }
    } finally {
      reviewingRef.current = false;
      setReviewing(false);
    }
  };

  const handleRejectPending = async (reason: string) => {
    if (!selected || reviewingRef.current || reviewing) return;
    reviewingRef.current = true;
    setReviewing(true);
    try {
      const updated = await p2pApi.reject(selected.id, reason);
      showToast('Payment marked as not approved.');
      setRejectOpen(false);
      setSelected(updated);
      notifyBadgesChanged();
      await loadPayments();
    } catch (err) {
      if (err instanceof ApiClientError && err.statusCode === 409) {
        showToast(err.userMessage, 'info');
        setRejectOpen(false);
        try {
          const fresh = await p2pApi.getById(selected.id);
          setSelected(fresh);
          notifyBadgesChanged();
          await loadPayments();
        } catch {
          // ignore
        }
      } else {
        showToast(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not update payment status.',
          'error',
        );
      }
    } finally {
      reviewingRef.current = false;
      setReviewing(false);
    }
  };

  const handleOverrideConfirm = async (reason: string) => {
    if (!selected || !overrideTargetDecision || overridingRef.current || overriding) return;
    overridingRef.current = true;
    setOverriding(true);
    try {
      const key = generateIdempotencyKey(`ovr_${selected.id}`);
      const updated = await p2pApi.override(
        selected.id,
        { decision: overrideTargetDecision, reason },
        key,
      );
      showToast(
        `Payment updated to "${P2P_STATUS_LABELS[updated.status]}" and customer balance adjusted.`,
      );
      setOverrideTargetDecision(null);
      setSelected(updated);
      notifyBadgesChanged();
      await loadPayments();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not override payment decision.',
        'error',
      );
    } finally {
      overridingRef.current = false;
      setOverriding(false);
    }
  };

  const chips: ActiveFilterChip[] = [];
  if (statusFilter) {
    chips.push({
      key: 'status',
      label: `Status: ${P2P_STATUS_LABELS[statusFilter]}`,
      onRemove: () => updateParams({ status: undefined, page: 1 }),
    });
  }
  if (overriddenFilter) {
    chips.push({
      key: 'overridden',
      label: overriddenFilter === 'true' ? 'Admin updated' : 'Not overridden',
      onRemove: () => updateParams({ isOverridden: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<P2pPaymentDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (r) => r.customer.fullName,
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.customer.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.customer.phone}</p>
        </div>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (r) => r.amountMinor,
      render: (r) => <span className="font-semibold">{r.amountFormatted}</span>,
    },
    {
      key: 'note',
      header: 'Reference',
      sortValue: (r) => r.referenceNote ?? null,
      render: (r) => (
        <span className="text-sm text-hills-secondary">
          {r.referenceNote || '—'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => P2P_STATUS_LABELS[r.status] ?? r.statusLabel,
      render: (r) => (
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge
            label={P2P_STATUS_LABELS[r.status] ?? r.statusLabel}
            tone={p2pTone(r.status)}
          />
          {r.isOverridden ? (
            <StatusBadge label="Admin updated" tone="brown" />
          ) : null}
        </div>
      ),
    },
    {
      key: 'submitted',
      header: 'Submitted',
      sortValue: (r) => new Date(r.createdAt).getTime(),
      render: (r) => (
        <span className="text-xs text-hills-muted">
          {formatIstDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      key: 'act',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSelected(r);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
        >
          Inspect
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Payment Checks & Super Admin Override
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Inspect customer payment screenshots, approve or reject pending receipts, and override finalized decisions when needed
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {PAYMENT_TABS.map((t) => (
          <button
            key={t.id || 'all'}
            type="button"
            onClick={() => updateParams({ status: t.id || undefined, page: 1 })}
            className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === t.id
                ? 'border-hills-green bg-hills-green text-white'
                : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={(val) => updateParams({ search: val || undefined, page: 1 })}
        searchPlaceholder="Search by customer name, phone, or payment note..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <select
          aria-label="Filter by admin override"
          value={overriddenFilter}
          onChange={(e) =>
            updateParams({ isOverridden: e.target.value || undefined, page: 1 })
          }
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All decisions</option>
          <option value="true">Updated by Admin</option>
        </select>
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadPayments()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No payment submissions found"
          description="Customer peer-to-peer payment screenshots will appear here for Finance verification and Admin visibility."
          actionLabel={chips.length > 0 || searchQuery ? 'Clear filters' : undefined}
          onAction={
            chips.length > 0 || searchQuery ? () => router.replace(pathname) : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={setSelected}
          meta={meta}
          onPageChange={(p) => updateParams({ page: p })}
          onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
        />
      )}

      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `Payment · ${selected.amountFormatted}` : 'Payment'}
        subtitle={
          selected
            ? `${selected.customer.fullName} (${selected.customer.phone})`
            : undefined
        }
        widthClass="max-w-2xl"
      >
        {selected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <div className="flex items-center gap-2">
                <StatusBadge
                  label={P2P_STATUS_LABELS[selected.status]}
                  tone={p2pTone(selected.status)}
                />
                {selected.isOverridden ? (
                  <StatusBadge label="Admin updated" tone="brown" />
                ) : null}
              </div>
              <span className="text-xs text-hills-secondary">
                Submitted {formatIstDateTime(selected.createdAt)}
              </span>
            </div>

            {/* Receipt Image Viewer */}
            <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  Uploaded Payment Screenshot
                </p>
                {receiptUrl ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                      aria-label="Zoom out"
                      className="rounded-lg border border-hills-border p-1.5 text-hills-secondary hover:bg-hills-subtle"
                    >
                      <ZoomOut className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                      aria-label="Zoom in"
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
                  </div>
                ) : null}
              </div>

              <div className="flex min-h-[240px] items-center justify-center overflow-auto rounded-xl border border-hills-border bg-hills-canvas/60 p-3">
                {receiptLoading ? (
                  <p className="text-xs text-hills-muted">Loading receipt photo...</p>
                ) : receiptError ? (
                  <div className="space-y-2 text-center">
                    <p className="text-xs text-hills-danger">{receiptError}</p>
                    <button
                      type="button"
                      onClick={() => setReceiptRetryCount((c) => c + 1)}
                      className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Try again
                    </button>
                  </div>
                ) : receiptUrl ? (
                  <img
                    src={receiptUrl}
                    alt={`Payment receipt from ${selected.customer.fullName}`}
                    onClick={() => setLightboxOpen(true)}
                    style={{
                      transform: `scale(${zoom}) rotate(${rotation}deg)`,
                      transition: 'transform 150ms ease',
                    }}
                    className="max-h-72 cursor-zoom-in rounded-lg object-contain"
                  />
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-3 rounded-xl border border-hills-border/80 bg-hills-canvas/50 p-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="text-hills-muted">Reference Note</p>
                  <p className="mt-0.5 font-semibold text-hills-text break-all">
                    {selected.referenceNote || 'No note provided'}
                  </p>
                </div>
                <div>
                  <p className="text-hills-muted">Current Customer Balance</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-hills-text">
                    {selected.customer.balanceFormatted}
                  </p>
                </div>
              </div>
            </div>

            {/* Review History */}
            {selected.reviewedAt ? (
              <div className="rounded-xl border border-hills-border bg-white p-4 text-sm space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                  {selected.reviewedByUser?.role === 'SUPER_ADMIN'
                    ? 'Super Admin Review'
                    : 'Finance Review'}
                </p>
                <p className="text-hills-text">
                  Reviewed by{' '}
                  <strong>{selected.reviewedByUser?.fullName ?? 'Finance Team'}</strong>{' '}
                  on {formatIstDateTime(selected.reviewedAt)}
                </p>
                {selected.reviewReason ? (
                  <p className="text-xs text-hills-secondary">
                    Note: {selected.reviewReason}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Existing Override History */}
            {selected.isOverridden ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50/80 p-4 text-sm space-y-1">
                <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
                  Admin Override History
                </p>
                <p className="text-hills-text">
                  Changed from{' '}
                  <strong>{selected.originalStatusLabel ?? 'Previous'}</strong> to{' '}
                  <strong>{P2P_STATUS_LABELS[selected.status]}</strong> by{' '}
                  <strong>{selected.overriddenByUser?.fullName ?? 'Super Admin'}</strong>{' '}
                  on {formatIstDateTime(selected.overriddenAt)}
                </p>
                {selected.overrideReason ? (
                  <p className="text-xs text-amber-950">
                    Reason: {selected.overrideReason}
                  </p>
                ) : null}
              </div>
            ) : null}

            {/* Pending Review or Super Admin Override Action */}
            {selected.status === 'PENDING_REVIEW' ? (
              isSuperAdmin ? (
                <div className="rounded-2xl border border-hills-green/30 bg-hills-canvas/70 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-hills-text">
                      Approve or Reject Payment
                    </p>
                    <p className="text-xs text-hills-secondary">
                      Approving credits {selected.amountFormatted} directly to{' '}
                      {selected.customer.fullName}&apos;s wallet balance and records a ledger entry.
                    </p>
                  </div>
                  <div>
                    <label
                      htmlFor="admin-approve-note"
                      className="block text-xs font-medium text-hills-secondary"
                    >
                      Approval note (optional)
                    </label>
                    <input
                      id="admin-approve-note"
                      type="text"
                      maxLength={300}
                      value={approveNote}
                      onChange={(e) => setApproveNote(e.target.value)}
                      placeholder="e.g. Verified UTR match in bank statement"
                      className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => void handleApprovePending()}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover disabled:opacity-60"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {reviewing ? 'Saving...' : 'Approve Payment'}
                    </button>
                    <button
                      type="button"
                      disabled={reviewing}
                      onClick={() => setRejectOpen(true)}
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2.5 text-sm font-semibold text-hills-danger hover:bg-red-50 disabled:opacity-60"
                    >
                      <XCircle className="h-4 w-4" />
                      Not Approve
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-4 text-xs text-hills-secondary">
                  This payment is waiting for verification by Finance or Super Admin.
                </div>
              )
            ) : isSuperAdmin ? (
              <div className="rounded-2xl border border-hills-brown/30 bg-hills-brown-soft/60 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-hills-brown" />
                  <div>
                    <p className="text-sm font-semibold text-hills-text">
                      Super Admin Override
                    </p>
                    <p className="text-xs text-hills-secondary">
                      Overriding reverses or credits the customer&apos;s balance automatically and saves an audit entry.
                    </p>
                  </div>
                </div>

                {selected.status === 'APPROVED' ? (
                  <button
                    type="button"
                    onClick={() => setOverrideTargetDecision('REJECTED')}
                    className="rounded-xl border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-hills-danger hover:bg-red-50"
                  >
                    Override to Not Approved
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setOverrideTargetDecision('APPROVED')}
                    className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                  >
                    Override to Approved
                  </button>
                )}
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      {lightboxOpen && receiptUrl ? (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-4"
          onClick={() => setLightboxOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Full size receipt photo"
        >
          <button
            type="button"
            aria-label="Close full size receipt"
            onClick={() => setLightboxOpen(false)}
            className="absolute right-4 top-4 rounded-full bg-white/90 p-2 text-hills-text shadow hover:bg-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={receiptUrl}
            alt="Full size payment receipt"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[90vw] rounded-xl object-contain"
          />
        </div>
      ) : null}

      <ConfirmDialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        onConfirm={(reason) => void handleRejectPending(reason)}
        isSubmitting={reviewing}
        title="Mark this payment as not approved?"
        description={`The customer's balance will not be credited, and ${selected?.customer.fullName ?? 'the customer'} will see your reason.`}
        confirmLabel="Mark Not Approved"
        tone="danger"
        requireReason
        reasonLabel="Reason"
      />

      <ConfirmDialog
        open={Boolean(overrideTargetDecision)}
        onClose={() => setOverrideTargetDecision(null)}
        onConfirm={(reason) => void handleOverrideConfirm(reason)}
        isSubmitting={overriding}
        title={
          overrideTargetDecision === 'APPROVED'
            ? 'Override payment to Approved?'
            : 'Override payment to Not Approved?'
        }
        description={
          overrideTargetDecision === 'APPROVED'
            ? `This will approve ${selected?.amountFormatted ?? ''} and add credit to ${selected?.customer.fullName ?? 'the customer'}'s balance.`
            : `This will reverse ${selected?.amountFormatted ?? ''} from ${selected?.customer.fullName ?? 'the customer'}'s balance.`
        }
        confirmLabel="Confirm Override"
        tone={overrideTargetDecision === 'APPROVED' ? 'primary' : 'danger'}
        requireReason
        reasonLabel="Override reason"
      />
    </div>
  );
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={6} />}>
      <PaymentsInner />
    </Suspense>
  );
}
