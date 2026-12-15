'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Pencil, Plus, Power, Trash2, Upload, X } from 'lucide-react';
import { catalogMediaApi, milkPouchesApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { env } from '@/lib/env';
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
import { useAuthority } from '@/lib/use-authority';

const ALLOWED_POUCH_IMG_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_POUCH_IMG_BYTES = 5 * 1024 * 1024;

function resolvePouchImageSrc(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? '';
  if (!trimmed) return '';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (trimmed.startsWith('/api/v1/')) {
    const apiBase = env.apiUrl.replace(/\/api\/v1\/?$/, '');
    return apiBase ? `${apiBase}${trimmed}` : trimmed;
  }
  return trimmed;
}

export default function MilkPouchesPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateCatalog = canWrite('admin_catalog');
  const canEditCatalog = canEdit('admin_catalog');
  const canDeleteCatalog = canDelete('admin_catalog');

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
  const [effectiveFromDate, setEffectiveFromDate] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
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
    setEffectiveFromDate('');
    setDescription('');
    setImageUrl('');
    setImgBroken(false);
    setSortNum(String(rows.length + 1));
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEdit = (pouch: MilkPouchDto) => {
    setEditing(pouch);
    setName(pouch.name);
    setVolumeMl(String(pouch.volumeMl));
    setPriceRupees(paiseToRupeeInput(pouch.priceMinor));
    setEffectiveFromDate('');
    setDescription(pouch.description ?? '');
    setImageUrl(pouch.imageUrl ?? '');
    setImgBroken(false);
    setSortNum(String(pouch.sortOrder));
    setIsActive(pouch.isActive);
    setDrawerOpen(true);
  };

  const handleUploadImage = async (file: File | null) => {
    if (!file) return;
    if (!ALLOWED_POUCH_IMG_MIMES.has(file.type)) {
      showToast('Please upload a JPG, PNG, or WebP image.', 'error');
      return;
    }
    if (file.size > MAX_POUCH_IMG_BYTES) {
      showToast('Image must be 5 MB or smaller.', 'error');
      return;
    }
    setUploadingImg(true);
    try {
      const uploaded = await catalogMediaApi.uploadImage(file);
      setImageUrl(uploaded.imageUrl);
      setImgBroken(false);
      showToast('Milk pouch image uploaded.');
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not upload milk pouch image right now.',
        'error',
      );
    } finally {
      setUploadingImg(false);
    }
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
          effectiveFromDate: effectiveFromDate.trim() || undefined,
          description: description.trim() || null,
          imageUrl: imageUrl.trim() || null,
          sortOrder: orderInt,
          isActive,
        });
        showToast(
          effectiveFromDate.trim()
            ? `Updated "${updated.name}" (price scheduled from ${effectiveFromDate.trim()}).`
            : `Updated "${updated.name}".`,
        );
      } else {
        const created = await milkPouchesApi.create({
          name: name.trim(),
          volumeMl: vol,
          priceMinor,
          description: description.trim() || null,
          imageUrl: imageUrl.trim() || null,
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
        <div className="flex items-center gap-3">
          {row.imageUrl ? (
            <img
              src={resolvePouchImageSrc(row.imageUrl)}
              alt={row.name}
              className="h-10 w-10 shrink-0 rounded-lg border border-hills-border object-cover bg-hills-canvas"
            />
          ) : (
            <div
              title="No photo uploaded yet — click Edit to add a pouch photo"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-amber-300 bg-amber-50/70 text-amber-700"
            >
              <ImageIcon className="h-4 w-4" aria-hidden="true" />
            </div>
          )}
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <p className="font-semibold text-hills-text">{row.name}</p>
              {!row.imageUrl ? (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  No photo
                </span>
              ) : null}
            </div>
            {row.description ? (
              <p className="text-xs text-hills-muted">{row.description}</p>
            ) : null}
          </div>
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
      sortValue: (row) => (row.isActive ? 1 : 0),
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
          {canEditCatalog ? (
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
          ) : null}
          {canEditCatalog ? (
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
          ) : null}
          {canDeleteCatalog ? (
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
          ) : null}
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
        {canCreateCatalog ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
          >
            <Plus className="h-4 w-4" />
            Add Milk Size
          </button>
        ) : null}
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
          actionLabel={canCreateCatalog ? 'Add Milk Size' : undefined}
          onAction={canCreateCatalog ? openCreate : undefined}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={canEditCatalog ? openEdit : undefined}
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
              {canDeleteCatalog ? (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(editing)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Size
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

          {editing ? (
            <div className="space-y-3 rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5">
              <div>
                <label htmlFor="pouch-eff-date" className="block text-xs font-semibold text-hills-text">
                  Price Effective From Date (optional)
                </label>
                <input
                  id="pouch-eff-date"
                  type="date"
                  value={effectiveFromDate}
                  onChange={(e) => setEffectiveFromDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
                <p className="mt-1 text-[11px] text-hills-muted">
                  Leave blank to apply a price change immediately today. Choose a future date to schedule an upcoming price revision without changing past bills.
                </p>
              </div>

              {editing.priceHistory && editing.priceHistory.length > 0 ? (
                <div className="border-t border-hills-border pt-2.5">
                  <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-hills-muted">
                    Price Revision History
                  </p>
                  <div className="space-y-1">
                    {[...editing.priceHistory].reverse().map((h) => (
                      <div
                        key={`${h.effectiveFromDate}-${h.priceMinor}`}
                        className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-xs"
                      >
                        <span className="text-hills-secondary">From {h.effectiveFromDate}</span>
                        <span className="font-bold tabular-nums text-hills-text">
                          {h.priceFormatted}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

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

          {/* Milk Pouch Image Upload + URL + Criteria */}
          <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="pouch-img" className="text-sm font-medium text-hills-text">
                Milk Pouch Image (Upload or URL)
              </label>
              {imageUrl.trim() ? (
                <button
                  type="button"
                  onClick={() => {
                    setImageUrl('');
                    setImgBroken(false);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50"
                >
                  <X className="h-3 w-3" />
                  Clear
                </button>
              ) : null}
            </div>

            {imageUrl.trim() ? (
              <div className="overflow-hidden rounded-xl border border-hills-border bg-white">
                {imgBroken ? (
                  <div className="flex h-36 items-center justify-center bg-amber-50 px-4 text-center text-xs text-amber-800">
                    Could not load preview from this link. Please check the URL or upload an image file directly.
                  </div>
                ) : (
                  <img
                    src={resolvePouchImageSrc(imageUrl)}
                    alt={name || 'Milk pouch preview'}
                    onError={() => setImgBroken(true)}
                    className="aspect-[4/3] max-h-44 w-full object-cover"
                  />
                )}
              </div>
            ) : null}

            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-hills-green/50 bg-white px-3 py-2.5 text-xs font-semibold text-hills-green hover:bg-hills-green-soft/40">
              <Upload className="h-4 w-4" />
              {uploadingImg ? 'Uploading image...' : 'Upload Pouch Image from Device'}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploadingImg}
                className="hidden"
                onChange={(e) => {
                  void handleUploadImage(e.target.files?.[0] ?? null);
                  e.target.value = '';
                }}
              />
            </label>

            <input
              id="pouch-img"
              type="text"
              value={imageUrl}
              onChange={(e) => {
                setImageUrl(e.target.value);
                setImgBroken(false);
              }}
              placeholder="Or paste image URL: https://... or /brand/organic-hills-banner.png"
              className="w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
            />

            <div className="rounded-lg border border-hills-border/70 bg-white/80 px-3 py-2 text-[11px] leading-relaxed text-hills-secondary">
              <p className="font-semibold text-hills-text">Image Requirements:</p>
              <p>
                • <strong>Ratio &amp; Size:</strong> 4:3 or 1:1 square (recommended 800×600 px or 800×800 px)
              </p>
              <p>
                • <strong>Format &amp; Limit:</strong> JPG, PNG, or WebP · Max file size 5 MB
              </p>
              <p>
                • <strong>Sync:</strong> Automatically displays on the Customer Website Home &amp; Daily Milk Calendar
              </p>
            </div>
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
