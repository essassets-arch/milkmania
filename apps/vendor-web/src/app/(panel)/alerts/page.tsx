'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Camera,
  CheckCircle2,
  MessageCircle,
  Phone,
  Radio,
  RefreshCw,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime } from '@/lib/format';
import {
  vendorCustomersApi,
  vendorOpsApi,
  type VendorAlertCategory,
  type VendorAlertItem,
  type VendorAlertsResponse,
} from '@/lib/vendor-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { StatusBadge, type BadgeTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const CATEGORY_TABS: Array<{ key: '' | VendorAlertCategory; label: string }> = [
  { key: '', label: 'All Alerts' },
  { key: 'LEAKAGE', label: 'Leakage Proofs' },
  { key: 'UNASSIGNED_DEMAND', label: 'No Partner Assigned' },
  { key: 'BULK_MILK', label: 'Bulk / Extra Milk' },
  { key: 'ZERO_ZERO_GAP', label: '0-0 Sheet Gap' },
  { key: 'PENDING_CUSTOMER', label: 'New Customers' },
  { key: 'LOW_STOCK', label: 'Low Stock' },
  { key: 'PAUSED_TOMORROW', label: 'Paused Tomorrow' },
];

function severityTone(sev: VendorAlertItem['severity']): BadgeTone {
  if (sev === 'CRITICAL') return 'red';
  if (sev === 'WARNING') return 'amber';
  return 'blue';
}

function severityRank(sev: VendorAlertItem['severity']): number {
  if (sev === 'CRITICAL') return 0;
  if (sev === 'WARNING') return 1;
  return 2;
}

export default function VendorAlertsPage() {
  const { showToast } = useToast();
  const { canEdit } = useAuthority();
  const allowEditAlerts = canEdit('vendor_alerts');
  const [data, setData] = useState<VendorAlertsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<'' | VendorAlertCategory>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [liveEnabled, setLiveEnabled] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Exclusive Live Alert Popup state (active ONLY inside /alerts)
  const [popupQueue, setPopupQueue] = useState<VendorAlertItem[]>([]);
  const [popupOpen, setPopupOpen] = useState(false);
  const seenIdsRef = useRef<Set<string>>(new Set());
  const dismissedIdsRef = useRef<Set<string>>(new Set());
  const initialLoadedRef = useRef(false);

  // Inline Leakage Photo Inspection Modal
  const [leakageModal, setLeakageModal] = useState<{
    claimId: string;
    title: string;
    photoUrl: string;
  } | null>(null);

  const loadAlerts = useCallback(
    async (options: { silent?: boolean; signal?: AbortSignal; forcePopup?: boolean } = {}) => {
      if (!options.silent) setLoading(true);
      setErrorMsg(null);
      try {
        const res = await vendorOpsApi.getAlerts(options.signal);
        setData(res);

        const activeAlerts = res.alerts;
        if (!initialLoadedRef.current) {
          initialLoadedRef.current = true;
          for (const item of activeAlerts) {
            seenIdsRef.current.add(item.id);
          }
          if (activeAlerts.length > 0) {
            setPopupQueue(activeAlerts.slice(0, 5));
            setPopupOpen(true);
          }
        } else if (options.forcePopup) {
          dismissedIdsRef.current.clear();
          if (activeAlerts.length > 0) {
            setPopupQueue(activeAlerts.slice(0, 5));
            setPopupOpen(true);
          } else {
            showToast('All alerts are clear right now.', 'info');
          }
        } else {
          // Detect brand-new live alerts arriving since last poll
          const incoming = activeAlerts.filter(
            (a) => !seenIdsRef.current.has(a.id) && !dismissedIdsRef.current.has(a.id),
          );
          for (const item of activeAlerts) {
            seenIdsRef.current.add(item.id);
          }
          if (incoming.length > 0) {
            setPopupQueue((prev) => {
              const map = new Map<string, VendorAlertItem>();
              for (const item of incoming) map.set(item.id, item);
              for (const item of prev) {
                if (activeAlerts.some((a) => a.id === item.id) && !map.has(item.id)) {
                  map.set(item.id, item);
                }
              }
              return Array.from(map.values()).slice(0, 5);
            });
            setPopupOpen(true);
          } else {
            // Prune resolved alerts from the live popup queue
            setPopupQueue((prev) =>
              prev.filter((p) => activeAlerts.some((a) => a.id === p.id)),
            );
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError ? err.userMessage : 'Could not load live alerts right now.',
        );
      } finally {
        if (!options.silent) setLoading(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void loadAlerts({ signal: ctrl.signal });
    return () => ctrl.abort();
  }, [loadAlerts]);

  useEffect(() => {
    if (!liveEnabled) return;
    const timer = window.setInterval(() => {
      void loadAlerts({ silent: true });
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [liveEnabled, loadAlerts]);

  const dismissPopupItem = (alertId: string) => {
    dismissedIdsRef.current.add(alertId);
    setPopupQueue((prev) => {
      const next = prev.filter((item) => item.id !== alertId);
      if (next.length === 0) setPopupOpen(false);
      return next;
    });
  };

  const dismissAllPopups = () => {
    for (const item of popupQueue) {
      dismissedIdsRef.current.add(item.id);
    }
    setPopupQueue([]);
    setPopupOpen(false);
  };

  const handleAutoAssign = async (alert: VendorAlertItem) => {
    if (!alert.customerId || busyId) return;
    setBusyId(alert.id);
    try {
      const res = await vendorCustomersApi.autoAssignPartner(alert.customerId);
      showToast(
        res.assignedDeliveryBoyName
          ? `Assigned ${res.assignedDeliveryBoyName} to ${alert.customerName ?? 'customer'}.`
          : 'Auto-assigned delivery partner.',
      );
      dismissPopupItem(alert.id);
      await loadAlerts({ silent: true });
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not auto-assign a delivery partner. Assign one manually in Customers.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenLeakage = async (alert: VendorAlertItem) => {
    if (busyId) return;
    setBusyId(alert.id);
    try {
      const blob = await vendorOpsApi.fetchLeakagePhoto(alert.entityId);
      const url = URL.createObjectURL(blob);
      if (leakageModal?.photoUrl) URL.revokeObjectURL(leakageModal.photoUrl);
      setLeakageModal({
        claimId: alert.entityId,
        title: alert.title,
        photoUrl: url,
      });
    } catch {
      showToast('Could not load live leakage photo.', 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleReviewLeakage = async (decision: 'APPROVE' | 'REJECT') => {
    if (!leakageModal || busyId) return;
    setBusyId(leakageModal.claimId);
    try {
      await vendorOpsApi.reviewLeakage(leakageModal.claimId, decision);
      showToast(
        decision === 'APPROVE'
          ? 'Leakage proof approved and reconciled.'
          : 'Leakage proof rejected.',
      );
      URL.revokeObjectURL(leakageModal.photoUrl);
      const claimId = leakageModal.claimId;
      setLeakageModal(null);
      dismissPopupItem(`leakage:${claimId}`);
      await loadAlerts({ silent: true });
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update leakage claim.',
        'error',
      );
    } finally {
      setBusyId(null);
    }
  };

  const filteredAlerts = useMemo(() => {
    const all = data?.alerts ?? [];
    const q = searchQuery.trim().toLowerCase();
    return all.filter((a) => {
      if (categoryFilter && a.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        a.categoryLabel.toLowerCase().includes(q) ||
        (a.customerName?.toLowerCase().includes(q) ?? false) ||
        (a.deliveryBoyName?.toLowerCase().includes(q) ?? false) ||
        (a.phone?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [data, categoryFilter, searchQuery]);

  const columns: TableColumn<VendorAlertItem>[] = [
    {
      key: 'severity',
      header: 'Priority',
      sortValue: (a) => severityRank(a.severity),
      render: (a) => <StatusBadge label={a.severityLabel} tone={severityTone(a.severity)} />,
    },
    {
      key: 'category',
      header: 'Alert Type',
      sortValue: (a) => a.categoryLabel,
      render: (a) => (
        <span className="inline-flex rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-xs font-semibold text-hills-text whitespace-nowrap">
          {a.categoryLabel}
        </span>
      ),
    },
    {
      key: 'details',
      header: 'Alert Details',
      sortValue: (a) => a.title,
      render: (a) => (
        <div className="max-w-xl">
          <p className="font-semibold text-hills-text">{a.title}</p>
          <p className="text-xs text-hills-secondary">{a.description}</p>
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Target Date',
      sortValue: (a) => a.targetDate,
      render: (a) => (
        <span className="text-xs font-semibold tabular-nums text-hills-secondary whitespace-nowrap">
          {a.targetDate}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Action',
      align: 'right',
      render: (a) => (
        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
          {a.actionType === 'AUTO_ASSIGN_PARTNER' ? (
            allowEditAlerts ? (
              <button
                type="button"
                disabled={busyId === a.id}
                onClick={() => void handleAutoAssign(a)}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
              >
                <UserCheck className="h-3.5 w-3.5" />
                {busyId === a.id ? 'Assigning...' : 'Auto-Assign'}
              </button>
            ) : (
              <span className="text-xs text-hills-muted">View Only</span>
            )
          ) : a.actionType === 'REVIEW_LEAKAGE' ? (
            <button
              type="button"
              disabled={busyId === a.id}
              onClick={() => void handleOpenLeakage(a)}
              className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              <Camera className="h-3.5 w-3.5" />
              Inspect Photo
            </button>
          ) : a.actionType === 'CONTACT_CUSTOMER' && a.phone ? (
            <>
              <a
                href={`tel:${a.phone}`}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
              >
                <Phone className="h-3.5 w-3.5 text-hills-green" />
                Call
              </a>
              <a
                href={`https://wa.me/${a.phone.replace(/[^\d]/g, '')}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover"
              >
                <MessageCircle className="h-3.5 w-3.5" />
                WhatsApp
              </a>
            </>
          ) : (
            <Link
              href={a.actionHref}
              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
            >
              {a.actionLabel}
              <ArrowRight className="h-3.5 w-3.5 text-hills-green" />
            </Link>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-hills-text">Live Alerts</h1>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                liveEnabled
                  ? 'bg-hills-green-soft text-hills-green'
                  : 'bg-hills-subtle text-hills-secondary'
              }`}
            >
              <Radio className={`h-3 w-3 ${liveEnabled ? 'animate-pulse' : ''}`} />
              {liveEnabled ? 'Live Popup Active (15s)' : 'Live Polling Paused'}
            </span>
          </div>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Central live alert center for leakage proofs, bulk milk changes, unassigned routes, 0-0 gaps, low stock, and pending customers.
            {data?.generatedAt ? ` Last synced ${formatIstDateTime(data.generatedAt)}.` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setLiveEnabled((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              liveEnabled
                ? 'border-emerald-200 bg-hills-green-soft text-hills-green'
                : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
            }`}
          >
            {liveEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            {liveEnabled ? 'Live: ON' : 'Live: OFF'}
          </button>

          <button
            type="button"
            onClick={() => void loadAlerts({ forcePopup: true })}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
          >
            <BellRing className="h-3.5 w-3.5" />
            Show Live Popup
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadAlerts()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadAlerts()} /> : null}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-hills-border bg-white p-4">
          <p className="text-xs font-medium text-hills-muted">Total Active Alerts</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
            {data?.summary.total ?? 0}
          </p>
          <p className="text-xs text-hills-secondary">Across all live vendor operations</p>
        </div>
        <div className="rounded-xl border border-red-200 bg-red-50/70 p-4">
          <p className="text-xs font-semibold text-hills-danger">Urgent</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-hills-danger">
            {data?.summary.critical ?? 0}
          </p>
          <p className="text-xs text-red-800">Leakage proofs, unassigned routes &amp; critical stock</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-semibold text-amber-900">Action Needed</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-amber-900">
            {data?.summary.warning ?? 0}
          </p>
          <p className="text-xs text-amber-800">Bulk milk changes, 0-0 gaps &amp; approvals</p>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-4">
          <p className="text-xs font-semibold text-sky-900">Heads Up</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-sky-900">
            {data?.summary.info ?? 0}
          </p>
          <p className="text-xs text-sky-800">Tomorrow paused / vacation follow-ups</p>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORY_TABS.map((tab) => {
          const count =
            tab.key === ''
              ? (data?.summary.total ?? 0)
              : (data?.summary.byCategory[tab.key] ?? 0);
          return (
            <button
              key={tab.key || 'all'}
              type="button"
              onClick={() => setCategoryFilter(tab.key)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                categoryFilter === tab.key
                  ? 'border-hills-green bg-hills-green text-white'
                  : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                  categoryFilter === tab.key
                    ? 'bg-white/20 text-white'
                    : 'bg-hills-subtle text-hills-text'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search alerts by customer, partner, phone, or details..."
        onClearAll={
          searchQuery || categoryFilter
            ? () => {
                setSearchQuery('');
                setCategoryFilter('');
              }
            : undefined
        }
      />

      {loading && !data ? (
        <TableSkeleton rows={5} cols={5} />
      ) : filteredAlerts.length === 0 ? (
        <EmptyState
          title="No active alerts right now"
          description="Everything is balanced and caught up. New leakage claims, bulk milk changes, and route alerts will pop up live right here."
        />
      ) : (
        <DataTable
          columns={columns}
          rows={filteredAlerts}
          rowKey={(a) => a.id}
          defaultSort={{ key: 'severity', order: 'asc' }}
          clientPagination
          defaultPageSize={25}
        />
      )}

      {/* Exclusive Live Alert Popup (Rendered ONLY inside /alerts) */}
      {popupOpen && popupQueue.length > 0 ? (
        <aside
          aria-live="assertive"
          aria-label="Live active alerts popup"
          className="fixed bottom-4 right-4 z-[60] w-[calc(100vw-2rem)] max-w-md overflow-hidden rounded-2xl border border-amber-300 bg-white shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-hills-border bg-amber-50 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-red-100 text-hills-danger">
                <BellRing className="h-4 w-4 animate-bounce" />
              </span>
              <div>
                <p className="text-xs font-extrabold uppercase tracking-wide text-hills-text">
                  Live Alert Popup ({popupQueue.length} active)
                </p>
                <p className="text-[11px] text-hills-secondary">
                  Auto-updates every 15 seconds while on Alerts
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={dismissAllPopups}
              aria-label="Dismiss live alert popup"
              className="rounded-lg p-1 text-hills-muted hover:bg-black/5 hover:text-hills-text"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="no-scrollbar max-h-80 divide-y divide-hills-border overflow-y-auto">
            {popupQueue.map((item) => (
              <div key={item.id} className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <StatusBadge label={item.severityLabel} tone={severityTone(item.severity)} />
                    <span className="text-[11px] font-semibold text-hills-secondary">
                      {item.categoryLabel}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => dismissPopupItem(item.id)}
                    aria-label="Dismiss alert"
                    className="rounded p-0.5 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <p className="text-xs font-bold text-hills-text">{item.title}</p>
                <p className="text-[11px] text-hills-secondary">{item.description}</p>
                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  {item.actionType === 'AUTO_ASSIGN_PARTNER' ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleAutoAssign(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                    >
                      <UserCheck className="h-3 w-3" />
                      Auto-Assign Partner
                    </button>
                  ) : item.actionType === 'REVIEW_LEAKAGE' ? (
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => void handleOpenLeakage(item)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                    >
                      <Camera className="h-3 w-3" />
                      Inspect Proof
                    </button>
                  ) : (
                    <Link
                      href={item.actionHref}
                      className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-hills-green-hover"
                    >
                      {item.actionLabel}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between border-t border-hills-border bg-hills-canvas/70 px-4 py-2 text-[11px]">
            <span className="inline-flex items-center gap-1 text-hills-secondary">
              <AlertTriangle className="h-3 w-3 text-amber-700" />
              Popups appear only in Alerts
            </span>
            <button
              type="button"
              onClick={dismissAllPopups}
              className="font-semibold text-hills-green hover:underline"
            >
              Dismiss all
            </button>
          </div>
        </aside>
      ) : null}

      {/* Live Camera Leakage Proof Modal */}
      {leakageModal ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-hills-text/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={leakageModal.title}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-hills-border bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-hills-border px-4 py-3">
              <h3 className="text-sm font-bold text-hills-text">{leakageModal.title}</h3>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(leakageModal.photoUrl);
                  setLeakageModal(null);
                }}
                aria-label="Close proof modal"
                className="rounded-lg p-1 text-hills-muted hover:bg-hills-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="bg-hills-canvas p-4">
              <img
                src={leakageModal.photoUrl}
                alt={leakageModal.title}
                className="max-h-[60vh] w-full rounded-xl object-contain"
              />
            </div>
            {allowEditAlerts ? (
              <div className="flex items-center justify-end gap-2 border-t border-hills-border px-4 py-3">
                <button
                  type="button"
                  disabled={busyId === leakageModal.claimId}
                  onClick={() => void handleReviewLeakage('REJECT')}
                  className="inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" />
                  Reject Claim
                </button>
                <button
                  type="button"
                  disabled={busyId === leakageModal.claimId}
                  onClick={() => void handleReviewLeakage('APPROVE')}
                  className="inline-flex items-center gap-1 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Leakage
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
