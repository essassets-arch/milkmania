'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import { ApiClientError } from '@/lib/api-client';
import {
  deliveryApi,
  type PartnerOtherOrderItem,
  type PartnerOtherOrdersResponse,
} from '@/lib/delivery-api';
import { DataTable, type PaginationMeta, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

type OrderStatusTab =
  | 'ACTIVE'
  | 'ALL'
  | 'PLACED'
  | 'CONFIRMED'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED';

const STATUS_TABS: Array<{ key: OrderStatusTab; label: string }> = [
  { key: 'ACTIVE', label: 'Active' },
  { key: 'ALL', label: 'All' },
  { key: 'PLACED', label: 'Placed' },
  { key: 'CONFIRMED', label: 'Confirmed' },
  { key: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { key: 'DELIVERED', label: 'Delivered' },
  { key: 'CANCELLED', label: 'Cancelled' },
];

function formatIstDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
}

function getOrderMapsUrl(o: PartnerOtherOrderItem): string {
  if (o.latitude !== null && o.longitude !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${o.latitude},${o.longitude}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [o.deliveryAddress, o.pincode].filter(Boolean).join(', ') || o.customerName,
  )}`;
}

export default function OtherProductsOrdersPage() {
  const { canEdit, syncIfAuthorityError } = useAuthority();
  const canUpdateOrders = canEdit('delivery_other_orders');
  const [statusTab, setStatusTab] = useState<OrderStatusTab>('ACTIVE');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [data, setData] = useState<PartnerOtherOrdersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await deliveryApi.listOtherOrders({
        status: statusTab,
        search: search.trim() || undefined,
        page,
        limit,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load other products orders right now.',
      );
    } finally {
      setLoading(false);
    }
  }, [statusTab, search, page, limit]);

  useEffect(() => {
    void loadOrders();
  }, [loadOrders]);

  const handleUpdateStatus = async (
    order: PartnerOtherOrderItem,
    nextStatus: 'OUT_FOR_DELIVERY' | 'DELIVERED',
  ) => {
    if (busyOrderId) return;
    setBusyOrderId(order.id);
    setError(null);
    setNotice(null);
    try {
      const updated = await deliveryApi.updateOtherOrderStatus(order.id, nextStatus);
      setNotice(
        nextStatus === 'DELIVERED'
          ? `Order #${updated.orderNumber} for ${order.customerName} marked as Delivered!`
          : `Order #${updated.orderNumber} is now marked On the way.`,
      );
      await loadOrders();
    } catch (err) {
      syncIfAuthorityError(err);
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update order status right now.',
      );
    } finally {
      setBusyOrderId(null);
    }
  };

  const summary = data?.summary;
  const rows = data?.items ?? [];
  const meta: PaginationMeta = data?.meta ?? {
    page,
    limit,
    total: 0,
    totalPages: 0,
  };

  const columns: TableColumn<PartnerOtherOrderItem>[] = [
    {
      key: 'orderNumber',
      header: 'Order #',
      sortValue: (o) => o.orderNumber,
      render: (o) => (
        <div>
          <p className="font-bold text-hills-text">#{o.orderNumber}</p>
          <p className="text-[11px] tabular-nums text-hills-muted">
            {formatIstDateTime(o.createdAt)}
          </p>
        </div>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortValue: (o) => o.customerName,
      render: (o) => (
        <div className="space-y-0.5">
          <p className="font-bold text-hills-text">{o.customerName}</p>
          {o.zoneName ? (
            <span className="inline-flex rounded-full bg-hills-canvas px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
              {o.zoneName}
            </span>
          ) : null}
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Products',
      sortValue: (o) => o.itemsSummary,
      render: (o) => (
        <div className="flex max-w-xs flex-wrap gap-1">
          {o.items.map((item, idx) => (
            <span
              key={`${o.id}-item-${idx}`}
              className="rounded-md border border-hills-border bg-hills-canvas px-2 py-0.5 text-xs font-semibold text-hills-text"
            >
              {item.quantity} × {item.productName}
              {item.unitLabel ? ` (${item.unitLabel})` : ''}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'deliveryAddress',
      header: 'Delivery Address',
      sortValue: (o) => o.deliveryAddress,
      render: (o) => (
        <div className="max-w-xs space-y-0.5 text-xs">
          <p className="text-hills-text">
            {o.deliveryAddress || 'Address not provided'}
            {o.pincode ? ` · ${o.pincode}` : ''}
          </p>
          {o.deliveryNote ? (
            <p className="text-[11px] text-hills-muted">Note: {o.deliveryNote}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment & Total',
      align: 'right',
      sortValue: (o) => o.totalAmountMinor,
      render: (o) => (
        <div className="space-y-0.5">
          <p className="font-extrabold tabular-nums text-hills-brown">
            {o.totalAmountFormatted}
          </p>
          <p className="text-[11px] text-hills-secondary">{o.paymentMethodLabel}</p>
          {o.codPayableMinor > 0 && o.status !== 'DELIVERED' && o.status !== 'CANCELLED' ? (
            <p className="text-[11px] font-bold tabular-nums text-amber-800">
              Collect COD: {o.codPayableFormatted}
            </p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (o) => o.statusLabel,
      render: (o) => <StatusBadge label={o.statusLabel} tone={orderTone(o.status)} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (o) => {
        const mapsUrl = getOrderMapsUrl(o);
        const isActiveOrder =
          o.status === 'PLACED' ||
          o.status === 'CONFIRMED' ||
          o.status === 'OUT_FOR_DELIVERY';

        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
            >
              <Navigation className="h-3.5 w-3.5 text-blue-600" />
              Maps
            </a>
            {canUpdateOrders && (o.status === 'PLACED' || o.status === 'CONFIRMED') ? (
              <button
                type="button"
                disabled={busyOrderId === o.id}
                onClick={() => void handleUpdateStatus(o, 'OUT_FOR_DELIVERY')}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-800 hover:bg-blue-100 disabled:opacity-50"
              >
                <Truck className="h-3.5 w-3.5" />
                On the Way
              </button>
            ) : null}
            {canUpdateOrders && isActiveOrder ? (
              <button
                type="button"
                disabled={busyOrderId === o.id}
                onClick={() => void handleUpdateStatus(o, 'DELIVERED')}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {busyOrderId === o.id ? 'Saving...' : 'Mark Delivered'}
              </button>
            ) : null}
          </div>
        );
      },
    },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="hidden md:block">
          <h1 className="flex items-center gap-2 text-2xl font-bold text-hills-text">
            <ShoppingBag className="h-6 w-6 text-hills-green" />
            <span>Other Products Orders</span>
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Ghee, fruits, vegetables, paneer, and extra farm store orders assigned to customers on your delivery route (customer phone numbers stay private)
          </p>
        </div>
        <div className="flex w-full items-center justify-between gap-2 md:w-auto">
          <p className="text-xs font-semibold text-hills-secondary md:hidden">
            Ghee, fruits, vegetables &amp; farm extras on your route
          </p>
          <button
            type="button"
            onClick={() => void loadOrders()}
            disabled={loading}
            className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-bold text-hills-text hover:bg-hills-subtle active:scale-95"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`}
            />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip — 2x2 on Mobile, 4-col on Desktop */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-amber-900 sm:text-[11px]">
            Active to Deliver
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-amber-950 sm:mt-1 sm:text-2xl">
            {summary?.activeCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-blue-200 bg-blue-50/70 p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-blue-900 sm:text-[11px]">
            On the Way
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-blue-950 sm:mt-1 sm:text-2xl">
            {summary?.outForDeliveryCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/60 p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-green sm:text-[11px]">
            Delivered
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-green sm:mt-1 sm:text-2xl">
            {summary?.deliveredCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-muted sm:text-[11px]">
            Active COD Due
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-brown sm:mt-1 sm:text-2xl">
            {summary?.activeCodFormatted ?? '₹0.00'}
          </p>
        </div>
      </div>

      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-xs font-semibold text-hills-green">
          {notice}
        </div>
      ) : null}
      {error ? <ErrorBanner message={error} onRetry={() => void loadOrders()} /> : null}

      {/* Filter Bar — Single Swipeable Row on Mobile */}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <div className="no-scrollbar flex flex-nowrap gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
          {STATUS_TABS.map((tab) => {
            const count =
              tab.key === 'ACTIVE'
                ? summary?.activeCount
                : tab.key === 'ALL'
                  ? summary?.total
                  : tab.key === 'PLACED'
                    ? summary?.placedCount
                    : tab.key === 'CONFIRMED'
                      ? summary?.confirmedCount
                      : tab.key === 'OUT_FOR_DELIVERY'
                        ? summary?.outForDeliveryCount
                        : tab.key === 'DELIVERED'
                          ? summary?.deliveredCount
                          : summary?.cancelledCount;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setStatusTab(tab.key);
                  setPage(1);
                }}
                className={`min-h-[36px] shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                  statusTab === tab.key
                    ? 'border-hills-green bg-hills-green text-white shadow-sm'
                    : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
                }`}
              >
                {tab.label}
                {typeof count === 'number' ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search order #, customer, product..."
            aria-label="Search other products orders"
            className="min-h-[42px] w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-base text-hills-text focus:border-hills-green focus:outline-none sm:min-h-0 sm:w-72 sm:py-2 sm:text-xs"
          />
        </div>
      </div>

      {/* Orders — Native Mobile Cards + Desktop Sortable Table */}
      {loading && rows.length === 0 ? (
        <TableSkeleton rows={4} cols={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            search || statusTab !== 'ALL'
              ? 'No other product orders in this filter'
              : 'No other product orders on your route yet'
          }
          description={
            statusTab === 'ACTIVE'
              ? 'All extra farm store product orders on your route are delivered, or none are placed yet.'
              : 'When customers on your assigned delivery areas order ghee, vegetables, fruits, or dairy extras, they will appear here.'
          }
          actionLabel={statusTab !== 'ALL' || search ? 'Show All Orders' : undefined}
          onAction={
            statusTab !== 'ALL' || search
              ? () => {
                  setStatusTab('ALL');
                  setSearch('');
                  setPage(1);
                }
              : undefined
          }
        />
      ) : (
        <DataTable<PartnerOtherOrderItem>
          columns={columns}
          rows={rows}
          rowKey={(o) => o.id}
          meta={meta}
          onPageChange={(nextPage) => setPage(nextPage)}
          onLimitChange={(nextLimit) => {
            setLimit(nextLimit);
            setPage(1);
          }}
          renderMobileCard={(o) => {
            const mapsUrl = getOrderMapsUrl(o);
            const isActiveOrder =
              o.status === 'PLACED' ||
              o.status === 'CONFIRMED' ||
              o.status === 'OUT_FOR_DELIVERY';
            const canStartDelivery =
              o.status === 'PLACED' || o.status === 'CONFIRMED';

            return (
              <article
                className={`space-y-3 rounded-2xl border p-4 shadow-sm ${
                  o.status === 'DELIVERED'
                    ? 'border-emerald-200 bg-hills-green-soft/30'
                    : 'border-hills-border bg-white'
                }`}
              >
                {/* Header: Order # & Status */}
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-extrabold text-hills-text">
                      #{o.orderNumber}
                    </p>
                    <p className="text-[11px] tabular-nums text-hills-muted">
                      {formatIstDateTime(o.createdAt)}
                    </p>
                  </div>
                  <StatusBadge label={o.statusLabel} tone={orderTone(o.status)} />
                </div>

                {/* Customer + Area */}
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-[15px] font-bold text-hills-text">{o.customerName}</p>
                  {o.zoneName ? (
                    <span className="rounded-full bg-hills-canvas px-2.5 py-0.5 text-[10px] font-semibold text-hills-secondary">
                      {o.zoneName}
                    </span>
                  ) : null}
                </div>

                {/* Products */}
                <div className="flex flex-wrap gap-1.5">
                  {o.items.map((item, idx) => (
                    <span
                      key={`${o.id}-m-item-${idx}`}
                      className="rounded-lg border border-hills-border bg-hills-canvas px-2.5 py-1 text-xs font-bold text-hills-text"
                    >
                      {item.quantity} × {item.productName}
                      {item.unitLabel ? ` (${item.unitLabel})` : ''}
                    </span>
                  ))}
                </div>

                {/* Delivery Address */}
                <div className="flex items-start gap-2 rounded-xl bg-hills-canvas/60 px-3 py-2 text-xs text-hills-secondary">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                  <div className="space-y-0.5 leading-snug">
                    <p>
                      {o.deliveryAddress || 'Address not provided'}
                      {o.pincode ? ` · ${o.pincode}` : ''}
                    </p>
                    {o.deliveryNote ? (
                      <p className="text-[11px] font-medium text-hills-muted">
                        Note: {o.deliveryNote}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Total & Payment Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border/80 bg-white px-3 py-2">
                  <div>
                    <p className="text-[11px] text-hills-muted">{o.paymentMethodLabel}</p>
                    {o.codPayableMinor > 0 && isActiveOrder ? (
                      <p className="text-xs font-extrabold tabular-nums text-amber-800">
                        Collect COD: {o.codPayableFormatted}
                      </p>
                    ) : null}
                  </div>
                  <p className="text-base font-black tabular-nums text-hills-brown">
                    {o.totalAmountFormatted}
                  </p>
                </div>

                {/* Big Mobile Action Buttons */}
                <div className="space-y-2 border-t border-hills-border/70 pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 text-xs font-bold text-hills-text active:scale-[0.98] ${
                        !(canUpdateOrders && canStartDelivery) ? 'col-span-2' : ''
                      }`}
                    >
                      <Navigation className="h-4 w-4 text-blue-600" />
                      Open Maps
                    </a>
                    {canUpdateOrders && canStartDelivery ? (
                      <button
                        type="button"
                        disabled={busyOrderId === o.id}
                        onClick={() => void handleUpdateStatus(o, 'OUT_FOR_DELIVERY')}
                        className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-bold text-blue-800 active:scale-[0.98] disabled:opacity-50"
                      >
                        <Truck className="h-4 w-4" />
                        On the Way
                      </button>
                    ) : null}
                  </div>
                  {canUpdateOrders && isActiveOrder ? (
                    <button
                      type="button"
                      disabled={busyOrderId === o.id}
                      onClick={() => void handleUpdateStatus(o, 'DELIVERED')}
                      className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-hills-green px-4 text-sm font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      {busyOrderId === o.id ? 'Updating...' : 'Mark Delivered'}
                    </button>
                  ) : null}
                </div>
              </article>
            );
          }}
        />
      )}
    </div>
  );
}
