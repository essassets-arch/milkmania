'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { History, RefreshCw } from 'lucide-react';
import { addDaysIst, getTodayIst, ORDER_STATUS_LABELS, PAYMENT_METHOD_LABELS } from '@milkmania/shared';
import { vendorOpsApi } from '@/lib/vendor-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { DateRangeControl } from '@/components/ui/DateRangeControl';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

type OwnerHistoryData = Awaited<ReturnType<typeof vendorOpsApi.getOwnerHistory>>;
type DailyRow = OwnerHistoryData['dailyRows'][number];
type HistoryOrderRow = OwnerHistoryData['orders'][number];

export function OwnerHistorySection() {
  const todayYmd = getTodayIst();
  const [fromDate, setFromDate] = useState(() => addDaysIst(todayYmd, -13));
  const [toDate, setToDate] = useState(() => todayYmd);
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

  const dailyColumns: TableColumn<DailyRow>[] = [
    {
      key: 'date',
      header: 'Date',
      sortValue: (row) => row.date,
      render: (row) => (
        <span className="font-semibold tabular-nums text-hills-text">{row.date}</span>
      ),
    },
    {
      key: 'imported',
      header: 'Imported',
      align: 'right',
      sortValue: (row) => row.importedPouches,
      render: (row) => <span className="tabular-nums">{row.importedPouches}</span>,
    },
    {
      key: 'delivered',
      header: 'Delivered',
      align: 'right',
      sortValue: (row) => row.deliveredPouches,
      render: (row) => (
        <span className="font-semibold tabular-nums text-hills-green">
          {row.deliveredPouches}
        </span>
      ),
    },
    {
      key: 'litres',
      header: 'Litres',
      align: 'right',
      sortValue: (row) => row.deliveredLitres,
      render: (row) => <span className="tabular-nums">{row.deliveredLitres} L</span>,
    },
    {
      key: 'leakage',
      header: 'Leakage',
      align: 'right',
      sortValue: (row) => row.approvedLeakagePouches,
      render: (row) => (
        <span className="tabular-nums text-amber-700">{row.approvedLeakagePouches}</span>
      ),
    },
    {
      key: 'milkRev',
      header: 'Milk Revenue',
      align: 'right',
      sortValue: (row) => row.milkRevenueMinor,
      render: (row) => (
        <span className="font-semibold tabular-nums text-hills-text">
          {row.milkRevenueFormatted}
        </span>
      ),
    },
    {
      key: 'orders',
      header: 'Orders',
      align: 'right',
      sortValue: (row) => row.storeOrdersCount,
      render: (row) => <span className="tabular-nums">{row.storeOrdersCount}</span>,
    },
    {
      key: 'storeSales',
      header: 'Store Sales',
      align: 'right',
      sortValue: (row) => row.storeSalesMinor,
      render: (row) => (
        <span className="font-bold tabular-nums text-hills-brown">
          {row.storeSalesFormatted}
        </span>
      ),
    },
  ];

  const orderColumns: TableColumn<HistoryOrderRow>[] = [
    {
      key: 'orderNumber',
      header: 'Order #',
      sortValue: (ord) => ord.orderNumber,
      render: (ord) => <span className="font-bold text-hills-text">{ord.orderNumber}</span>,
    },
    {
      key: 'date',
      header: 'Date',
      sortValue: (ord) => new Date(ord.createdAt).getTime(),
      render: (ord) => (
        <span className="text-xs text-hills-muted tabular-nums">
          {new Date(ord.createdAt).toLocaleDateString('en-IN')}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (ord) => ord.customerName,
      render: (ord) => (
        <div>
          <p className="font-semibold text-hills-text">{ord.customerName}</p>
          <p className="text-[11px] text-hills-muted">{ord.customerPhone}</p>
        </div>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      sortValue: (ord) =>
        PAYMENT_METHOD_LABELS[ord.paymentMethod as keyof typeof PAYMENT_METHOD_LABELS] ??
        'Online Payment',
      render: (ord) => (
        <span className="text-xs text-hills-secondary">
          {PAYMENT_METHOD_LABELS[ord.paymentMethod as keyof typeof PAYMENT_METHOD_LABELS] ??
            'Online Payment'}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (ord) =>
        ORDER_STATUS_LABELS[ord.status as keyof typeof ORDER_STATUS_LABELS] ?? 'Placed',
      render: (ord) => (
        <StatusBadge
          label={ORDER_STATUS_LABELS[ord.status as keyof typeof ORDER_STATUS_LABELS] ?? 'Placed'}
          tone={orderTone(ord.status)}
        />
      ),
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (ord) => Number(ord.totalAmountFormatted.replace(/[^0-9.-]/g, '')) || 0,
      render: (ord) => (
        <span className="font-bold tabular-nums text-hills-brown">
          {ord.totalAmountFormatted}
        </span>
      ),
    },
  ];

  return (
    <section id="history" className="space-y-5">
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
          <DateRangeControl
            fromDate={fromDate}
            toDate={toDate}
            showTomorrow={false}
            maxDate={todayYmd}
            onChange={({ fromDate: nextFrom, toDate: nextTo }) => {
              setFromDate(nextFrom);
              setToDate(nextTo);
            }}
          />
          <button
            type="button"
            onClick={() => void loadHistory(fromDate, toDate)}
            className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadHistory(fromDate, toDate)} />
      ) : null}

      {loading && !data ? (
        <TableSkeleton rows={6} cols={8} />
      ) : data ? (
        <>
          {/* Period Totals Strip */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            <div className="rounded-xl border border-hills-border bg-white p-3.5">
              <p className="text-[11px] font-semibold text-hills-muted">Imported Pouches</p>
              <p className="mt-0.5 text-lg font-black text-hills-text tabular-nums">
                {data.totals.importedPouches}
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-white p-3.5">
              <p className="text-[11px] font-semibold text-hills-muted">Milk Delivered</p>
              <p className="mt-0.5 text-lg font-black text-hills-green tabular-nums">
                {data.totals.deliveredPouches}{' '}
                <span className="text-xs font-semibold text-hills-secondary">
                  ({data.totals.deliveredLitres} L)
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-white p-3.5">
              <p className="text-[11px] font-semibold text-hills-muted">Milk Revenue</p>
              <p className="mt-0.5 text-lg font-black text-hills-brown tabular-nums">
                {data.totals.milkRevenueFormatted}
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-white p-3.5">
              <p className="text-[11px] font-semibold text-hills-muted">Store Sales</p>
              <p className="mt-0.5 text-lg font-black text-hills-brown tabular-nums">
                {data.totals.storeSalesFormatted}{' '}
                <span className="text-xs font-semibold text-hills-secondary">
                  ({data.totals.storeOrdersCount} orders)
                </span>
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-white p-3.5">
              <p className="text-[11px] font-semibold text-hills-muted">Approved Leakage</p>
              <p className="mt-0.5 text-lg font-black text-amber-700 tabular-nums">
                {data.totals.approvedLeakagePouches} pouches
              </p>
            </div>
          </div>

          {/* Day-by-Day Sortable Table */}
          {data.dailyRows.length === 0 ? (
            <EmptyState
              title="No daily records in this date range"
              description="Try shifting the date range backward or selecting Last 30 Days."
            />
          ) : (
            <DataTable
              columns={dailyColumns}
              rows={data.dailyRows}
              rowKey={(row) => row.date}
              defaultSort={{ key: 'date', order: 'desc' }}
              clientPagination
              defaultPageSize={25}
            />
          )}

          {/* Past Orders in Selected Range */}
          {data.orders.length > 0 ? (
            <div className="space-y-3 pt-2">
              <h3 className="text-base font-bold text-hills-text">
                Orders in Selected Period ({data.orders.length})
              </h3>
              <DataTable
                columns={orderColumns}
                rows={data.orders}
                rowKey={(ord) => ord.id}
                defaultSort={{ key: 'date', order: 'desc' }}
                clientPagination
                defaultPageSize={10}
              />
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
