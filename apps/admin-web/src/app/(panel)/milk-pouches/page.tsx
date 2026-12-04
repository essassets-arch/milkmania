'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pencil, Plus, Power, Trash2 } from 'lucide-react';
import { milkPouchesApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import {
  formatLitresFromMl,
  paiseToRupeeInput,
  rupeesToPaise,
} from '@/lib/format';
import type { MilkPouchDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function MilkPouchesPage() {
  const { showToast } = useToast();

  const [rows, setRows] = useState<MilkPouchDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState<'' | 'true'>('');
  const [sortBy, setSortBy] = useState<'sortOrder' | 'name' | 'volumeMl' | 'priceMinor'>('sortOrder');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<MilkPouchDto | null>(null);
  const [name, setName] = useState('');
  const [volumeMl, setVolumeMl] = useState('1000');
  const [priceRupees, setPriceRupees] = useState('75');
  const [description, setDescription] = useState('');
  const [sortNum, setSortNum] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [deleteTarget, setDeleteTarget] = useState<MilkPouchDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const loadPouches = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await milkPouchesApi.list(
          {
            page,
            limit: 25,
            search: search || undefined,
            activeOnly: activeOnly || undefined,
            sortBy,
            sortOrder,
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
            : 'Could not load milk sizes right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, search, activeOnly, sortBy, sortOrder],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadPouches(c.signal);
    return () => c.abort();
  }, [loadPouches]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setVolumeMl('1000');
    setPriceRupees('75');
    setDescription('');
    setSortNum(String(rows.length + 1));
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEdit = (pouch: MilkPouchDto) => {
    setEditing(pouch);
    setName(pouch.name);
    setVolumeMl(String(pouch.volumeMl));
    setPriceRupees(paiseToRupeeInput(pouch.priceMinor));
    setDescription(pouch.description ?? '');
    setSortNum(String(pouch.sortOrder));
    setIsActive(pouch.isActive);
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;

    const vol = Number.parseInt(volumeMl, 10);
    if (!Number.isInteger(vol) || vol < 1 || vol > 100000) {
      showToast('Please enter volume in ml (between 1 and 100000).', 'error');
      return;
    }

    let priceMinor: number;
    try {
      priceMinor = rupeesToPaise(priceRupees);
    } catch {
      showToast('Please enter a valid price in rupees (up to 2 decimal places).', 'error');
      return;
    }
    if (priceMinor < 1) {
      showToast('Price must be greater than zero.', 'error');
      return;
    }

    const orderInt = Number.parseInt(sortNum, 10);
    if (!Number.isInteger(orderInt) || orderInt < 0 || orderInt > 10000) {
      showToast('Display order must be between 0 and 10000.', 'error');
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      if (editing) {
        const updated = await milkPouchesApi.update(editing.id, {
          name: name.trim(),
          volumeMl: vol,
          priceMinor,
          description: description.trim() || null,
          sortOrder: orderInt,
          isActive,
        });
        showToast(`Updated "${updated.name}".`);
      } else {
        const created = await milkPouchesApi.create({
          name: name.trim(),
          volumeMl: vol,
          priceMinor,
          description: description.trim() || null,
          sortOrder: orderInt,
          isActive,
        });
        showToast(`Added milk size "${created.name}".`);
      }
      setDrawerOpen(false);
      await loadPouches();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save milk size.',
        'error',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleToggleActive = async (pouch: MilkPouchDto) => {
    if (togglingId) return;
    setTogglingId(pouch.id);
    try {
      const nextActive = !pouch.isActive;
      await milkPouchesApi.update(pouch.id, { isActive: nextActive });
      showToast(
        nextActive
          ? `Enabled "${pouch.name}" — now visible in customer & delivery apps.`
          : `Disabled "${pouch.name}" — hidden from new customer selections.`,
      );
      await loadPouches();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update milk size status.',
        'error',
      );
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await milkPouchesApi.remove(deleteTarget.id);
      showToast(`Removed milk size "${deleteTarget.name}".`);
      setDeleteTarget(null);
      setDrawerOpen(false);
      await loadPouches();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not remove milk size.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const columns: TableColumn<MilkPouchDto>[] = [
    {
      key: 'name',
      header: 'Milk Size',
      sortKey: 'name',
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.name}</p>
          {row.description ? (
            <p className="text-xs text-hills-muted">{row.description}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'volume',
      header: 'Pack Size',
      align: 'right',
      sortKey: 'volumeMl',
      render: (row) => (
        <div>
          <span className="font-medium text-hills-text">
            {formatLitresFromMl(row.volumeMl)}
          </span>
          <span className="ml-1.5 text-xs text-hills-muted">({row.volumeMl} ml)</span>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      sortKey: 'priceMinor',
      render: (row) => (
        <span className="font-semibold text-hills-text">{row.priceFormatted}</span>
      ),
    },
    {
      key: 'sort',
      header: 'Order',
      align: 'right',
      sortKey: 'sortOrder',
      render: (row) => <span className="text-hills-secondary">{row.sortOrder}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge
          label={row.isActive ? 'Active' : 'Disabled'}
          tone={row.isActive ? 'green' : 'neutral'}
        />
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="inline-flex items-center justify-end gap-1.5">
          <button
            type="button"
            disabled={togglingId === row.id}
            onClick={(e) => {
              e.stopPropagation();
              void handleToggleActive(row);
            }}
            className={
              row.isActive
                ? 'inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 hover:bg-amber-100 disabled:opacity-50'
                : 'inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-hills-green hover:bg-emerald-100 disabled:opacity-50'
            }
          >
            <Power className="h-3.5 w-3.5" />
            {togglingId === row.id
              ? 'Updating...'
              : row.isActive
                ? 'Disable'
                : 'Enable'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
          >
            <Pencil className="h-3.5 w-3.5" />
            Edit
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget(row);
            }}
            aria-label={`Delete ${row.name}`}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Milk Pouches
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Manage available milk pouch sizes and prices — active items appear dynamically in the Consumer and Delivery apps
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
        >
          <Plus className="h-4 w-4" />
          Add Milk Size
        </button>
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Search milk pouches..."
        onClearAll={() => {
          setSearch('');
          setActiveOnly('');
          setPage(1);
        }}
      >
        <select
          aria-label="Filter active milk pouches"
          value={activeOnly}
          onChange={(e) => {
            setActiveOnly(e.target.value as '' | 'true');
            setPage(1);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
        >
          <option value="">All sizes</option>
          <option value="true">Active only</option>
        </select>
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadPouches()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={4} cols={6} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No milk pouch sizes yet"
          description="Create milk sizes like 1 L, 2 L, or 5 L so customers can select them."
          actionLabel="Add Milk Size"
          onAction={openCreate}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={openEdit}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) => {
            const k = key as typeof sortBy;
            setSortOrder(sortBy === k && sortOrder === 'asc' ? 'desc' : 'asc');
            setSortBy(k);
          }}
          meta={meta}
          onPageChange={setPage}
        />
      )}

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Milk Size'}
        subtitle="Set size in millilitres and price in rupees"
        footer={
          editing ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDeleteTarget(editing)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Size
              </button>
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
          <div>
            <label htmlFor="pouch-name" className="block text-sm font-medium">
              Name <span className="text-hills-danger">*</span>
            </label>
            <input
              id="pouch-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. 500 ml Trial Pouch"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="pouch-vol" className="block text-sm font-medium">
                Volume (ml) <span className="text-hills-danger">*</span>
              </label>
              <input
                id="pouch-vol"
                type="number"
                min={1}
                max={100000}
                required
                value={volumeMl}
                onChange={(e) => setVolumeMl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="pouch-price" className="block text-sm font-medium">
                Price (₹) <span className="text-hills-danger">*</span>
              </label>
              <input
                id="pouch-price"
                type="text"
                inputMode="decimal"
                required
                value={priceRupees}
                onChange={(e) => setPriceRupees(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label htmlFor="pouch-sort" className="block text-sm font-medium">
              Display Order
            </label>
            <input
              id="pouch-sort"
              type="number"
              min={0}
              max={10000}
              value={sortNum}
              onChange={(e) => setSortNum(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
            />
          </div>

          <div>
            <label htmlFor="pouch-desc" className="block text-sm font-medium">
              Description (optional)
            </label>
            <textarea
              id="pouch-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-hills-border text-hills-green"
            />
            Show as active option to customers
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Milk Size'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        isSubmitting={deleting}
        title={`Remove "${deleteTarget?.name ?? ''}"?`}
        description="Customers will no longer see this milk size for new plans, while past billing snapshots remain safe."
        confirmLabel="Remove Size"
        tone="danger"
      />
    </div>
  );
}
