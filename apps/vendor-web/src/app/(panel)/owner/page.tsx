'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Droplets, Search, Share2, TrendingUp } from 'lucide-react';
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { vendorOpsApi } from '@/lib/vendor-api';
import { OwnerHistorySection } from '@/components/OwnerHistorySection';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type OwnerOverviewData = Awaited<ReturnType<typeof vendorOpsApi.getOwnerOverview>>;
type RecentOrderRow = OwnerOverviewData['recentOrders'][number];
type ProductMarginRow = OwnerOverviewData['productMargins'][number];

function parseCurrencySortValue(formatted: string): number {
  const num = Number(formatted.replace(/[^0-9.-]/g, ''));
  return Number.isFinite(num) ? num : 0;
}

export default function OwnerCommandCenterPage() {
  const [data, setData] = useState<OwnerOverviewData | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await vendorOpsApi.getOwnerOverview(q);
      setData(res);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load Owner Command Center right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleShareWhatsApp = () => {
    if (!data) return;
    const tomorrowSummary = data.tomorrowDemand
      ? `• Tomorrow's Milk Demand (${data.tomorrowYmd}): ${data.tomorrowDemand.totalLitres.toFixed(1)} L (${data.tomorrowDemand.totalPouches} pouches${
          data.tomorrowDemand.extraRequestCount > 0
            ? `, +${data.tomorrowDemand.extraLitres.toFixed(1)} L extra from ${data.tomorrowDemand.extraRequestCount} request${data.tomorrowDemand.extraRequestCount === 1 ? '' : 's'}`
            : ''
        })`
      : null;
    const text = [
      `Organic HILLS Daily Owner Summary (${data.todayYmd})`,
      `• Approved Customers: ${data.kpis.approvedCustomers}`,
      `• Active Milk Plans: ${data.kpis.activeMilkSubscriptions}`,
      `• Recent Sales: ${data.kpis.recentSalesFormatted}`,
      `• Customer Wallet Pool: ${data.kpis.totalWalletBalanceFormatted}`,
      `• Delivered Today: ${data.kpis.todayDeliveredCount}/${data.kpis.todayTotalScheduled}`,
      ...(tomorrowSummary ? [tomorrowSummary] : []),
      `• Paused Tomorrow: ${data.heldCustomersTomorrow.length} customers`,
      `• Low Stock Items: ${data.kpis.lowStockCount}`,
    ].join('\n');
    window.open(
      `https://wa.me/?text=${encodeURIComponent(text)}`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  const orderColumns: TableColumn<RecentOrderRow>[] = [
    {
      key: 'orderNumber',
      header: 'Order #',
      sortValue: (row) => row.orderNumber,
      render: (row) => (
        <span className="font-bold text-hills-text">{row.orderNumber}</span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (row) => row.customerName,
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.customerName}</p>
          <p className="text-[11px] text-hills-muted">{row.customerPhone}</p>
        </div>
      ),
    },
    {
      key: 'items',
      header: 'Items',
      align: 'right',
      sortValue: (row) => row.itemCount,
      render: (row) => (
        <span className="text-xs font-medium tabular-nums text-hills-secondary">
          {row.itemCount} {row.itemCount === 1 ? 'item' : 'items'}
        </span>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      sortValue: (row) =>
        PAYMENT_METHOD_LABELS[row.paymentMethod] ?? 'Online Payment',
      render: (row) => (
        <span className="text-xs text-hills-secondary">
          {PAYMENT_METHOD_LABELS[row.paymentMethod] ?? 'Online Payment'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (row) =>
        ORDER_STATUS_LABELS[row.status as keyof typeof ORDER_STATUS_LABELS] ?? 'Placed',
      render: (row) => (
        <StatusBadge
          label={
            ORDER_STATUS_LABELS[row.status as keyof typeof ORDER_STATUS_LABELS] ??
            'Placed'
          }
          tone={orderTone(row.status)}
        />
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (row) => parseCurrencySortValue(row.totalAmountFormatted),
      render: (row) => (
        <span className="font-extrabold tabular-nums text-hills-brown">
          {row.totalAmountFormatted}
        </span>
      ),
    },
  ];

  const marginColumns: TableColumn<ProductMarginRow>[] = [
    {
      key: 'name',
      header: 'Product',
      sortValue: (row) => row.name,
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.name}</p>
          {row.sku ? <p className="text-[11px] text-hills-muted">{row.sku}</p> : null}
        </div>
      ),
    },
    {
      key: 'stockQty',
      header: 'Stock',
      align: 'right',
      sortValue: (row) => row.stockQty,
      render: (row) => (
        <StatusBadge
          label={`${row.stockQty} in stock`}
          tone={row.stockQty <= 5 ? 'amber' : 'neutral'}
        />
      ),
    },
    {
      key: 'cost',
      header: 'Cost Price',
      align: 'right',
      sortValue: (row) => parseCurrencySortValue(row.costPriceFormatted),
      render: (row) => (
        <span className="tabular-nums text-hills-secondary">
          {row.costPriceFormatted}
        </span>
      ),
    },
    {
      key: 'selling',
      header: 'Selling Price',
      align: 'right',
      sortValue: (row) => parseCurrencySortValue(row.priceFormatted),
      render: (row) => (
        <span className="font-bold tabular-nums text-hills-text">
          {row.priceFormatted}
        </span>
      ),
    },
    {
      key: 'margin',
      header: 'Margin',
      align: 'right',
      sortValue: (row) => row.marginPct,
      render: (row) => (
        <span className="font-bold tabular-nums text-hills-green">
          {row.marginFormatted} ({row.marginPct}%)
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Owner Command Center
          </h1>
          <p className="text-xs text-hills-secondary sm:text-sm">
            Live business KPIs, cutoff timer, store order lookup, product margins, and operations history
          </p>
        </div>
        <button
          type="button"
          onClick={handleShareWhatsApp}
          disabled={!data}
          className="inline-flex items-center gap-2 rounded-xl bg-hills-green px-4 py-2 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50 sm:text-sm"
        >
          <Share2 className="h-4 w-4" />
          Share Daily Report on WhatsApp
        </button>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void load(query)} />
      ) : null}

      {loading && !data ? (
        <TableSkeleton rows={5} cols={6} />
      ) : data ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Approved Customers</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-hills-text">
                {data.kpis.approvedCustomers}
              </p>
              <p className="text-[11px] font-semibold text-hills-green">
                {data.kpis.activeMilkSubscriptions} active milk plans
              </p>
            </div>
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4">
              <p className="flex items-center gap-1 text-xs font-bold text-sky-900">
                <Droplets className="h-3.5 w-3.5" />
                Tomorrow&apos;s Milk ({data.tomorrowYmd})
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-sky-950">
                {(data.tomorrowDemand?.totalLitres ?? 0).toFixed(1)} L
              </p>
              <p className="text-[11px] font-semibold text-sky-800">
                {data.tomorrowDemand?.totalPouches ?? 0} pouches
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Recent Store Sales</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-hills-brown">
                {data.kpis.recentSalesFormatted}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Wallet pool: {data.kpis.totalWalletBalanceFormatted}
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Today&apos;s Deliveries</p>
              <p className="mt-1 text-2xl font-black tabular-nums text-hills-green">
                {data.kpis.todayDeliveredCount} / {data.kpis.todayTotalScheduled}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Open support tickets: {data.kpis.openTicketsCount}
              </p>
            </div>
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <p className="flex items-center gap-1 text-xs font-bold text-amber-900">
                <Clock className="h-3.5 w-3.5" />
                Tomorrow&apos;s Cutoff
              </p>
              <p className="mt-1 text-2xl font-black tabular-nums text-amber-900">
                {String(data.cutoffHourIst).padStart(2, '0')}:
                {String(data.cutoffMinuteIst).padStart(2, '0')} IST
              </p>
              <p className="text-[11px] text-amber-800">
                Daily change cutoff time
              </p>
            </div>
          </div>

          {/* Search Orders by ID / Phone — Uniform Sortable DataTable */}
          <section className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-bold text-hills-text">
                  Order Lookup ({data.recentOrders.length})
                </h2>
                <p className="text-xs text-hills-secondary">
                  Search store orders by order number, customer name, or phone number
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void load(query);
                }}
                className="flex gap-2"
              >
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-hills-muted" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Order #, Name, or Phone..."
                    aria-label="Search orders by order number, customer name, or phone"
                    className="rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-xs sm:text-sm focus:border-hills-green focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
                >
                  Search
                </button>
              </form>
            </div>

            {data.recentOrders.length === 0 ? (
              <EmptyState
                title="No matching orders"
                description="Try clearing the search box or checking another order number or phone."
                actionLabel={query ? 'Reset Search' : undefined}
                onAction={
                  query
                    ? () => {
                        setQuery('');
                        void load('');
                      }
                    : undefined
                }
              />
            ) : (
              <DataTable<RecentOrderRow>
                columns={orderColumns}
                rows={data.recentOrders}
                rowKey={(row) => row.id}
                clientPagination
                defaultPageSize={10}
              />
            )}
          </section>

          {/* Product Cost & Margins — Uniform Sortable DataTable */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-hills-green" />
              <div>
                <h2 className="text-base font-bold text-hills-text">
                  Product Cost &amp; Margins ({data.productMargins.length})
                </h2>
                <p className="text-xs text-hills-secondary">
                  Compare product cost price, selling price, current stock, and profit margins
                </p>
              </div>
            </div>

            {data.productMargins.length === 0 ? (
              <EmptyState
                title="No products configured yet"
                description="Store products and profit margins will appear here once added to the catalog."
              />
            ) : (
              <DataTable<ProductMarginRow>
                columns={marginColumns}
                rows={data.productMargins}
                rowKey={(row) => row.id}
                clientPagination
                defaultPageSize={10}
              />
            )}
          </section>

          {/* Previous Data & Operations History */}
          <OwnerHistorySection />
        </>
      ) : null}
    </div>
  );
}
