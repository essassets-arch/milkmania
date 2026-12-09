'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  CreditCard,
  Droplets,
  IndianRupee,
  LifeBuoy,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Star,
  Users,
} from 'lucide-react';
import {
  auditApi,
  customersApi,
  financeApi,
  ordersApi,
  p2pApi,
  reviewsApi,
  supplyApi,
  ticketsApi,
  vendorOpsApi,
  type AdminReviewDto,
  type SupportTicketDto,
} from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatAuditAction, formatEntityType, pluralize } from '@/lib/copy';
import {
  addDaysIst,
  formatIstDateTime,
  formatLitresFromMl,
  getIstMonthBounds,
  getTodayIst,
} from '@/lib/format';
import type {
  AddonOrderDto,
  AuditLogDto,
  CustomerDto,
  FinanceSummaryDto,
  P2pPaymentDto,
  SupplyReconciliationDto,
  VendorDemandDto,
  VendorReconciliationDto,
} from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { CardGridSkeleton, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type RangePreset = 'today' | 'last7' | 'month';

export default function AdminOverviewPage() {
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => addDaysIst(todayIst, 1), [todayIst]);
  const [preset, setPreset] = useState<RangePreset>('month');

  const dateBounds = useMemo(() => {
    if (preset === 'today') {
      return { fromDate: todayIst, toDate: todayIst };
    }
    if (preset === 'last7') {
      return { fromDate: addDaysIst(todayIst, -6), toDate: todayIst };
    }
    const [yStr, mStr] = todayIst.split('-');
    const bounds = getIstMonthBounds(Number(yStr), Number(mStr));
    return { fromDate: bounds.startDate, toDate: bounds.endDate };
  }, [preset, todayIst]);

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [summary, setSummary] = useState<FinanceSummaryDto | null>(null);
  const [recon, setRecon] = useState<SupplyReconciliationDto | null>(null);
  const [vendorRecon, setVendorRecon] = useState<VendorReconciliationDto | null>(null);
  const [tomorrowDemand, setTomorrowDemand] = useState<VendorDemandDto | null>(null);
  const [pendingCustomers, setPendingCustomers] = useState<{
    total: number;
    items: CustomerDto[];
  }>({ total: 0, items: [] });
  const [pendingPayments, setPendingPayments] = useState<{
    total: number;
    items: P2pPaymentDto[];
  }>({ total: 0, items: [] });
  const [placedOrders, setPlacedOrders] = useState<{
    total: number;
    items: AddonOrderDto[];
  }>({ total: 0, items: [] });
  const [openTickets, setOpenTickets] = useState<SupportTicketDto[]>([]);
  const [pendingReviews, setPendingReviews] = useState<AdminReviewDto[]>([]);
  const [recentActivity, setRecentActivity] = useState<AuditLogDto[]>([]);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [
          sumRes,
          recRes,
          custRes,
          payRes,
          ordRes,
          actRes,
          ticketRes,
          vendorRes,
          tomorrowDemandRes,
          reviewsRes,
        ] = await Promise.all([
          financeApi.getSummary(dateBounds, signal).catch(() => null),
          supplyApi.getReconciliation(todayIst, signal).catch(() => null),
          customersApi
            .list({ approvalStatus: 'PENDING_APPROVAL', limit: 4 }, signal)
            .catch(() => null),
          p2pApi
            .list({ status: 'PENDING_REVIEW', limit: 4 }, signal)
            .catch(() => null),
          ordersApi.list({ status: 'PLACED', limit: 4 }, signal).catch(() => null),
          auditApi
            .list({ limit: 6, sortOrder: 'desc' }, signal)
            .catch(() => null),
          ticketsApi.list('OPEN', signal).catch(() => null),
          vendorOpsApi.getReconciliation(todayIst, signal).catch(() => null),
          vendorOpsApi.getDemand(tomorrowIst, signal).catch(() => null),
          reviewsApi.list(signal).catch(() => null),
        ]);

        setSummary(sumRes);
        setRecon(recRes);
        setVendorRecon(vendorRes);
        setTomorrowDemand(tomorrowDemandRes);
        setPendingCustomers(
          custRes
            ? { total: custRes.meta.total, items: custRes.items }
            : { total: 0, items: [] },
        );
        setPendingPayments(
          payRes
            ? { total: payRes.meta.total, items: payRes.items }
            : { total: 0, items: [] },
        );
        setPlacedOrders(
          ordRes
            ? { total: ordRes.meta.total, items: ordRes.items }
            : { total: 0, items: [] },
        );
        setOpenTickets(ticketRes?.items ?? []);
        setPendingReviews((reviewsRes?.items ?? []).filter((r) => !r.isApproved));
        setRecentActivity(actRes?.items ?? []);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load overview metrics right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [dateBounds, todayIst, tomorrowIst],
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const pendingLeakages = vendorRecon?.pendingClaims ?? [];
  const tomorrowExtraChanges = (tomorrowDemand?.customDemandChanges ?? []).filter(
    (item) => item.changeType === 'EXTRA',
  );
  const tomorrowUnassignedCount = tomorrowDemand?.unassignedDemand?.customerCount ?? 0;
  const urgentCount =
    pendingCustomers.total +
    pendingPayments.total +
    placedOrders.total +
    openTickets.length +
    pendingLeakages.length +
    pendingReviews.length +
    tomorrowExtraChanges.length +
    (tomorrowUnassignedCount > 0 ? 1 : 0);

  const activeCustomersToday = recon?.activeCustomerCount ?? 0;
  const deliveredCustomersToday = recon?.deliveredCustomerCount ?? 0;
  const deliveryProgressPct =
    activeCustomersToday > 0
      ? Math.min(100, Math.round((deliveredCustomersToday / activeCustomersToday) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Daily Operations Overview
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Live pulse across deliveries, approvals, tickets, leakage checks, orders, and revenue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Summary date range"
            className="inline-flex rounded-xl border border-hills-border bg-hills-surface p-1"
          >
            {(
              [
                { id: 'today', label: 'Today' },
                { id: 'last7', label: 'Last 7 days' },
                { id: 'month', label: 'This month' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPreset(opt.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  preset === opt.id
                    ? 'bg-hills-green text-white shadow-sm'
                    : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>

          <Link
            href="/zones"
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-hills-green-hover"
          >
            Open Delivery Map
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadData()} />
      ) : null}

      {/* Tier 1: Primary Live Operational KPIs */}
      {loading && !summary && !recon ? (
        <CardGridSkeleton count={6} />
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <Link
            href="/vendor-ops"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Today&apos;s Deliveries</span>
              <CheckCircle2 className="h-4 w-4 text-hills-green" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {deliveredCustomersToday} / {activeCustomersToday}
            </p>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-hills-subtle">
              <div
                className="h-full rounded-full bg-hills-green transition-all"
                style={{ width: `${deliveryProgressPct}%` }}
              />
            </div>
            <p className="mt-1.5 flex items-center justify-between text-[11px] text-hills-muted">
              <span>{deliveryProgressPct}% completed</span>
              <ArrowRight className="h-3 w-3 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/customers?approvalStatus=PENDING_APPROVAL"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Customer Approvals</span>
              <Users className="h-4 w-4 text-hills-brown" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {pendingCustomers.total}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Waiting for approval</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/payments?status=PENDING_REVIEW"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Payment Checks</span>
              <CreditCard className="h-4 w-4 text-hills-accent" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {pendingPayments.total}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>{summary?.p2pPendingTotalFormatted ?? '₹0.00'} waiting</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/orders?status=PLACED"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>New Extra Orders</span>
              <ShoppingBag className="h-4 w-4 text-hills-green" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {placedOrders.total}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Ready to confirm</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/tickets"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Tickets &amp; Leakage</span>
              <LifeBuoy className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {openTickets.length} / {pendingLeakages.length}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Open tickets · Leakage</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>

          <Link
            href="/finance"
            className="group rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm transition hover:border-hills-green hover:shadow-md"
          >
            <div className="flex items-center justify-between text-xs font-medium text-hills-secondary">
              <span>Period Revenue</span>
              <IndianRupee className="h-4 w-4 text-hills-green" />
            </div>
            <p className="mt-2.5 text-2xl font-bold tabular-nums text-hills-text">
              {summary?.totalRevenueFormatted ?? '₹0.00'}
            </p>
            <p className="mt-1 flex items-center justify-between text-xs text-hills-muted">
              <span>Net margin: {summary?.netMarginFormatted ?? '₹0.00'}</span>
              <ArrowRight className="h-3.5 w-3.5 text-hills-green opacity-0 transition group-hover:opacity-100" />
            </p>
          </Link>
        </div>
      )}

      {/* Tier 2: Primary Visual Signal (60%) + Urgent Action Queue (40%) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Primary Visual Signal */}
        <section className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm lg:col-span-7">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Today&apos;s Milk Plan &amp; Period Summary
              </h2>
              <p className="text-xs text-hills-secondary">
                Leave days are automatically excluded from route demand and billing
              </p>
            </div>
            <Link
              href="/supply"
              className="text-xs font-semibold text-hills-green hover:underline"
            >
              Supply details →
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <div className="flex items-center justify-between text-xs text-hills-muted">
                <span>Today&apos;s Milk Demand</span>
                <Droplets className="h-3.5 w-3.5 text-hills-info" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {recon ? formatLitresFromMl(recon.scheduledDemandMl) : '0 L'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                Supplied: {recon ? formatLitresFromMl(recon.totalSupplyVolumeMl) : '0 L'} ·{' '}
                {recon?.onLeaveCustomerCount ?? 0} on leave
              </p>
            </div>
            <Link
              href={`/vendor-ops?date=${tomorrowIst}`}
              className="group rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 transition hover:border-sky-400"
            >
              <div className="flex items-center justify-between text-xs font-semibold text-sky-900">
                <span>Tomorrow&apos;s Forecast</span>
                <Sparkles className="h-3.5 w-3.5 text-sky-700" />
              </div>
              <p className="mt-1 text-xl font-bold tabular-nums text-sky-950">
                {tomorrowDemand ? formatLitresFromMl(tomorrowDemand.totalVolumeMl) : '0 L'}
              </p>
              <p className="mt-1 text-xs text-sky-800">
                {tomorrowDemand?.totalPouches ?? 0} pouches
                {(tomorrowDemand?.extraRequestCount ?? 0) > 0
                  ? ` · +${formatLitresFromMl(tomorrowDemand?.extraVolumeMl ?? 0)} extra`
                  : ' · Regular schedule'}
              </p>
            </Link>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <p className="text-xs text-hills-muted">Milk Billing (Period)</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {summary?.milkBillingFormatted ?? '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {summary ? formatLitresFromMl(summary.milkDeliverableLitresMl) : '0 L'} scheduled
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <p className="text-xs text-hills-muted">Supply Cost (Period)</p>
              <p className="mt-1 text-xl font-bold tabular-nums text-hills-text">
                {summary?.supplyCostFormatted ?? '₹0.00'}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {summary ? formatLitresFromMl(summary.supplyVolumeMl) : '0 L'} received
              </p>
            </div>
          </div>

          {tomorrowDemand && tomorrowDemand.pouchBreakdown && tomorrowDemand.pouchBreakdown.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-sky-200/80 bg-sky-50/40 px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-semibold text-sky-950">
                  Tomorrow ({tomorrowIst}) Packing:
                </span>
                {tomorrowDemand.pouchBreakdown.map((pb) => (
                  <span
                    key={pb.milkPouchId ?? pb.pouchName}
                    className="rounded-full border border-sky-200 bg-white px-2.5 py-0.5 font-semibold text-sky-900"
                  >
                    {pb.quantity}× {pb.pouchName}
                  </span>
                ))}
              </div>
              <Link
                href={`/vendor-ops?date=${tomorrowIst}`}
                className="font-semibold text-sky-800 hover:underline"
              >
                Plan dispatch →
              </Link>
            </div>
          ) : null}

          <div className="mt-5">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
              Today&apos;s Demand by Pouch Size
            </p>
            {recon && recon.demandByPouch.length > 0 ? (
              <div className="mt-3 space-y-2.5">
                {recon.demandByPouch.map((item) => {
                  const pct =
                    recon.scheduledDemandMl > 0
                      ? Math.round((item.totalVolumeMl / recon.scheduledDemandMl) * 100)
                      : 0;
                  return (
                    <div key={item.milkPouchId} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-hills-text">
                          {item.name} ({pluralize(item.totalQuantity, 'pouch', 'pouches')})
                        </span>
                        <span className="tabular-nums text-hills-secondary">
                          {formatLitresFromMl(item.totalVolumeMl)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-full bg-hills-subtle">
                        <div
                          className="h-full rounded-full bg-hills-green"
                          style={{ width: `${Math.max(pct, 4)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="mt-3 rounded-xl border border-dashed border-hills-border bg-hills-canvas/50 px-4 py-4 text-xs text-hills-secondary">
                No scheduled deliveries for today yet. Active customers and milk plans will appear here.
              </p>
            )}
          </div>
        </section>

        {/* Urgent Action Queue */}
        <section className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-hills-text">
                Needs Your Attention
              </h2>
              <p className="text-xs text-hills-secondary">
                {urgentCount > 0
                  ? `${urgentCount} item${urgentCount === 1 ? '' : 's'} waiting for action`
                  : 'All queues are clear right now'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {tomorrowUnassignedCount > 0 && tomorrowDemand?.unassignedDemand ? (
              <Link
                href={`/vendor-ops?date=${tomorrowIst}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 transition hover:bg-amber-100/70"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-amber-950">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-700" />
                    Tomorrow needs partner: {tomorrowUnassignedCount}{' '}
                    {tomorrowUnassignedCount === 1 ? 'customer' : 'customers'}
                  </p>
                  <p className="truncate text-xs text-amber-900">
                    {formatLitresFromMl(tomorrowDemand.unassignedDemand.requiredVolumeMl)} scheduled for{' '}
                    {tomorrowIst} without an assigned delivery partner
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-amber-900">
                  Assign →
                </span>
              </Link>
            ) : null}

            {tomorrowExtraChanges.slice(0, 3).map((reqItem) => (
              <Link
                key={`tmw-bulk-${reqItem.customerId}`}
                href={`/vendor-ops?date=${tomorrowIst}`}
                className="flex items-center justify-between gap-3 rounded-xl border border-sky-200 bg-sky-50/70 px-3.5 py-2.5 transition hover:bg-sky-50"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-sky-950">
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-700" />
                    Tomorrow bulk milk: {reqItem.fullName}
                  </p>
                  <p className="truncate text-xs text-sky-900">
                    {formatLitresFromMl(reqItem.baselineVolumeMl)} →{' '}
                    <strong>{formatLitresFromMl(reqItem.requestedVolumeMl)}</strong> (+
                    {formatLitresFromMl(reqItem.deltaVolumeMl)} extra) ·{' '}
                    {reqItem.deliveryBoyName ?? 'Needs partner'}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-bold text-sky-800">
                  View →
                </span>
              </Link>
            ))}

            {pendingLeakages.slice(0, 3).map((claim) => (
              <Link
                key={claim.id}
                href="/vendor-ops"
                className="flex items-center justify-between gap-3 rounded-xl border border-red-200/80 bg-red-50/60 px-3.5 py-2.5 transition hover:bg-red-50"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium text-hills-text">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-hills-danger" />
                    Leakage proof: {claim.deliveryBoyName}
                  </p>
                  <p className="truncate text-xs text-hills-secondary">
                    {claim.wastedPouches} {claim.wastedPouches === 1 ? 'pouch' : 'pouches'} reported
                    {claim.notes ? ` · ${claim.notes}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-danger">
                  Verify →
                </span>
              </Link>
            ))}

            {openTickets.slice(0, 3).map((ticket) => (
              <Link
                key={ticket.id}
                href="/tickets"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 transition hover:bg-amber-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-hills-text">
                    Ticket #{ticket.ticketNumber}: {ticket.subject}
                  </p>
                  <p className="truncate text-xs text-hills-secondary">
                    {ticket.customerName} · {ticket.customerPhone}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-green">
                  Reply →
                </span>
              </Link>
            ))}

            {pendingReviews.slice(0, 3).map((rev) => (
              <Link
                key={rev.id}
                href="/reviews?status=PENDING"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 transition hover:bg-amber-50"
              >
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 truncate text-sm font-medium text-hills-text">
                    <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-500" />
                    Approve review ({rev.rating}★): {rev.customerName}
                  </p>
                  <p className="truncate text-xs text-hills-secondary">
                    {rev.productName ? `${rev.productName} · ` : ''}
                    {rev.comment || 'Customer submitted a star rating'}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-green">
                  Moderate →
                </span>
              </Link>
            ))}

            {pendingCustomers.items.map((c) => (
              <Link
                key={c.id}
                href="/customers?approvalStatus=PENDING_APPROVAL"
                className="flex items-center justify-between gap-3 rounded-xl border border-amber-200/80 bg-amber-50/50 px-3.5 py-2.5 transition hover:bg-amber-50"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-hills-text">
                    Approve customer: {c.fullName}
                  </p>
                  <p className="truncate text-xs text-hills-secondary">
                    {c.phone} · {c.addressLine}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-green">
                  Review →
                </span>
              </Link>
            ))}

            {pendingPayments.items.map((p) => (
              <Link
                key={p.id}
                href="/payments?status=PENDING_REVIEW"
                className="flex items-center justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/70 px-3.5 py-2.5 transition hover:bg-hills-subtle"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-hills-text">
                    Payment check: {p.customer.fullName}
                  </p>
                  <p className="truncate text-xs text-hills-secondary tabular-nums">
                    {p.amountFormatted} {p.referenceNote ? `· ${p.referenceNote}` : ''}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-green">
                  Open →
                </span>
              </Link>
            ))}

            {placedOrders.items.map((o) => (
              <Link
                key={o.id}
                href="/orders?status=PLACED"
                className="flex items-center justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/70 px-3.5 py-2.5 transition hover:bg-hills-subtle"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-hills-text">
                    Extra order {o.orderNumber}
                  </p>
                  <p className="truncate text-xs text-hills-secondary tabular-nums">
                    {o.customer.fullName} · {o.totalAmountFormatted}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-semibold text-hills-green">
                  Update →
                </span>
              </Link>
            ))}

            {urgentCount === 0 && !loading ? (
              <div className="rounded-xl border border-dashed border-hills-border bg-hills-canvas/60 px-4 py-8 text-center">
                <p className="text-sm font-medium text-hills-text">
                  Everything is caught up
                </p>
                <p className="mt-1 text-xs text-hills-secondary">
                  New customer submissions, support tickets, leakage proofs, payment checks, and extra orders will appear here.
                </p>
              </div>
            ) : null}
          </div>
        </section>
      </div>

      {/* Tier 3: Compact Recent Activity */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-hills-text">
            Recent Activity
          </h2>
          <Link
            href="/activity"
            className="text-xs font-semibold text-hills-green hover:underline"
          >
            View All →
          </Link>
        </div>

        {loading && recentActivity.length === 0 ? (
          <TableSkeleton rows={4} cols={4} />
        ) : recentActivity.length === 0 ? (
          <div className="rounded-xl border border-dashed border-hills-border bg-hills-surface px-4 py-8 text-center text-sm text-hills-secondary">
            No recent activity recorded yet.
          </div>
        ) : (
          <DataTable<AuditLogDto>
            columns={((): TableColumn<AuditLogDto>[] => [
              {
                key: 'action',
                header: 'Activity',
                sortValue: (item) => formatAuditAction(item.action),
                render: (item) => (
                  <div>
                    <p className="font-medium text-hills-text">
                      {formatAuditAction(item.action)}
                    </p>
                    {item.reason ? (
                      <p className="text-xs text-hills-secondary">Note: {item.reason}</p>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'area',
                header: 'Area',
                sortValue: (item) => formatEntityType(item.entityType),
                render: (item) => (
                  <span className="text-xs text-hills-secondary">
                    {formatEntityType(item.entityType)}
                  </span>
                ),
              },
              {
                key: 'actor',
                header: 'Done By',
                sortValue: (item) => item.actorUser?.fullName ?? 'System',
                render: (item) => (
                  <span className="text-xs text-hills-secondary">
                    {item.actorUser?.fullName ?? 'System'}
                  </span>
                ),
              },
              {
                key: 'when',
                header: 'When',
                align: 'right',
                sortValue: (item) => new Date(item.createdAt).getTime(),
                render: (item) => (
                  <div className="inline-flex items-center gap-1.5 text-xs text-hills-muted whitespace-nowrap">
                    <Clock className="h-3.5 w-3.5" />
                    <span>{formatIstDateTime(item.createdAt)}</span>
                  </div>
                ),
              },
            ])()}
            rows={recentActivity}
            rowKey={(item) => item.id}
            defaultSort={{ key: 'when', order: 'desc' }}
          />
        )}
      </section>
    </div>
  );
}
