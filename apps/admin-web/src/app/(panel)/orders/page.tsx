'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Download, Package, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  addDaysIst,
  formatInrFromMinor,
  getTodayIst,
  PAYMENT_METHOD_LABELS,
  type AddonOrderStatus,
} from '@milkmania/shared';
import {
  addonsApi,
  customersApi,
  invoicesApi,
  ordersApi,
} from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { ORDER_STATUS_LABELS } from '@/lib/copy';
import { formatIstDateTime } from '@/lib/format';
import type {
  AddonOrderDto,
  AddonProductDto,
  CustomerDto,
  ProductDemandResponseDto,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const ORDER_TABS: Array<{ id: '' | AddonOrderStatus; label: string }> = [
  { id: '', label: 'All orders' },
  { id: 'PLACED', label: 'Order placed' },
  { id: 'CONFIRMED', label: 'Confirmed' },
  { id: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { id: 'DELIVERED', label: 'Delivered' },
  { id: 'CANCELLED', label: 'Cancelled' },
];

type DemandPeriod = '' | 'today' | 'yesterday' | '7d' | 'month';

const DEMAND_PERIOD_LABELS: Record<DemandPeriod, string> = {
  '': 'All Dates',
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 Days',
  month: 'This Month',
};

function resolvePeriodDateRange(period: DemandPeriod): {
  fromDate?: string;
  toDate?: string;
} {
  if (!period) return {};
  const today = getTodayIst();
  if (period === 'today') {
    return { fromDate: today, toDate: today };
  }
  if (period === 'yesterday') {
    const yesterday = addDaysIst(today, -1);
    return { fromDate: yesterday, toDate: yesterday };
  }
  if (period === '7d') {
    return { fromDate: addDaysIst(today, -6), toDate: today };
  }
  return { fromDate: `${today.slice(0, 7)}-01`, toDate: today };
}

function OrdersInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { canWrite, canEdit } = useAuthority();
  const canCreateOrder = canWrite('admin_orders');
  const canEditOrder = canEdit('admin_orders');

  const statusFilter = (searchParams.get('status') ?? '') as '' | AddonOrderStatus;
  const productFilter = searchParams.get('productId') ?? '';
  const periodFilter = (searchParams.get('period') ?? '') as DemandPeriod;
  const searchQuery = searchParams.get('search') ?? '';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  const dateRange = useMemo(
    () => resolvePeriodDateRange(periodFilter),
    [periodFilter],
  );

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
  const [demandData, setDemandData] = useState<ProductDemandResponseDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selected, setSelected] = useState<AddonOrderDto | null>(null);
  const [updating, setUpdating] = useState(false);
  const updatingRef = useRef(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  // Create Phone/WhatsApp Order Drawer state
  const [createOpen, setCreateOpen] = useState(false);
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [products, setProducts] = useState<AddonProductDto[]>([]);
  const [customerSearch, setCustomerSearch] = useState('');
  const [cCustomerId, setCCustomerId] = useState('');
  const [cPaymentMethod, setCPaymentMethod] = useState<'COD' | 'CASHFREE_ONLINE' | 'PARTIAL_COD'>('COD');
  const [cCouponCode, setCCouponCode] = useState('');
  const [cAddress, setCAddress] = useState('');
  const [cNote, setCNote] = useState('');
  const [cLines, setCLines] = useState<Array<{ addonProductId: string; quantity: number }>>([]);
  const [creatingOrder, setCreatingOrder] = useState(false);

  const loadOrders = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [res, demandRes] = await Promise.all([
          ordersApi.list(
            {
              page,
              limit,
              search: searchQuery || undefined,
              status: statusFilter || undefined,
              productId: productFilter || undefined,
              fromDate: dateRange.fromDate,
              toDate: dateRange.toDate,
              sortBy: 'createdAt',
              sortOrder: 'desc',
            },
            signal,
          ),
          ordersApi.productDemand(
            {
              search: searchQuery || undefined,
              status: statusFilter || undefined,
              productId: productFilter || undefined,
              fromDate: dateRange.fromDate,
              toDate: dateRange.toDate,
            },
            signal,
          ),
        ]);
        setRows(res.items);
        setMeta(res.meta);
        setDemandData(demandRes);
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
    [page, limit, searchQuery, statusFilter, productFilter, dateRange.fromDate, dateRange.toDate],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadOrders(c.signal);
    return () => c.abort();
  }, [loadOrders]);

  const openCreateOrderDrawer = async () => {
    setCreateOpen(true);
    setCCouponCode('');
    setCNote('');
    setCPaymentMethod('COD');
    setCustomerSearch('');
    try {
      const [custRes, prodRes] = await Promise.all([
        customersApi.list({ approvalStatus: 'APPROVED', limit: 100 }),
        addonsApi.list({ activeOnly: 'true', limit: 100 }),
      ]);
      setCustomers(custRes.items);
      const inStock = prodRes.items.filter((p) => p.stockQty > 0);
      setProducts(inStock);
      if (custRes.items[0] && !cCustomerId) {
        setCCustomerId(custRes.items[0].id);
        setCAddress(custRes.items[0].addressLine ?? '');
      }
      setCLines(
        inStock[0] ? [{ addonProductId: inStock[0].id, quantity: 1 }] : [],
      );
    } catch {
      showToast('Could not load customers or active products.', 'error');
    }
  };

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  const handleCustomerPick = (id: string) => {
    setCCustomerId(id);
    const found = customers.find((c) => c.id === id);
    if (found) {
      setCAddress(found.addressLine ?? '');
    }
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingOrder || !cCustomerId) return;
    const validLines = cLines.filter((l) => l.addonProductId && l.quantity > 0);
    if (validLines.length === 0) {
      showToast('Add at least one product item to create an order.', 'error');
      return;
    }
    setCreatingOrder(true);
    try {
      const created = await ordersApi.createOnBehalf({
        customerId: cCustomerId,
        items: validLines,
        deliveryAddress: cAddress.trim().length >= 5 ? cAddress.trim() : undefined,
        deliveryNote: cNote.trim() || null,
        paymentMethod: cPaymentMethod,
        couponCode: cCouponCode.trim() ? cCouponCode.trim().toUpperCase() : null,
      });
      showToast(`Order ${created.orderNumber} created (${created.totalAmountFormatted}).`);
      setCreateOpen(false);
      await loadOrders();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not create order.',
        'error',
      );
    } finally {
      setCreatingOrder(false);
    }
  };

  const handleDownloadInvoice = async (order: AddonOrderDto) => {
    if (downloadingPdfId) return;
    setDownloadingPdfId(order.id);
    try {
      const blob = await invoicesApi.downloadOrderPdf(order.id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `OrganicHILLS-Invoice-${order.orderNumber}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not download tax invoice PDF.',
        'error',
      );
    } finally {
      setDownloadingPdfId(null);
    }
  };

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

  const selectedDemandProduct = demandData?.selectedProduct ?? null;
  const demandedProductsList = useMemo(
    () => (demandData?.products ?? []).filter((p) => p.totalDemandQty > 0),
    [demandData],
  );

  const chips: ActiveFilterChip[] = [];
  if (statusFilter) {
    chips.push({
      key: 'status',
      label: `Status: ${ORDER_STATUS_LABELS[statusFilter]}`,
      onRemove: () => updateParams({ status: undefined, page: 1 }),
    });
  }
  if (productFilter) {
    const matchedName =
      selectedDemandProduct?.productName ??
      demandData?.products.find((p) => p.addonProductId === productFilter)?.productName ??
      'Selected product';
    chips.push({
      key: 'productId',
      label: `Product: ${matchedName}`,
      onRemove: () => updateParams({ productId: undefined, page: 1 }),
    });
  }
  if (periodFilter) {
    chips.push({
      key: 'period',
      label: `Period: ${DEMAND_PERIOD_LABELS[periodFilter] ?? periodFilter}`,
      onRemove: () => updateParams({ period: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<AddonOrderDto>[] = [
    {
      key: 'order',
      header: 'Order',
      sortValue: (r) => new Date(r.createdAt).getTime(),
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
      sortValue: (r) => r.customer.fullName,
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
      sortValue: (r) => r.items.reduce((sum, i) => sum + i.quantity, 0),
      render: (r) => (
        <div className="flex flex-wrap gap-1.5">
          {r.items.map((i) => {
            const isHighlighted =
              Boolean(productFilter) && i.addonProductId === productFilter;
            return (
              <span
                key={i.id}
                className={
                  isHighlighted
                    ? 'inline-flex items-center rounded-md border border-emerald-200 bg-hills-green-soft px-2 py-0.5 text-xs font-semibold text-hills-green'
                    : 'text-sm text-hills-secondary'
                }
              >
                {i.quantity}x {i.productNameSnapshot}
              </span>
            );
          })}
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      sortValue: (r) =>
        r.paymentMethodLabel ??
        (r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : 'Cash on Delivery'),
      render: (r) => (
        <div className="space-y-0.5">
          <p className="text-xs font-medium text-hills-text">
            {r.paymentMethodLabel ??
              (r.paymentMethod ? PAYMENT_METHOD_LABELS[r.paymentMethod] : 'Cash on Delivery')}
          </p>
          {r.paymentGatewayStatusLabel ? (
            <p className="text-[11px] text-hills-muted">{r.paymentGatewayStatusLabel}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (r) => r.totalAmountMinor,
      render: (r) => (
        <div>
          <p className="font-semibold tabular-nums">{r.totalAmountFormatted}</p>
          {r.couponCode ? (
            <p className="text-[11px] font-medium text-hills-green">Code: {r.couponCode}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (r) => ORDER_STATUS_LABELS[r.status] ?? r.statusLabel,
      render: (r) => (
        <StatusBadge
          label={ORDER_STATUS_LABELS[r.status] ?? r.statusLabel}
          tone={orderTone(r.status)}
        />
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
          Manage
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Extra Orders
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Track website, mobile app &amp; phone orders, view GST/payment details, and download tax invoices
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOrders()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-sm font-medium hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          {canCreateOrder ? (
            <button
              type="button"
              onClick={() => void openCreateOrderDrawer()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
            >
              <Plus className="h-4 w-4" />
              Create Phone/WhatsApp Order
            </button>
          ) : null}
        </div>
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
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex items-center">
            <Package
              className="pointer-events-none absolute left-3 h-4 w-4 text-hills-green"
              aria-hidden="true"
            />
            <select
              aria-label="Check particular product demand"
              value={productFilter}
              onChange={(e) =>
                updateParams({ productId: e.target.value || undefined, page: 1 })
              }
              className="min-w-[230px] rounded-lg border border-hills-border bg-white py-2 pl-9 pr-8 text-sm font-medium text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
            >
              <option value="">All Products (Check Product Demand)</option>
              {(demandData?.products ?? []).map((p) => (
                <option key={p.addonProductId} value={p.addonProductId}>
                  {p.productName} ({p.unitLabel}) — {p.totalDemandQty}{' '}
                  {p.totalDemandQty === 1 ? 'unit' : 'units'}
                </option>
              ))}
            </select>
          </div>

          <select
            aria-label="Filter demand timeframe"
            value={periodFilter}
            onChange={(e) =>
              updateParams({
                period: (e.target.value as DemandPeriod) || undefined,
                page: 1,
              })
            }
            className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm font-medium text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
          >
            <option value="">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="month">This Month</option>
          </select>
        </div>
      </SearchFilterBar>

      {/* Particular Product Demand Card / All-Product Demand Overview */}
      {demandData ? (
        selectedDemandProduct ? (
          <div className="rounded-2xl border border-emerald-200 bg-hills-green-soft/45 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <div className="mt-0.5 rounded-xl bg-hills-green p-2 text-white">
                  <Package className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-hills-text">
                      {selectedDemandProduct.productName}
                    </h2>
                    <span className="rounded-full border border-hills-border bg-white px-2.5 py-0.5 text-xs font-medium text-hills-secondary">
                      {selectedDemandProduct.unitLabel}
                    </span>
                    <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-hills-green">
                      {selectedDemandProduct.categoryLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-hills-secondary">
                    Particular product demand summary
                    {periodFilter
                      ? ` · ${DEMAND_PERIOD_LABELS[periodFilter]}`
                      : ' · All dates'}
                    {statusFilter
                      ? ` · ${ORDER_STATUS_LABELS[statusFilter]}`
                      : ' · Active & delivered orders'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => updateParams({ productId: undefined, page: 1 })}
                className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
              >
                Show All Products
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <div className="rounded-xl border border-hills-border bg-white p-3.5">
                <p className="text-xs font-medium text-hills-muted">
                  {statusFilter === 'CANCELLED' ? 'Cancelled Units' : 'Total Product Demand'}
                </p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
                  {selectedDemandProduct.totalDemandQty}{' '}
                  <span className="text-sm font-medium text-hills-muted">
                    {selectedDemandProduct.totalDemandQty === 1 ? 'unit' : 'units'}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  Across {selectedDemandProduct.orderCount}{' '}
                  {selectedDemandProduct.orderCount === 1 ? 'order' : 'orders'}
                </p>
              </div>

              <div className="rounded-xl border border-hills-border bg-white p-3.5">
                <p className="text-xs font-medium text-hills-muted">Pending to Dispatch</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
                  {selectedDemandProduct.pendingToDeliverQty}{' '}
                  <span className="text-sm font-medium text-hills-muted">
                    {selectedDemandProduct.pendingToDeliverQty === 1 ? 'unit' : 'units'}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  {selectedDemandProduct.placedQty} placed ·{' '}
                  {selectedDemandProduct.confirmedQty} confirmed ·{' '}
                  {selectedDemandProduct.outForDeliveryQty} on the way
                </p>
              </div>

              <div className="rounded-xl border border-hills-border bg-white p-3.5">
                <p className="text-xs font-medium text-hills-muted">Already Delivered</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
                  {selectedDemandProduct.deliveredQty}{' '}
                  <span className="text-sm font-medium text-hills-muted">
                    {selectedDemandProduct.deliveredQty === 1 ? 'unit' : 'units'}
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-hills-secondary">
                  Demand value: <strong className="text-hills-text">{selectedDemandProduct.totalValueFormatted}</strong>
                  {selectedDemandProduct.cancelledQty > 0 && statusFilter !== 'CANCELLED'
                    ? ` · ${selectedDemandProduct.cancelledQty} cancelled`
                    : ''}
                </p>
              </div>

              <div
                className={`rounded-xl border p-3.5 ${
                  selectedDemandProduct.stockShortfallQty > 0
                    ? 'border-amber-300 bg-amber-50'
                    : 'border-hills-border bg-white'
                }`}
              >
                <p className="text-xs font-medium text-hills-muted">Current Stock Readiness</p>
                <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
                  {selectedDemandProduct.currentStockQty}{' '}
                  <span className="text-sm font-medium text-hills-muted">in stock</span>
                </p>
                {selectedDemandProduct.stockShortfallQty > 0 ? (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Short by {selectedDemandProduct.stockShortfallQty} to fulfill pending orders
                  </p>
                ) : (
                  <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-hills-green">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                    Enough stock for pending orders
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs sm:text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-hills-text">
                  <Package className="h-4 w-4 text-hills-green" />
                  Product Demand Summary
                </span>
                <span className="text-hills-muted">·</span>
                <span className="text-hills-secondary">
                  <strong className="tabular-nums text-hills-text">
                    {demandData.summary.totalUnitsDemanded}
                  </strong>{' '}
                  total {demandData.summary.totalUnitsDemanded === 1 ? 'unit' : 'units'} across{' '}
                  <strong className="tabular-nums text-hills-text">
                    {demandData.summary.totalOrdersCount}
                  </strong>{' '}
                  {demandData.summary.totalOrdersCount === 1 ? 'order' : 'orders'}
                </span>
                <span className="text-hills-muted">·</span>
                <span className="font-semibold text-hills-green tabular-nums">
                  {demandData.summary.pendingUnitsToDeliver} pending dispatch
                </span>
                <span className="text-hills-muted">·</span>
                <span className="font-semibold text-hills-text tabular-nums">
                  {demandData.summary.totalValueFormatted}
                </span>
              </div>
              <span className="text-xs text-hills-muted">
                Pick a product above or click a chip below
              </span>
            </div>

            {demandedProductsList.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {demandedProductsList.map((prod) => (
                  <button
                    key={prod.addonProductId}
                    type="button"
                    onClick={() =>
                      updateParams({ productId: prod.addonProductId, page: 1 })
                    }
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      prod.stockShortfallQty > 0
                        ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-hills-border bg-hills-canvas/60 text-hills-text hover:border-hills-green hover:bg-hills-green-soft/60'
                    }`}
                  >
                    <span className="font-semibold">{prod.productName}</span>
                    <span className="text-hills-muted">({prod.unitLabel})</span>
                    <span className="rounded-full bg-hills-green px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                      {prod.totalDemandQty}
                    </span>
                    {prod.pendingToDeliverQty > 0 ? (
                      <span className="text-[11px] text-hills-secondary">
                        {prod.pendingToDeliverQty} pending
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-xs text-hills-muted">
                No product demand recorded for the current filter yet — select any product from the dropdown to inspect its stock and order history.
              </p>
            )}
          </div>
        )
      ) : null}

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadOrders()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={7} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No extra orders found"
          description="Orders placed by customers on the storefront, mobile app, or via phone appear here."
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
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <div className="flex items-center gap-2">
                <StatusBadge
                  label={ORDER_STATUS_LABELS[selected.status]}
                  tone={orderTone(selected.status)}
                />
                <span className="text-base font-bold tabular-nums text-hills-text">
                  {selected.totalAmountFormatted}
                </span>
              </div>
              <button
                type="button"
                disabled={downloadingPdfId === selected.id}
                onClick={() => void handleDownloadInvoice(selected)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5 text-hills-green" />
                {downloadingPdfId === selected.id ? 'Generating...' : 'Invoice PDF'}
              </button>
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

            {/* Pricing & Payment Breakdown */}
            <div className="rounded-xl border border-hills-border bg-white p-4 text-xs space-y-2">
              <p className="font-semibold uppercase tracking-wide text-hills-muted">
                Payment &amp; Tax Breakdown
              </p>
              <div className="flex justify-between text-hills-secondary">
                <span>Payment Mode</span>
                <span className="font-semibold text-hills-text">
                  {selected.paymentMethodLabel ??
                    (selected.paymentMethod
                      ? PAYMENT_METHOD_LABELS[selected.paymentMethod]
                      : 'Cash on Delivery')}
                </span>
              </div>
              {selected.paymentGatewayStatusLabel ? (
                <div className="flex justify-between text-hills-secondary">
                  <span>Payment Status</span>
                  <span className="font-semibold text-hills-text">
                    {selected.paymentGatewayStatusLabel}
                  </span>
                </div>
              ) : null}
              {(selected.subtotalMinor ?? 0) > 0 ? (
                <div className="flex justify-between text-hills-secondary">
                  <span>Subtotal</span>
                  <span className="tabular-nums">{formatInrFromMinor(selected.subtotalMinor ?? 0)}</span>
                </div>
              ) : null}
              {(selected.discountMinor ?? 0) > 0 ? (
                <div className="flex justify-between text-hills-green">
                  <span>Coupon Discount{selected.couponCode ? ` (${selected.couponCode})` : ''}</span>
                  <span className="tabular-nums">−{formatInrFromMinor(selected.discountMinor ?? 0)}</span>
                </div>
              ) : null}
              {(selected.gstMinor ?? 0) > 0 ? (
                <div className="flex justify-between text-hills-secondary">
                  <span>GST / Tax</span>
                  <span className="tabular-nums">
                    {selected.gstFormatted ?? formatInrFromMinor(selected.gstMinor ?? 0)}
                  </span>
                </div>
              ) : null}
              {(selected.deliveryFeeMinor ?? 0) > 0 ? (
                <div className="flex justify-between text-hills-secondary">
                  <span>Delivery Fee</span>
                  <span className="tabular-nums">
                    {selected.deliveryFeeFormatted ?? formatInrFromMinor(selected.deliveryFeeMinor ?? 0)}
                  </span>
                </div>
              ) : null}
              <div className="flex justify-between border-t border-hills-border pt-2 text-sm font-bold text-hills-text">
                <span>Total Payable</span>
                <span className="tabular-nums">{selected.totalAmountFormatted}</span>
              </div>
              {(selected.onlinePayableMinor ?? 0) > 0 && (selected.codPayableMinor ?? 0) > 0 ? (
                <div className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-900">
                  Online Advance: {formatInrFromMinor(selected.onlinePayableMinor ?? 0)} · Cash on
                  Delivery: {formatInrFromMinor(selected.codPayableMinor ?? 0)}
                </div>
              ) : null}
            </div>

            {canEditOrder && selected.status !== 'DELIVERED' && selected.status !== 'CANCELLED' ? (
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

      {/* Create Phone/WhatsApp Order Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create Phone / WhatsApp Order"
        subtitle="Place an extra product order directly on a customer's account"
      >
        <form onSubmit={handleCreateOrder} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="ord-cust-search" className="block text-xs font-semibold text-hills-text">
              Select Customer *
            </label>
            <input
              id="ord-cust-search"
              type="text"
              value={customerSearch}
              onChange={(e) => setCustomerSearch(e.target.value)}
              placeholder="Filter customers by name or phone..."
              className="w-full rounded-xl border border-hills-border px-3 py-2 text-xs"
            />
            <select
              required
              value={cCustomerId}
              onChange={(e) => handleCustomerPick(e.target.value)}
              className="w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            >
              <option value="">Choose an approved customer...</option>
              {filteredCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName} ({c.phone})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-hills-text">Order Items *</p>
              <button
                type="button"
                disabled={products.length === 0}
                onClick={() =>
                  setCLines((prev) => [
                    ...prev,
                    { addonProductId: products[0]?.id ?? '', quantity: 1 },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1 text-xs font-semibold text-hills-green hover:bg-hills-subtle disabled:opacity-50"
              >
                <Plus className="h-3 w-3" />
                Add Product
              </button>
            </div>
            {products.length === 0 ? (
              <p className="text-xs text-hills-muted">No in-stock extra products available.</p>
            ) : (
              cLines.map((line, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <select
                    value={line.addonProductId}
                    onChange={(e) =>
                      setCLines((prev) =>
                        prev.map((l, i) =>
                          i === idx ? { ...l, addonProductId: e.target.value } : l,
                        ),
                      )
                    }
                    className="flex-1 rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.priceFormatted} · {p.stockQty} left)
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={line.quantity}
                    onChange={(e) =>
                      setCLines((prev) =>
                        prev.map((l, i) =>
                          i === idx
                            ? { ...l, quantity: Math.max(1, Number(e.target.value) || 1) }
                            : l,
                        ),
                      )
                    }
                    className="w-16 rounded-xl border border-hills-border px-2.5 py-2 text-xs text-center tabular-nums"
                  />
                  {cLines.length > 1 ? (
                    <button
                      type="button"
                      onClick={() => setCLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="rounded-lg border border-red-200 p-1.5 text-hills-danger hover:bg-red-50"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
              ))
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ord-pay" className="block text-xs font-medium text-hills-secondary">
                Payment Mode
              </label>
              <select
                id="ord-pay"
                value={cPaymentMethod}
                onChange={(e) =>
                  setCPaymentMethod(e.target.value as 'COD' | 'CASHFREE_ONLINE' | 'PARTIAL_COD')
                }
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-xs"
              >
                <option value="COD">Cash on Delivery</option>
                <option value="CASHFREE_ONLINE">Online Payment</option>
                <option value="PARTIAL_COD">Partial COD</option>
              </select>
            </div>
            <div>
              <label htmlFor="ord-coupon" className="block text-xs font-medium text-hills-secondary">
                Coupon / Voucher (optional)
              </label>
              <input
                id="ord-coupon"
                type="text"
                value={cCouponCode}
                onChange={(e) => setCCouponCode(e.target.value.toUpperCase())}
                placeholder="e.g. FRESH10"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-xs uppercase"
              />
            </div>
          </div>

          <div>
            <label htmlFor="ord-addr" className="block text-xs font-medium text-hills-secondary">
              Delivery Address
            </label>
            <input
              id="ord-addr"
              type="text"
              value={cAddress}
              onChange={(e) => setCAddress(e.target.value)}
              placeholder="Defaults to customer's saved address"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="ord-note" className="block text-xs font-medium text-hills-secondary">
              Delivery Note (optional)
            </label>
            <input
              id="ord-note"
              type="text"
              value={cNote}
              onChange={(e) => setCNote(e.target.value)}
              placeholder="e.g. Ordered on WhatsApp — leave at security gate"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={creatingOrder || !cCustomerId || cLines.length === 0}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
          >
            {creatingOrder ? 'Creating Order...' : 'Place Order'}
          </button>
        </form>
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
    <Suspense fallback={<TableSkeleton rows={5} cols={7} />}>
      <OrdersInner />
    </Suspense>
  );
}
