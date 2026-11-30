'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { AddonOrderStatus } from '@milkmania/shared';
import { ordersApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { ORDER_STATUS_LABELS } from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';
import type { AddonOrderDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const ORDER_TABS: Array<{ id: '' | AddonOrderStatus; label: string }> = [
  { id: '', label: 'All orders' },
  { id: 'PLACED', label: 'Order placed' },
  { id: 'CONFIRMED', label: 'Confirmed' },
  { id: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

function OrdersInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const statusFilter = (searchParams.get('status') ?? '') as '' | AddonOrderStatus;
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

  const [rows, setRows] = useState<AddonOrderDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<AddonOrderDto | null>(null);
  const [updating, setUpdating] = useState(false);
  const updatingRef = useRef(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const loadOrders = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await ordersApi.list(
          {
            page,
            limit,
            search: searchQuery || undefined,
            status: statusFilter || undefined,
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
            : 'Could not load extra product orders.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, searchQuery, statusFilter],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadOrders(c.signal);
    return () => c.abort();
  }, [loadOrders]);

  const transitionTo = async (nextStatus: AddonOrderStatus, reason?: string) => {
    if (!selected || updatingRef.current || updating) return;
    updatingRef.current = true;
    setUpdating(true);
    try {
      const updated = await ordersApi.updateStatus(selected.id, {
        status: nextStatus,
        reason: reason || undefined,
      });
      showToast(
        `Order ${updated.orderNumber} updated to "${ORDER_STATUS_LABELS[updated.status]}".`,
      );
      setSelected(updated);
      setCancelOpen(false);
      await loadOrders();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update order status.',
        'error',
      );
    } finally {
      updatingRef.current = false;
      setUpdating(false);
    }
  };

  const chips: ActiveFilterChip[] = [];
  if (statusFilter) {
    chips.push({
      key: 'status',
      label: `Status: ${ORDER_STATUS_LABELS[statusFilter]}`,
      onRemove: () => updateParams({ status: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<AddonOrderDto>[] = [
    {
      key: 'order',
      header: 'Order',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.orderNumber}</p>
          <p className="text-xs text-hills-muted">{formatIstDateTime(r.createdAt)}</p>
        </div>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      render: (r) => (
        <div>
          <p className="font-medium text-hills-text">{r.customer.fullName}</p>
          <p className="text-xs text-hills-secondary">{r.customer.phone}</p>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      render: (r) => (
        <span className="text-sm text-hills-secondary">
          {r.items
            .map((i) => `${i.quantity}x ${i.productNameSnapshot}`)
            .join(', ')}
        </span>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      render: (r) => <span className="font-semibold">{r.totalAmountFormatted}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={ORDER_STATUS_LABELS[r.status] ?? r.statusLabel}
          tone={orderTone(r.status)}
        />
      ),
    },
    {
      key: 'act',
      header: '',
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
          Manage
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-hills-text">
          Extra Orders
        </h1>
        <p className="mt-0.5 text-sm text-hills-secondary">
          Track and update customer orders for ghee and other extra farm products
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {ORDER_TABS.map((t) => (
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
        searchPlaceholder="Search by order number, customer name, or phone..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      />

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadOrders()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No extra orders found"
          description="Orders placed by customers in the mobile app will appear here."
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
        title={selected ? `Order ${selected.orderNumber}` : 'Order'}
        subtitle={
          selected
            ? `${selected.customer.fullName} · ${formatIstDateTime(selected.createdAt)}`
            : undefined
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="flex items-center justify-between rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <StatusBadge
                label={ORDER_STATUS_LABELS[selected.status]}
                tone={orderTone(selected.status)}
              />
              <span className="text-base font-bold tabular-nums text-hills-text">
                {selected.totalAmountFormatted}
              </span>
            </div>

            <div className="rounded-xl border border-hills-border bg-white p-4 text-sm space-y-1.5">
              <p className="text-xs text-hills-muted">Delivery Address</p>
              <p className="font-medium text-hills-text">
                {selected.deliveryAddress}
              </p>
              {selected.deliveryNote ? (
                <p className="text-xs text-hills-secondary">
                  Note: {selected.deliveryNote}
                </p>
              ) : null}
            </div>

            <div className="rounded-xl border border-hills-border bg-white p-4 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wide text-hills-muted">
                Order Items
              </p>
              {selected.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between text-sm"
                >
                  <div>
                    <p className="font-medium text-hills-text">
                      {item.productNameSnapshot}
                    </p>
                    <p className="text-xs text-hills-secondary">
                      {item.quantity} × {item.unitLabelSnapshot} ({item.unitPriceFormatted})
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">
                    {item.lineTotalFormatted}
                  </span>
                </div>
              ))}
            </div>

            {selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' ? (
              <div className="rounded-2xl border border-hills-border bg-hills-canvas/70 p-4 space-y-3">
                <p className="text-sm font-semibold text-hills-text">
                  Update Order Status
                </p>
                <div className="flex flex-wrap gap-2">
                  {selected.status === 'PLACED' ? (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void transitionTo('CONFIRMED')}
                      className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                    >
                      Confirm Order
                    </button>
                  ) : null}
                  {selected.status === 'CONFIRMED' ? (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void transitionTo('OUT_FOR_DELIVERY')}
                      className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                    >
                      Mark On the Way
                    </button>
                  ) : null}
                  {selected.status === 'OUT_FOR_DELIVERY' ? (
                    <button
                      type="button"
                      disabled={updating}
                      onClick={() => void transitionTo('DELIVERED')}
                      className="rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                    >
                      Mark Delivered
                    </button>
                  ) : null}
                  <button
                    type="button"
                    disabled={updating}
                    onClick={() => setCancelOpen(true)}
                    className="rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-hills-danger hover:bg-red-50 disabled:opacity-60"
                  >
                    Cancel Order
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      <ConfirmDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        onConfirm={(reason) => void transitionTo('CANCELLED', reason)}
        isSubmitting={updating}
        title={`Cancel order ${selected?.orderNumber ?? ''}?`}
        description="Stock quantities will be restored and the order amount will be credited back to the customer's account."
        confirmLabel="Cancel Order"
        tone="danger"
        requireReason
        reasonLabel="Cancellation reason"
      />
    </div>
  );
}

export default function OrdersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={6} />}>
      <OrdersInner />
    </Suspense>
  );
}
