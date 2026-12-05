'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  MessageCircle,
  Phone,
  Search,
  Share2,
  TrendingUp,
} from 'lucide-react';
import { ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '@milkmania/shared';
import { vendorOpsApi } from '@/lib/vendor-api';
import { OwnerHistorySection } from '@/components/OwnerHistorySection';

export default function OwnerCommandCenterPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof vendorOpsApi.getOwnerOverview>> | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (q?: string) => {
    setLoading(true);
    try {
      const res = await vendorOpsApi.getOwnerOverview(q);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleShareWhatsApp = () => {
    if (!data) return;
    const text = [
      `Organic HILLS Daily Owner Summary (${data.todayYmd})`,
      `• Approved Customers: ${data.kpis.approvedCustomers}`,
      `• Active Milk Plans: ${data.kpis.activeMilkSubscriptions}`,
      `• Recent Sales: ${data.kpis.recentSalesFormatted}`,
      `• Customer Wallet Pool: ${data.kpis.totalWalletBalanceFormatted}`,
      `• Delivered Today: ${data.kpis.todayDeliveredCount}/${data.kpis.todayTotalScheduled}`,
      `• Paused Tomorrow: ${data.heldCustomersTomorrow.length} customers`,
      `• Low Stock Alerts: ${data.kpis.lowStockCount}`,
    ].join('\n');
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">Owner Command Center</h1>
          <p className="text-xs text-hills-secondary sm:text-sm">
            Live business KPIs, 7 PM cutoff countdown, next-day paused customers, margins, and order
            search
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

      {loading && !data ? (
        <div className="rounded-2xl border border-hills-border bg-white p-8 text-center text-sm text-hills-muted">
          Loading Owner Command Center...
        </div>
      ) : data ? (
        <>
          {/* KPI Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Approved Customers</p>
              <p className="mt-1 text-2xl font-black text-hills-text tabular-nums">
                {data.kpis.approvedCustomers}
              </p>
              <p className="text-[11px] text-hills-green font-semibold">
                {data.kpis.activeMilkSubscriptions} active milk plans
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Recent Store Sales</p>
              <p className="mt-1 text-2xl font-black text-hills-brown tabular-nums">
                {data.kpis.recentSalesFormatted}
              </p>
              <p className="text-[11px] text-hills-secondary">
                Wallet pool: {data.kpis.totalWalletBalanceFormatted}
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-white p-4">
              <p className="text-xs font-semibold text-hills-muted">Today&apos;s Deliveries</p>
              <p className="mt-1 text-2xl font-black text-hills-green tabular-nums">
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
              <p className="mt-1 text-2xl font-black text-amber-900 tabular-nums">
                {String(data.cutoffHourIst).padStart(2, '0')}:
                {String(data.cutoffMinuteIst).padStart(2, '0')} IST
              </p>
              <p className="text-[11px] text-amber-800">
                Low stock items: <strong>{data.kpis.lowStockCount}</strong>
              </p>
            </div>
          </div>

          {/* Search Orders by ID / Phone */}
          <section className="rounded-2xl border border-hills-border bg-white p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <h2 className="text-base font-bold text-hills-text">Order Lookup (ID / Phone)</h2>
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
                    className="rounded-xl border border-hills-border py-2 pl-9 pr-3 text-xs sm:text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white"
                >
                  Search
                </button>
              </form>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-hills-border text-hills-muted">
                    <th className="py-2 pr-4">Order #</th>
                    <th className="py-2 pr-4">Customer</th>
                    <th className="py-2 pr-4">Payment</th>
                    <th className="py-2 pr-4">Status</th>
                    <th className="py-2">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentOrders.map((ord) => (
                    <tr key={ord.id} className="border-b border-hills-border/60">
                      <td className="py-2.5 pr-4 font-bold text-hills-text">{ord.orderNumber}</td>
                      <td className="py-2.5 pr-4">
                        <p className="font-semibold">{ord.customerName}</p>
                        <p className="text-[11px] text-hills-muted">{ord.customerPhone}</p>
                      </td>
                      <td className="py-2.5 pr-4 text-xs">
                        {PAYMENT_METHOD_LABELS[ord.paymentMethod] ?? 'Online Payment'}
                      </td>
                      <td className="py-2.5 pr-4 font-semibold">
                        {ORDER_STATUS_LABELS[ord.status as keyof typeof ORDER_STATUS_LABELS] ?? 'Placed'}
                      </td>
                      <td className="py-2.5 font-extrabold text-hills-brown tabular-nums">
                        {ord.totalAmountFormatted}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Held/Paused Tomorrow Follow-up + Product Margins */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-2xl border border-hills-border bg-white p-5 space-y-3">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-5 w-5 text-amber-600" />
                <h2 className="text-base font-bold text-hills-text">
                  Paused / Held Tomorrow ({data.tomorrowYmd})
                </h2>
              </div>
              {data.heldCustomersTomorrow.length === 0 ? (
                <p className="text-sm text-hills-muted">
                  Zero paused milk deliveries for tomorrow!
                </p>
              ) : (
                <div className="space-y-2">
                  {data.heldCustomersTomorrow.map((c) => (
                    <div
                      key={c.leaveId}
                      className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs"
                    >
                      <div>
                        <p className="font-bold text-hills-text">{c.customerName}</p>
                        <p className="text-hills-secondary">
                          {c.phone} · {c.reason}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <a
                          href={`tel:${c.phone}`}
                          className="rounded-lg border border-hills-border bg-white p-1.5 text-hills-text"
                          aria-label="Call customer"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                        <a
                          href={`https://wa.me/${c.phone.replace(/[^\d]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="rounded-lg bg-hills-green p-1.5 text-white"
                          aria-label="WhatsApp customer"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-2xl border border-hills-border bg-white p-5 space-y-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-hills-green" />
                <h2 className="text-base font-bold text-hills-text">Product Cost &amp; Margins</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-hills-border text-hills-muted">
                      <th className="py-2 pr-3">Product</th>
                      <th className="py-2 pr-3">Cost</th>
                      <th className="py-2 pr-3">Selling</th>
                      <th className="py-2">Margin</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.productMargins.map((pm) => (
                      <tr key={pm.id} className="border-b border-hills-border/60">
                        <td className="py-2 pr-3 font-semibold text-hills-text">{pm.name}</td>
                        <td className="py-2 pr-3 tabular-nums text-hills-muted">
                          {pm.costPriceFormatted}
                        </td>
                        <td className="py-2 pr-3 tabular-nums font-bold">{pm.priceFormatted}</td>
                        <td className="py-2 font-bold text-hills-green tabular-nums">
                          {pm.marginFormatted} ({pm.marginPct}%)
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>

          {/* Previous Data & Operations History */}
          <OwnerHistorySection />
        </>
      ) : null}
    </div>
  );
}
