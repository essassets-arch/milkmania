'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, History, RefreshCw } from 'lucide-react';
import { vendorOpsApi } from '@/lib/vendor-api';

type OwnerHistoryData = Awaited<ReturnType<typeof vendorOpsApi.getOwnerHistory>>;

function shiftIstDays(baseYmd: string, deltaDays: number): string {
  const ms = Date.parse(`${baseYmd}T00:00:00.000Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

function getTodayIstYmd(): string {
  const istMs = Date.now() + 330 * 60_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

export function OwnerHistorySection() {
  const todayYmd = getTodayIstYmd();
  const [fromDate, setFromDate] = useState(() => shiftIstDays(todayYmd, -13));
  const [toDate, setToDate] = useState(() => todayYmd);
  const [activePreset, setActivePreset] = useState<'7d' | '14d' | '30d' | 'custom'>('14d');
  const [data, setData] = useState<OwnerHistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async (from: string, to: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await vendorOpsApi.getOwnerHistory(from, to);
      setData(res);
    } catch {
      setErrorMsg('Could not load previous history data right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadHistory(fromDate, toDate);
  }, [loadHistory, fromDate, toDate]);

  const applyPreset = (preset: '7d' | '14d' | '30d') => {
    const end = getTodayIstYmd();
    const days = preset === '7d' ? 6 : preset === '14d' ? 13 : 29;
    const start = shiftIstDays(end, -days);
    setActivePreset(preset);
    setFromDate(start);
    setToDate(end);
  };

  return (
    <section id="history" className="rounded-2xl border border-hills-border bg-white p-5 space-y-5">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <History className="h-5 w-5 text-hills-green" />
          <div>
            <h2 className="text-base font-bold text-hills-text">
              Previous Data &amp; Operations History
            </h2>
            <p className="text-xs text-hills-secondary">
              Day-by-day milk imports, deliveries, leakage, store sales, and past orders
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: '7d', label: 'Last 7 Days' },
              { key: '14d', label: 'Last 14 Days' },
              { key: '30d', label: 'Last 30 Days' },
            ] as const
          ).map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => applyPreset(p.key)}
              className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                activePreset === p.key
                  ? 'bg-hills-green text-white'
                  : 'border border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
              }`}
            >
              {p.label}
            </button>
          ))}

          <div className="flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas/60 px-2.5 py-1 text-xs">
            <Calendar className="h-3.5 w-3.5 text-hills-muted" />
            <input
              type="date"
              aria-label="History from date"
              value={fromDate}
              max={toDate}
              onChange={(e) => {
                setActivePreset('custom');
                setFromDate(e.target.value);
              }}
              className="bg-transparent text-xs font-medium text-hills-text focus:outline-none"
            />
            <span className="text-hills-muted">to</span>
            <input
              type="date"
              aria-label="History to date"
              value={toDate}
              min={fromDate}
              max={todayYmd}
              onChange={(e) => {
                setActivePreset('custom');
                setToDate(e.target.value);
              }}
              className="bg-transparent text-xs font-medium text-hills-text focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={() => void loadHistory(fromDate, toDate)}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
          {errorMsg}
        </div>
      ) : null}

      {loading && !data ? (
        <div className="rounded-xl border border-hills-border bg-hills-canvas/40 p-6 text-center text-xs text-hills-muted">
          Loading historical data...
        </div>
      ) : data ? (
        <>
          {/* Period Totals Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3">
              <p className="text-[11px] font-semibold text-hills-muted">Imported Pouches</p>
              <p className="mt-0.5 text-lg font-black text-hills-text tabular-nums">
                {data.totals.importedPouches}
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3">
              <p className="text-[11px] font-semibold text-hills-muted">Milk Delivered</p>
              <p className="mt-0.5 text-lg font-black text-hills-green tabular-nums">
                {data.totals.deliveredPouches}{' '}
                <span className="text-xs font-semibold text-hills-secondary">
                  ({data.totals.deliveredLitres} L)
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3">
              <p className="text-[11px] font-semibold text-hills-muted">Milk Revenue</p>
              <p className="mt-0.5 text-lg font-black text-hills-brown tabular-nums">
                {data.totals.milkRevenueFormatted}
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3">
              <p className="text-[11px] font-semibold text-hills-muted">Store Sales</p>
              <p className="mt-0.5 text-lg font-black text-hills-brown tabular-nums">
                {data.totals.storeSalesFormatted}{' '}
                <span className="text-xs font-semibold text-hills-secondary">
                  ({data.totals.storeOrdersCount} orders)
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3">
              <p className="text-[11px] font-semibold text-hills-muted">Approved Leakage</p>
              <p className="mt-0.5 text-lg font-black text-amber-700 tabular-nums">
                {data.totals.approvedLeakagePouches} pouches
              </p>
            </div>
          </div>

          {/* Day-by-Day History Table */}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-hills-border text-hills-muted">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 px-3 text-right">Imported</th>
                  <th className="py-2 px-3 text-right">Delivered</th>
                  <th className="py-2 px-3 text-right">Litres</th>
                  <th className="py-2 px-3 text-right">Leakage</th>
                  <th className="py-2 px-3 text-right">Milk Rev.</th>
                  <th className="py-2 px-3 text-right">Orders</th>
                  <th className="py-2 pl-3 text-right">Store Sales</th>
                </tr>
              </thead>
              <tbody>
                {data.dailyRows.map((row) => (
                  <tr key={row.date} className="border-b border-hills-border/60 hover:bg-hills-canvas/40">
                    <td className="py-2.5 pr-3 font-semibold text-hills-text tabular-nums">
                      {row.date}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.importedPouches}</td>
                    <td className="py-2.5 px-3 text-right font-semibold text-hills-green tabular-nums">
                      {row.deliveredPouches}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.deliveredLitres} L</td>
                    <td className="py-2.5 px-3 text-right tabular-nums text-amber-700">
                      {row.approvedLeakagePouches}
                    </td>
                    <td className="py-2.5 px-3 text-right font-semibold text-hills-text tabular-nums">
                      {row.milkRevenueFormatted}
                    </td>
                    <td className="py-2.5 px-3 text-right tabular-nums">{row.storeOrdersCount}</td>
                    <td className="py-2.5 pl-3 text-right font-bold text-hills-brown tabular-nums">
                      {row.storeSalesFormatted}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Past Orders in Selected Range */}
          {data.orders.length > 0 ? (
            <div className="space-y-2 pt-2">
              <h3 className="text-sm font-bold text-hills-text">
                Orders in Selected Period ({data.orders.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-hills-border text-hills-muted">
                      <th className="py-2 pr-3">Order #</th>
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Customer</th>
                      <th className="py-2 pr-3">Payment</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((ord) => (
                      <tr key={ord.id} className="border-b border-hills-border/60">
                        <td className="py-2 pr-3 font-bold text-hills-text">{ord.orderNumber}</td>
                        <td className="py-2 pr-3 text-xs text-hills-muted tabular-nums">
                          {new Date(ord.createdAt).toLocaleDateString('en-IN')}
                        </td>
                        <td className="py-2 pr-3">
                          <p className="font-semibold">{ord.customerName}</p>
                          <p className="text-[11px] text-hills-muted">{ord.customerPhone}</p>
                        </td>
                        <td className="py-2 pr-3 text-xs">{ord.paymentMethod}</td>
                        <td className="py-2 pr-3 font-semibold">{ord.status}</td>
                        <td className="py-2 text-right font-bold text-hills-brown tabular-nums">
                          {ord.totalAmountFormatted}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
