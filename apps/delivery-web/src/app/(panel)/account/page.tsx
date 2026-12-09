'use client';

import React, { useEffect, useState } from 'react';
import { Banknote, FileText, MapPin, Truck, Wallet } from 'lucide-react';
import { formatInrFromMinor, getTodayIst } from '@milkmania/shared';
import { useAuth } from '@/lib/auth-context';
import {
  deliveryApi,
  type AssignedRouteZone,
  type MyCashEntriesResponse,
  type MyCashEntryItem,
  type MyCodCashResponse,
  type MyCodCollectionItem,
  type MyEarningsResponse,
} from '@/lib/delivery-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, TableSkeleton } from '@/components/ui/UiStates';

export default function AccountAndEarningsPage() {
  const { user } = useAuth();
  const [month, setMonth] = useState(() => getTodayIst().slice(0, 7));
  const [loading, setLoading] = useState(true);
  const [earnings, setEarnings] = useState<MyEarningsResponse | null>(null);
  const [codCash, setCodCash] = useState<MyCodCashResponse | null>(null);
  const [adminCash, setAdminCash] = useState<MyCashEntriesResponse | null>(null);
  const [assignedZones, setAssignedZones] = useState<AssignedRouteZone[]>([]);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      deliveryApi.getMyEarnings(month).catch(() => null),
      deliveryApi.getMyCodCash().catch(() => null),
      deliveryApi.getMyCashEntries().catch(() => null),
      deliveryApi.getRouteByDate(getTodayIst()).catch(() => null),
    ]).then(([eRes, cRes, cashRes, rRes]) => {
      setEarnings(eRes);
      setCodCash(cRes);
      setAdminCash(cashRes);
      setAssignedZones(rRes?.assignedZones ?? []);
      setLoading(false);
    });
  }, [month]);

  const cashColumns: TableColumn<MyCashEntryItem>[] = [
    {
      key: 'entryDate',
      header: 'Date',
      sortValue: (item) => item.entryDate,
      render: (item) => (
        <span className="font-semibold tabular-nums text-hills-text">
          {item.entryDate}
        </span>
      ),
    },
    {
      key: 'type',
      header: 'Type',
      sortValue: (item) => item.entryTypeLabel,
      render: (item) => {
        const isReduction =
          item.entryType === 'REPAYMENT' || item.entryType === 'SALARY_DEDUCTION';
        return (
          <StatusBadge
            label={item.entryTypeLabel}
            tone={isReduction ? 'green' : item.isRecoverable ? 'amber' : 'blue'}
          />
        );
      },
    },
    {
      key: 'mode',
      header: 'Payment Mode',
      sortValue: (item) => item.paymentModeLabel,
      render: (item) => (
        <div className="text-xs">
          <p className="font-medium text-hills-text">{item.paymentModeLabel}</p>
          {item.referenceNo ? (
            <p className="text-[11px] text-hills-muted">Ref: {item.referenceNo}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      sortValue: (item) => item.notes,
      render: (item) => (
        <span className="whitespace-pre-wrap text-xs text-hills-secondary">
          {item.notes}
        </span>
      ),
    },
    {
      key: 'recordedBy',
      header: 'Recorded By',
      sortValue: (item) => item.recordedByName,
      render: (item) => (
        <span className="text-xs text-hills-secondary">{item.recordedByName}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (item) => {
        const isReduction =
          item.entryType === 'REPAYMENT' || item.entryType === 'SALARY_DEDUCTION';
        return isReduction ? -item.amountMinor : item.amountMinor;
      },
      render: (item) => {
        const isReduction =
          item.entryType === 'REPAYMENT' || item.entryType === 'SALARY_DEDUCTION';
        return (
          <span
            className={`text-sm font-extrabold tabular-nums ${
              isReduction ? 'text-hills-green' : 'text-hills-text'
            }`}
          >
            {isReduction ? '−' : '+'}
            {item.amountFormatted}
          </span>
        );
      },
    },
  ];

  const codColumns: TableColumn<MyCodCollectionItem>[] = [
    {
      key: 'collectionDate',
      header: 'Date',
      sortValue: (item) => item.collectionDate,
      render: (item) => (
        <span className="font-semibold tabular-nums text-hills-text">
          {item.collectionDate}
        </span>
      ),
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortValue: (item) => item.customerName,
      render: (item) => (
        <span className="font-semibold text-hills-text">{item.customerName}</span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      sortValue: (item) => item.notes ?? '',
      render: (item) => (
        <span className="text-xs text-hills-secondary">{item.notes || '—'}</span>
      ),
    },
    {
      key: 'status',
      header: 'Settlement',
      sortValue: (item) => (item.handoverId ? 1 : 0),
      render: (item) => (
        <StatusBadge
          label={item.handoverId ? 'Handed Over' : 'Cash in Hand'}
          tone={item.handoverId ? 'green' : 'amber'}
        />
      ),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      sortValue: (item) => item.amountMinor,
      render: (item) => (
        <span className="font-bold tabular-nums text-hills-brown">
          {formatInrFromMinor(item.amountMinor)}
        </span>
      ),
    },
  ];

  const zoneColumns: TableColumn<AssignedRouteZone>[] = [
    {
      key: 'name',
      header: 'Delivery Area',
      sortValue: (z) => z.name,
      render: (z) => (
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-hills-green" />
          <span className="font-semibold text-hills-text">{z.name}</span>
        </div>
      ),
    },
    {
      key: 'pincodes',
      header: 'Covered Pincodes',
      sortValue: (z) => z.pincodes.length,
      render: (z) =>
        z.pincodes.length > 0 ? (
          <div className="flex flex-wrap gap-1">
            {z.pincodes.map((p) => (
              <span
                key={p.pincode}
                className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-800"
              >
                {p.pincode}
              </span>
            ))}
          </div>
        ) : (
          <span className="text-xs text-hills-muted">—</span>
        ),
    },
    {
      key: 'customers',
      header: 'Assigned Customers',
      align: 'right',
      sortValue: (z) => z.customerCount,
      render: (z) => (
        <span className="text-xs font-semibold tabular-nums text-hills-text">
          {z.customerCount} {z.customerCount === 1 ? 'customer' : 'customers'}
        </span>
      ),
    },
  ];

  const recentCodCollections = codCash?.recentCollections ?? [];

  return (
    <div className="space-y-4 md:space-y-6">
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end sm:justify-between">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-hills-text">
            Earnings, Cash in Hand &amp; Profile
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Review your monthly delivery payout, cash-in-hand balance, advances, and vehicle profile
          </p>
        </div>
        <div className="flex items-center justify-between gap-2 md:block">
          <span className="text-xs font-semibold text-hills-secondary md:hidden">
            Payout Month
          </span>
          <input
            type="month"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            aria-label="Select earnings month"
            className="min-h-[42px] rounded-xl border border-hills-border bg-white px-3 py-1.5 text-sm font-bold sm:min-h-0"
          />
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4">
        <div className="space-y-1.5 rounded-2xl border border-emerald-200 bg-gradient-to-br from-hills-green to-emerald-800 p-4 text-white shadow-sm sm:p-5">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-emerald-100">
            <Wallet className="h-4 w-4" />
            <span>Estimated Payout ({month})</span>
          </div>
          <p className="text-3xl font-black tabular-nums">
            {formatInrFromMinor(earnings?.earnings?.grossSalaryMinor ?? 0)}
          </p>
          <p className="text-xs text-emerald-100">
            {earnings?.earnings?.deliveredPouches ?? 0} pouches ·{' '}
            {(earnings?.earnings?.totalLitres ?? 0).toFixed(1)} L delivered
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:gap-4">
          <div className="space-y-1.5 rounded-2xl border border-hills-border bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-hills-muted sm:text-xs">
              <Banknote className="h-4 w-4 text-hills-brown" />
              <span>Cash in Hand</span>
            </div>
            <p className="text-2xl font-black tabular-nums text-hills-brown sm:text-3xl">
              {formatInrFromMinor(codCash?.summary.cashInHandMinor ?? 0)}
            </p>
            <p className="text-[11px] text-hills-secondary sm:text-xs">
              Collected: {formatInrFromMinor(codCash?.summary.totalCollectedMinor ?? 0)}
            </p>
          </div>

          <div
            className={`space-y-1.5 rounded-2xl border p-4 shadow-sm sm:p-5 ${
              (adminCash?.summary.outstandingAdvanceMinor ?? 0) > 0
                ? 'border-amber-200 bg-amber-50/70'
                : 'border-hills-border bg-white'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-hills-muted sm:text-xs">
              <FileText className="h-4 w-4 text-amber-700" />
              <span>Advance Due</span>
            </div>
            <p className="text-2xl font-black tabular-nums text-hills-text sm:text-3xl">
              {adminCash?.summary.outstandingAdvanceFormatted ?? '₹0.00'}
            </p>
            <p className="text-[11px] text-hills-secondary sm:text-xs">
              Received: {adminCash?.summary.totalGivenFormatted ?? '₹0.00'}
            </p>
          </div>
        </div>
      </div>

      {/* Partner Profile Card */}
      <section className="space-y-3 rounded-2xl border border-hills-border bg-white p-4 shadow-sm sm:p-5">
        <div className="flex items-center gap-2 text-sm font-bold text-hills-text">
          <Truck className="h-4 w-4 text-hills-green" />
          <span>Partner Details</span>
        </div>
        <div className="grid grid-cols-2 gap-3.5 text-sm lg:grid-cols-4">
          <div>
            <p className="text-[11px] text-hills-muted">Full Name</p>
            <p className="font-bold text-hills-text">{user?.fullName ?? '—'}</p>
          </div>
          <div>
            <p className="text-[11px] text-hills-muted">Registered Phone</p>
            <p className="font-bold tabular-nums text-hills-text">{user?.phone ?? '—'}</p>
          </div>
          <div>
            <p className="text-[11px] text-hills-muted">Partner Code</p>
            <p className="font-bold text-hills-text">
              {user?.deliveryBoyProfile?.employeeCode ?? '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-hills-muted">Vehicle</p>
            <p className="font-bold text-hills-text">
              {user?.deliveryBoyProfile?.vehicleType ?? '—'}{' '}
              {user?.deliveryBoyProfile?.vehicleNumber
                ? `(${user.deliveryBoyProfile.vehicleNumber})`
                : ''}
            </p>
          </div>
        </div>
      </section>

      {/* Cash & Advances from Admin */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-base font-bold text-hills-text">
            <FileText className="h-4 w-4 text-hills-green" />
            <span>Cash &amp; Advances from Admin ({adminCash?.items.length ?? 0})</span>
          </div>
          <span className="text-xs text-hills-muted">
            Advances, allowances, bonuses &amp; deductions
          </span>
        </div>

        {loading ? (
          <TableSkeleton rows={3} cols={5} />
        ) : !adminCash || adminCash.items.length === 0 ? (
          <EmptyState
            title="No cash advances or payout notes yet"
            description="Any advances, allowances, bonuses, or salary deductions recorded by office will appear here."
          />
        ) : (
          <DataTable<MyCashEntryItem>
            columns={cashColumns}
            rows={adminCash.items}
            rowKey={(item) => item.id}
            clientPagination
            defaultPageSize={10}
            renderMobileCard={(item) => {
              const isReduction =
                item.entryType === 'REPAYMENT' || item.entryType === 'SALARY_DEDUCTION';
              return (
                <div className="space-y-2 rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold tabular-nums text-hills-text">
                        {item.entryDate}
                      </span>
                      <StatusBadge
                        label={item.entryTypeLabel}
                        tone={isReduction ? 'green' : item.isRecoverable ? 'amber' : 'blue'}
                      />
                    </div>
                    <span
                      className={`text-base font-black tabular-nums ${
                        isReduction ? 'text-hills-green' : 'text-hills-text'
                      }`}
                    >
                      {isReduction ? '−' : '+'}
                      {item.amountFormatted}
                    </span>
                  </div>
                  <p className="whitespace-pre-wrap text-xs text-hills-secondary">
                    {item.notes}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-hills-muted">
                    <span>
                      {item.paymentModeLabel}
                      {item.referenceNo ? ` · Ref: ${item.referenceNo}` : ''}
                    </span>
                    <span>By {item.recordedByName}</span>
                  </div>
                </div>
              );
            }}
          />
        )}
      </section>

      {/* Recent Cash Collections */}
      {!loading && recentCodCollections.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2 text-base font-bold text-hills-text">
            <Banknote className="h-4 w-4 text-hills-brown" />
            <span>Recent Cash Collections ({recentCodCollections.length})</span>
          </div>
          <DataTable<MyCodCollectionItem>
            columns={codColumns}
            rows={recentCodCollections}
            rowKey={(item) => item.id}
            clientPagination
            defaultPageSize={10}
            renderMobileCard={(item) => (
              <div className="space-y-2 rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-hills-text">{item.customerName}</p>
                    <p className="text-[11px] tabular-nums text-hills-muted">
                      {item.collectionDate}
                    </p>
                  </div>
                  <p className="text-base font-black tabular-nums text-hills-brown">
                    {formatInrFromMinor(item.amountMinor)}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-xs text-hills-secondary">
                    {item.notes || 'Doorstep collection'}
                  </span>
                  <StatusBadge
                    label={item.handoverId ? 'Handed Over' : 'Cash in Hand'}
                    tone={item.handoverId ? 'green' : 'amber'}
                  />
                </div>
              </div>
            )}
          />
        </section>
      ) : null}

      {/* Assigned Delivery Areas */}
      <section className="space-y-3">
        <div className="flex items-center gap-2 text-base font-bold text-hills-text">
          <MapPin className="h-4 w-4 text-hills-green" />
          <span>Assigned Delivery Areas ({assignedZones.length})</span>
        </div>
        {loading ? (
          <TableSkeleton rows={3} cols={3} />
        ) : assignedZones.length === 0 ? (
          <EmptyState
            title="No delivery area assigned yet"
            description="Your assigned areas and covered pincodes will appear here once linked by office."
          />
        ) : (
          <DataTable<AssignedRouteZone>
            columns={zoneColumns}
            rows={assignedZones}
            rowKey={(z) => z.id}
            clientPagination
            defaultPageSize={10}
            renderMobileCard={(z) => (
              <div className="space-y-2 rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-hills-green" />
                    <p className="text-sm font-bold text-hills-text">{z.name}</p>
                  </div>
                  <span className="text-xs font-semibold tabular-nums text-hills-secondary">
                    {z.customerCount} {z.customerCount === 1 ? 'customer' : 'customers'}
                  </span>
                </div>
                {z.pincodes.length > 0 ? (
                  <div className="flex flex-wrap gap-1">
                    {z.pincodes.map((p) => (
                      <span
                        key={p.pincode}
                        className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-800"
                      >
                        {p.pincode}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            )}
          />
        )}
      </section>
    </div>
  );
}
