'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, Plus, Sparkles, Trash2 } from 'lucide-react';
import { addDaysIst } from '@milkmania/shared';
import { supplyApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import {
  formatIstDateLabel,
  formatLitresFromMl,
  getTodayIst,
  paiseToRupeeInput,
  rupeesToPaise,
} from '@/lib/format';
import type { SupplyReconciliationDto, SupplyRecordDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

export default function SupplyPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateSupply = canWrite('admin_supply');
  const canEditSupply = canEdit('admin_supply');
  const canDeleteSupply = canDelete('admin_supply');
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => addDaysIst(todayIst, 1), [todayIst]);
  const [selectedDate, setSelectedDate] = useState(() => getTodayIst());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const paramDate = new URLSearchParams(window.location.search).get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      setSelectedDate(paramDate);
    }
  }, []);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [recon, setRecon] = useState<SupplyReconciliationDto | null>(null);
  const [rows, setRows] = useState<SupplyRecordDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<SupplyRecordDto | null>(null);
  const [supplyDate, setSupplyDate] = useState(() => getTodayIst());
  const [supplierName, setSupplierName] = useState('');
  const [litres, setLitres] = useState('50');
  const [fatPercent, setFatPercent] = useState('4.5');
  const [costRupees, setCostRupees] = useState('2500');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [deleteTarget, setDeleteTarget] = useState<SupplyRecordDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [recRes, listRes] = await Promise.all([
          supplyApi.getReconciliation(selectedDate, signal),
          supplyApi.list(
            {
              page,
              limit: 25,
              search: search || undefined,
              sortBy: 'supplyDate',
              sortOrder: 'desc',
            },
            signal,
          ),
        ]);
        setRecon(recRes);
        setRows(listRes.items);
        setMeta(listRes.meta);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load milk supply records.',
        );
      } finally {
        setLoading(false);
      }
    },
    [selectedDate, page, search],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setSupplyDate(selectedDate);
    setSupplierName('');
    setLitres('50');
    setFatPercent('4.5');
    setCostRupees('2500');
    setNotes('');
    setDrawerOpen(true);
  };

  const openEdit = (row: SupplyRecordDto) => {
    setEditing(row);
    setSupplyDate(row.supplyDate);
    setSupplierName(row.supplierName);
    setLitres(String(row.volumeMl / 1000));
    setFatPercent(row.fatPercent !== null ? String(row.fatPercent) : '');
    setCostRupees(paiseToRupeeInput(row.costMinor));
    setNotes(row.notes ?? '');
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;

    const litresNum = Number.parseFloat(litres);
    if (!Number.isFinite(litresNum) || litresNum <= 0) {
      showToast('Please enter a positive milk quantity in litres.', 'error');
      return;
    }
    const volumeMl = Math.round(litresNum * 1000);

    let fatNum: number | null = null;
    if (fatPercent.trim() !== '') {
      fatNum = Number.parseFloat(fatPercent);
      if (!Number.isFinite(fatNum) || fatNum < 0 || fatNum > 99.99) {
        showToast('Fat percentage must be between 0 and 99.99.', 'error');
        return;
      }
    }

    let costMinor: number;
    try {
      costMinor = rupeesToPaise(costRupees);
    } catch {
      showToast('Please enter a valid cost in rupees.', 'error');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      if (editing) {
        await supplyApi.update(editing.id, {
          supplyDate,
          supplierName: supplierName.trim(),
          volumeMl,
          fatPercent: fatNum,
          costMinor,
          notes: notes.trim() || null,
        });
        showToast('Updated incoming milk supply record.');
      } else {
        await supplyApi.create({
          supplyDate,
          supplierName: supplierName.trim(),
          volumeMl,
          fatPercent: fatNum,
          costMinor,
          notes: notes.trim() || null,
        });
        showToast('Logged incoming milk supply.');
      }
      setDrawerOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save milk supply record.',
        'error',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await supplyApi.remove(deleteTarget.id);
      showToast('Removed milk supply record.');
      setDeleteTarget(null);
      setDrawerOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not remove milk supply record.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const columns: TableColumn<SupplyRecordDto>[] = [
    {
      key: 'date',
      header: 'Supply Date',
      sortValue: (row) => row.supplyDate,
      render: (row) => (
        <span className="font-medium text-hills-text">
          {formatIstDateLabel(row.supplyDate)}
        </span>
      ),
    },
    {
      key: 'supplier',
      header: 'Farm / Supplier',
      sortValue: (row) => row.supplierName,
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.supplierName}</p>
          {row.notes ? (
            <p className="text-xs text-hills-muted">{row.notes}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'volume',
      header: 'Quantity',
      align: 'right',
      sortValue: (row) => row.volumeMl,
      render: (row) => (
        <span className="font-medium text-hills-text">
          {formatLitresFromMl(row.volumeMl)}
        </span>
      ),
    },
    {
      key: 'fat',
      header: 'Fat %',
      align: 'right',
      sortValue: (row) => row.fatPercent,
      render: (row) => (
        <span className="text-hills-secondary">
          {row.fatPercent !== null ? `${row.fatPercent}%` : '—'}
        </span>
      ),
    },
    {
      key: 'cost',
      header: 'Cost',
      align: 'right',
      sortValue: (row) => row.costMinor,
      render: (row) => (
        <span className="font-semibold text-hills-text">{row.costFormatted}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) =>
        canEditSupply ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
            }}
            className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
          >
            Edit
          </button>
        ) : (
          <span className="text-xs text-hills-muted">View only</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Incoming Milk Supply
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Compare daily farm milk intake against active customer demand (leave days excluded)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <div
            role="group"
            aria-label="Quick supply date"
            className="inline-flex rounded-xl border border-hills-border bg-white p-1"
          >
            <button
              type="button"
              onClick={() => setSelectedDate(todayIst)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedDate === todayIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(tomorrowIst)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                selectedDate === tomorrowIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              Tomorrow
            </button>
          </div>
          <label className="inline-flex items-center gap-2 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-medium text-hills-secondary">
            <span>Check date:</span>
            <input
              aria-label="Reconciliation date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent font-semibold text-hills-text focus:outline-none"
            />
          </label>
          {canCreateSupply ? (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
            >
              <Plus className="h-4 w-4" />
              Log Milk Supply
            </button>
          ) : null}
        </div>
      </div>

      {/* Daily Reconciliation Strip */}
      {recon ? (
        <div className="space-y-3">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
              <p className="text-xs font-medium text-hills-muted">Supplied on {formatIstDateLabel(recon.date)}</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
                {formatLitresFromMl(recon.totalSupplyVolumeMl)}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                Cost: {recon.costFormatted} ({recon.supplyEntryCount} entries)
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
              <p className="text-xs font-medium text-hills-muted">Scheduled Demand</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
                {formatLitresFromMl(recon.scheduledDemandMl)}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                Est. value: {recon.estimatedRevenueFormatted}
                {(recon.extraDemandCount ?? 0) > 0 ? (
                  <span className="ml-1 font-semibold text-sky-700">
                    · +{formatLitresFromMl(recon.extraDemandVolumeMl ?? 0)} extra
                  </span>
                ) : null}
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
              <p className="text-xs font-medium text-hills-muted">Surplus / Shortfall</p>
              <p
                className={`mt-1.5 text-2xl font-bold tabular-nums ${
                  recon.varianceMl < 0 ? 'text-hills-danger' : 'text-hills-green'
                }`}
              >
                {recon.varianceMl >= 0 ? '+' : '-'}
                {formatLitresFromMl(Math.abs(recon.varianceMl))}
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {recon.varianceMl >= 0 ? 'Extra buffer available' : 'More supply needed'}
              </p>
            </div>
            <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
              <p className="text-xs font-medium text-hills-muted">Customer Schedule</p>
              <p className="mt-1.5 text-2xl font-bold tabular-nums text-hills-text">
                {recon.activeCustomerCount} active
              </p>
              <p className="mt-1 text-xs text-hills-secondary">
                {recon.onLeaveCustomerCount} away on leave (excluded)
              </p>
            </div>
          </div>

          {recon.demandByPouch && recon.demandByPouch.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-hills-border bg-hills-surface px-4 py-3 text-xs">
              <span className="font-semibold text-hills-secondary">
                Scheduled Pouches for {formatIstDateLabel(recon.date)}:
              </span>
              {recon.demandByPouch.map((p) => (
                <span
                  key={p.milkPouchId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hills-border bg-hills-canvas px-3 py-1 font-semibold text-hills-text"
                >
                  <span>{p.name}</span>
                  <span className="text-hills-green">× {p.totalQuantity}</span>
                  <span className="text-hills-muted">
                    ({formatLitresFromMl(p.totalVolumeMl)})
                  </span>
                </span>
              ))}
            </div>
          ) : null}

          {(recon.unassignedCustomerCount ?? 0) > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 text-amber-950">
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700" />
                <span className="font-semibold">
                  {recon.unassignedCustomerCount}{' '}
                  {recon.unassignedCustomerCount === 1 ? 'customer' : 'customers'} (
                  {formatLitresFromMl(recon.unassignedDemandMl ?? 0)}) have scheduled milk for{' '}
                  {formatIstDateLabel(recon.date)} without a delivery partner assigned yet.
                </span>
              </div>
              <Link
                href={`/vendor-ops?date=${recon.date}`}
                className="font-bold text-amber-900 underline hover:text-amber-950"
              >
                Assign on Vendor &amp; 0-0 Sheet →
              </Link>
            </div>
          ) : null}

          {recon.customDemandChanges && recon.customDemandChanges.length > 0 ? (
            <div className="rounded-2xl border border-sky-200 bg-hills-surface p-4 space-y-3 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-sky-700" />
                  <h2 className="text-sm font-bold text-hills-text">
                    Extra / Bulk Milk &amp; Custom Requests ({recon.customDemandChanges.length})
                  </h2>
                </div>
                {(recon.extraDemandVolumeMl ?? 0) > 0 ? (
                  <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                    +{formatLitresFromMl(recon.extraDemandVolumeMl ?? 0)} extra requested
                  </span>
                ) : null}
              </div>
              <DataTable
                columns={[
                  {
                    key: 'customer',
                    header: 'Customer',
                    sortValue: (item) => item.fullName,
                    render: (item) => (
                      <div>
                        <p className="font-semibold text-hills-text">{item.fullName}</p>
                        <p className="text-[11px] text-hills-muted">{item.phone}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'partner',
                    header: 'Delivery Partner',
                    sortValue: (item) => item.deliveryBoyName ?? null,
                    render: (item) => (
                      <div>
                        {item.deliveryBoyName ? (
                          <span className="font-medium text-hills-text">
                            {item.deliveryBoyName}
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            Needs Delivery Partner
                          </span>
                        )}
                        {item.zoneName ? (
                          <p className="text-[11px] text-hills-muted">{item.zoneName}</p>
                        ) : null}
                      </div>
                    ),
                  },
                  {
                    key: 'requested',
                    header: 'Regular → Requested',
                    sortValue: (item) => item.requestedVolumeMl,
                    render: (item) => {
                      const isExtra = item.changeType === 'EXTRA';
                      const isSkipped = item.changeType === 'SKIPPED';
                      return (
                        <div className="whitespace-nowrap text-xs">
                          <span className="text-hills-secondary">
                            {formatLitresFromMl(item.baselineVolumeMl)}
                          </span>
                          <span className="mx-1 text-hills-muted">→</span>
                          <span className="font-bold text-hills-text">
                            {formatLitresFromMl(item.requestedVolumeMl)}
                          </span>
                          <span
                            className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isExtra
                                ? 'bg-sky-100 text-sky-900'
                                : isSkipped
                                  ? 'bg-stone-200 text-stone-700'
                                  : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {isExtra
                              ? `+${formatLitresFromMl(item.deltaVolumeMl)} Extra`
                              : isSkipped
                                ? 'Skipped'
                                : `-${formatLitresFromMl(Math.abs(item.deltaVolumeMl))}`}
                          </span>
                        </div>
                      );
                    },
                  },
                  {
                    key: 'pouches',
                    header: 'Pouches',
                    sortValue: (item) =>
                      item.pouchBreakdown.reduce((sum, pb) => sum + pb.quantity, 0),
                    render: (item) => (
                      <div className="flex flex-wrap gap-1">
                        {item.pouchBreakdown.map((pb) => (
                          <span
                            key={`${item.customerId}-${pb.pouchName}`}
                            className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[11px] font-semibold text-hills-green"
                          >
                            {pb.quantity}× {pb.pouchName}
                          </span>
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'amount',
                    header: 'Est. Value',
                    align: 'right',
                    sortValue: (item) => item.estimatedAmountMinor,
                    render: (item) => (
                      <span className="font-bold tabular-nums text-hills-text">
                        {item.estimatedAmountFormatted}
                      </span>
                    ),
                  },
                ]}
                rows={recon.customDemandChanges}
                rowKey={(item) => item.customerId}
                clientPagination
                defaultPageSize={10}
              />
            </div>
          ) : null}
        </div>
      ) : null}

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search by supplier name or notes..."
        onClearAll={() => {
          setSearch('');
          setPage(1);
        }}
      />

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadData()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No milk supply logged yet"
          description="Record daily incoming farm milk batches to track fat percentage, cost, and demand variance."
          actionLabel={canCreateSupply ? 'Log Milk Supply' : undefined}
          onAction={canCreateSupply ? openCreate : undefined}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={canEditSupply ? openEdit : undefined}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? 'Edit Milk Supply Record' : 'Log Incoming Milk Supply'}
        subtitle="Record milk received from farms or suppliers"
        footer={
          editing ? (
            <div className="flex items-center justify-between">
              {canDeleteSupply ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(editing)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Record
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-medium"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="sup-date" className="block text-sm font-medium">
                Supply Date <span className="text-hills-danger">*</span>
              </label>
              <input
                id="sup-date"
                type="date"
                required
                value={supplyDate}
                onChange={(e) => setSupplyDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="sup-name" className="block text-sm font-medium">
                Supplier / Farm Name <span className="text-hills-danger">*</span>
              </label>
              <input
                id="sup-name"
                type="text"
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                placeholder="e.g. Sahyadri Dairy Farm"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="sup-litres" className="block text-sm font-medium">
                Quantity (Litres) *
              </label>
              <input
                id="sup-litres"
                type="number"
                step="0.01"
                min="0.01"
                required
                value={litres}
                onChange={(e) => setLitres(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sup-fat" className="block text-sm font-medium">
                Fat % (optional)
              </label>
              <input
                id="sup-fat"
                type="number"
                step="0.01"
                min="0"
                max="99.99"
                value={fatPercent}
                onChange={(e) => setFatPercent(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="sup-cost" className="block text-sm font-medium">
                Total Cost (₹) *
              </label>
              <input
                id="sup-cost"
                type="text"
                inputMode="decimal"
                required
                value={costRupees}
                onChange={(e) => setCostRupees(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="sup-notes" className="block text-sm font-medium">
              Notes (optional)
            </label>
            <textarea
              id="sup-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Supply Record'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        isSubmitting={deleting}
        title="Remove this milk supply record?"
        description="This entry will be removed from supply totals and cost reports."
        confirmLabel="Remove Record"
        tone="danger"
      />
    </div>
  );
}
