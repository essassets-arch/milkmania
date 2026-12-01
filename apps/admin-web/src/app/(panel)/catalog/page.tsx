'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Image as ImageIcon, Package, Plus, Trash2 } from 'lucide-react';
import { addonsApi, promoBannersApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { paiseToRupeeInput, rupeesToPaise } from '@/lib/format';
import type { AddonProductDto, PromoBannerDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function CatalogInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const activeTab = searchParams.get('tab') === 'banners' ? 'banners' : 'products';

  const [products, setProducts] = useState<AddonProductDto[]>([]);
  const [banners, setBanners] = useState<PromoBannerDto[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Product drawer
  const [prodDrawerOpen, setProdDrawerOpen] = useState(false);
  const [editingProd, setEditingProd] = useState<AddonProductDto | null>(null);
  const [pName, setPName] = useState('');
  const [pCategory, setPCategory] = useState<'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL'>('DAIRY');
  const [pUnit, setPUnit] = useState('');
  const [pPriceRupees, setPPriceRupees] = useState('');
  const [pMrpRupees, setPMrpRupees] = useState('');
  const [pCostRupees, setPCostRupees] = useState('');
  const [pSku, setPSku] = useState('');
  const [pBarcode, setPBarcode] = useState('');
  const [pNutrition, setPNutrition] = useState('');
  const [pShelfLife, setPShelfLife] = useState('');
  const [pSubEligible, setPSubEligible] = useState(false);
  const [pHomeSection, setPHomeSection] = useState('NONE');
  const [pStock, setPStock] = useState('25');
  const [pAllowCod, setPAllowCod] = useState(true);
  const [pAllowPartialCod, setPAllowPartialCod] = useState(false);
  const [pPartialCodPct, setPPartialCodPct] = useState('20');
  const [pMinQty, setPMinQty] = useState('1');
  const [pMinOrderRs, setPMinOrderRs] = useState('0');
  const [pImageUrl, setPImageUrl] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pSort, setPSort] = useState('1');
  const [pActive, setPActive] = useState(true);
  const [savingProd, setSavingProd] = useState(false);
  const savingProdRef = useRef(false);

  // Banner drawer
  const [bannerDrawerOpen, setBannerDrawerOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<PromoBannerDto | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bSubtitle, setBSubtitle] = useState('');
  const [bImageUrl, setBImageUrl] = useState('');
  const [bTargetProdId, setBTargetProdId] = useState('');
  const [bOrder, setBOrder] = useState('1');
  const [bActive, setBActive] = useState(true);
  const [savingBanner, setSavingBanner] = useState(false);
  const savingBannerRef = useRef(false);

  const [deleteProdTarget, setDeleteProdTarget] = useState<AddonProductDto | null>(
    null,
  );
  const [deleteBannerTarget, setDeleteBannerTarget] =
    useState<PromoBannerDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const loadAll = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [pRes, bRes] = await Promise.all([
          addonsApi.list(
            { limit: 100, search: activeTab === 'products' ? search || undefined : undefined },
            signal,
          ),
          promoBannersApi.list(
            { limit: 100, search: activeTab === 'banners' ? search || undefined : undefined },
            signal,
          ),
        ]);
        setProducts(pRes.items);
        setBanners(bRes.items);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load extra products and banners.',
        );
      } finally {
        setLoading(false);
      }
    },
    [activeTab, search],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadAll(c.signal);
    return () => c.abort();
  }, [loadAll]);

  const switchTab = (tab: 'products' | 'banners') => {
    const sp = new URLSearchParams(searchParams.toString());
    sp.set('tab', tab);
    router.replace(`${pathname}?${sp.toString()}`);
  };

  const openCreateProd = () => {
    setEditingProd(null);
    setPName('');
    setPCategory('DAIRY');
    setPUnit('500 ml Jar');
    setPPriceRupees('850');
    setPMrpRupees('');
    setPCostRupees('');
    setPSku('');
    setPBarcode('');
    setPNutrition('');
    setPShelfLife('');
    setPSubEligible(false);
    setPHomeSection('NONE');
    setPStock('25');
    setPAllowCod(true);
    setPAllowPartialCod(false);
    setPPartialCodPct('20');
    setPMinQty('1');
    setPMinOrderRs('0');
    setPImageUrl('');
    setPDesc('');
    setPSort(String(products.length + 1));
    setPActive(true);
    setProdDrawerOpen(true);
  };

  const openEditProd = (prod: AddonProductDto) => {
    setEditingProd(prod);
    setPName(prod.name);
    setPCategory(prod.category ?? 'DAIRY');
    setPUnit(prod.unitLabel);
    setPPriceRupees(paiseToRupeeInput(prod.priceMinor));
    setPMrpRupees(prod.mrpMinor ? paiseToRupeeInput(prod.mrpMinor) : '');
    setPCostRupees(prod.costPriceMinor ? paiseToRupeeInput(prod.costPriceMinor) : '');
    setPSku(prod.sku ?? '');
    setPBarcode(prod.barcode ?? '');
    setPNutrition(prod.nutritionInfo ?? '');
    setPShelfLife(prod.shelfLifeDays ? String(prod.shelfLifeDays) : '');
    setPSubEligible(Boolean(prod.isSubscriptionEligible));
    setPHomeSection(prod.homeSection ?? 'NONE');
    setPStock(String(prod.stockQty));
    setPAllowCod(prod.allowCod ?? true);
    setPAllowPartialCod(prod.allowPartialCod ?? false);
    setPPartialCodPct(String(Math.round((prod.partialCodBps ?? 2000) / 100)));
    setPMinQty(String(prod.minOrderQty ?? 1));
    setPMinOrderRs(paiseToRupeeInput(prod.minOrderAmountMinor ?? 0));
    setPImageUrl(prod.imageUrl ?? '');
    setPDesc(prod.description ?? '');
    setPSort(String(prod.sortOrder));
    setPActive(prod.isActive);
    setProdDrawerOpen(true);
  };

  const handleSaveProd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingProdRef.current || savingProd) return;
    let priceMinor: number;
    try {
      priceMinor = rupeesToPaise(pPriceRupees);
    } catch {
      showToast('Please enter a valid price in rupees.', 'error');
      return;
    }
    const stockQty = Number.parseInt(pStock, 10);
    if (!Number.isInteger(stockQty) || stockQty < 0) {
      showToast('Stock quantity must be 0 or higher.', 'error');
      return;
    }

    savingProdRef.current = true;
    setSavingProd(true);
    try {
      const payload = {
        name: pName.trim(),
        category: pCategory,
        unitLabel: pUnit.trim(),
        description: pDesc.trim() || null,
        priceMinor,
        mrpMinor: pMrpRupees.trim() ? Math.max(0, Math.round((Number(pMrpRupees) || 0) * 100)) : 0,
        costPriceMinor: pCostRupees.trim() ? Math.max(0, Math.round((Number(pCostRupees) || 0) * 100)) : 0,
        sku: pSku.trim() || null,
        barcode: pBarcode.trim() || null,
        nutritionInfo: pNutrition.trim() || null,
        shelfLifeDays: pShelfLife.trim() ? Math.max(1, Number.parseInt(pShelfLife, 10) || 1) : null,
        isSubscriptionEligible: pSubEligible,
        homeSection: pHomeSection,
        stockQty,
        allowCod: pAllowCod,
        allowPartialCod: pAllowPartialCod,
        partialCodBps: Math.min(9000, Math.max(0, Math.round((Number(pPartialCodPct) || 20) * 100))),
        minOrderQty: Math.max(1, Number.parseInt(pMinQty, 10) || 1),
        minOrderAmountMinor: Math.max(0, Math.round((Number(pMinOrderRs) || 0) * 100)),
        imageUrl: pImageUrl.trim() || null,
        isActive: pActive,
        sortOrder: Number.parseInt(pSort, 10) || 0,
      };
      if (editingProd) {
        await addonsApi.update(editingProd.id, payload);
        showToast(`Updated "${pName.trim()}".`);
      } else {
        await addonsApi.create(payload);
        showToast(`Added "${pName.trim()}".`);
      }
      setProdDrawerOpen(false);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save extra product.',
        'error',
      );
    } finally {
      savingProdRef.current = false;
      setSavingProd(false);
    }
  };

  const openCreateBanner = () => {
    setEditingBanner(null);
    setBTitle('');
    setBSubtitle('');
    setBImageUrl('');
    setBTargetProdId(products[0]?.id ?? '');
    setBOrder(String(banners.length + 1));
    setBActive(true);
    setBannerDrawerOpen(true);
  };

  const openEditBanner = (b: PromoBannerDto) => {
    setEditingBanner(b);
    setBTitle(b.title);
    setBSubtitle(b.subtitle ?? '');
    setBImageUrl(b.imageUrl ?? '');
    setBTargetProdId(b.targetProductId ?? '');
    setBOrder(String(b.displayOrder));
    setBActive(b.isActive);
    setBannerDrawerOpen(true);
  };

  const handleSaveBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingBannerRef.current || savingBanner) return;
    savingBannerRef.current = true;
    setSavingBanner(true);
    try {
      const payload = {
        title: bTitle.trim(),
        subtitle: bSubtitle.trim() || null,
        imageUrl: bImageUrl.trim() || null,
        targetProductId: bTargetProdId || null,
        displayOrder: Number.parseInt(bOrder, 10) || 0,
        isActive: bActive,
      };
      if (editingBanner) {
        await promoBannersApi.update(editingBanner.id, payload);
        showToast(`Updated banner "${bTitle.trim()}".`);
      } else {
        await promoBannersApi.create(payload);
        showToast(`Added promo banner "${bTitle.trim()}".`);
      }
      setBannerDrawerOpen(false);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save promotional banner.',
        'error',
      );
    } finally {
      savingBannerRef.current = false;
      setSavingBanner(false);
    }
  };

  const handleDeleteProd = async () => {
    if (!deleteProdTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await addonsApi.remove(deleteProdTarget.id);
      showToast(`Removed "${deleteProdTarget.name}".`);
      setDeleteProdTarget(null);
      setProdDrawerOpen(false);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not remove product.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const handleDeleteBanner = async () => {
    if (!deleteBannerTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await promoBannersApi.remove(deleteBannerTarget.id);
      showToast(`Removed banner "${deleteBannerTarget.title}".`);
      setDeleteBannerTarget(null);
      setBannerDrawerOpen(false);
      await loadAll();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not remove banner.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const productColumns: TableColumn<AddonProductDto>[] = [
    {
      key: 'name',
      header: 'Product',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.name}</p>
          <p className="text-xs text-hills-secondary">{r.unitLabel}</p>
        </div>
      ),
    },
    {
      key: 'price',
      header: 'Price',
      align: 'right',
      render: (r) => <span className="font-semibold">{r.priceFormatted}</span>,
    },
    {
      key: 'stock',
      header: 'Stock Left',
      align: 'right',
      render: (r) => <span>{r.stockQty}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={r.isActive ? 'Active' : 'Hidden'}
          tone={r.isActive ? 'green' : 'neutral'}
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
            openEditProd(r);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
        >
          Edit
        </button>
      ),
    },
  ];

  const bannerColumns: TableColumn<PromoBannerDto>[] = [
    {
      key: 'title',
      header: 'Banner',
      render: (r) => (
        <div>
          <p className="font-semibold text-hills-text">{r.title}</p>
          {r.subtitle ? (
            <p className="text-xs text-hills-secondary">{r.subtitle}</p>
          ) : null}
        </div>
      ),
    },
    {
      key: 'target',
      header: 'Linked Product',
      render: (r) => (
        <span className="text-sm text-hills-text">
          {r.targetProduct
            ? `${r.targetProduct.name} (${r.targetProduct.priceFormatted})`
            : 'General promotion'}
        </span>
      ),
    },
    {
      key: 'order',
      header: 'Order',
      align: 'right',
      render: (r) => <span>{r.displayOrder}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => (
        <StatusBadge
          label={r.isActive ? 'Active' : 'Hidden'}
          tone={r.isActive ? 'green' : 'neutral'}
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
            openEditBanner(r);
          }}
          className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
        >
          Edit
        </button>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Extra Products & Promo Banners
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Manage farm add-ons like Desi Ghee and promotional banners shown in the Customer App
          </p>
        </div>

        <button
          type="button"
          onClick={activeTab === 'products' ? openCreateProd : openCreateBanner}
          className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
        >
          <Plus className="h-4 w-4" />
          {activeTab === 'products' ? 'Add Extra Product' : 'Add Promo Banner'}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => switchTab('products')}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === 'products'
              ? 'border-hills-green bg-hills-green text-white'
              : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
          }`}
        >
          <Package className="h-3.5 w-3.5" />
          Extra Products ({products.length})
        </button>
        <button
          type="button"
          onClick={() => switchTab('banners')}
          className={`inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
            activeTab === 'banners'
              ? 'border-hills-green bg-hills-green text-white'
              : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
          }`}
        >
          <ImageIcon className="h-3.5 w-3.5" />
          Promo Banners ({banners.length})
        </button>
      </div>

      <SearchFilterBar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          activeTab === 'products'
            ? 'Search extra products...'
            : 'Search promotional banners...'
        }
        onClearAll={() => setSearch('')}
      />

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadAll()} />
      ) : null}

      {loading && products.length === 0 && banners.length === 0 ? (
        <TableSkeleton rows={4} cols={5} />
      ) : activeTab === 'products' ? (
        products.length === 0 ? (
          <EmptyState
            title="No extra products yet"
            description="Add items such as Pure A2 Desi Cow Ghee so customers can order them alongside daily milk."
            actionLabel="Add Extra Product"
            onAction={openCreateProd}
          />
        ) : (
          <DataTable
            columns={productColumns}
            rows={products}
            rowKey={(r) => r.id}
            onRowClick={openEditProd}
          />
        )
      ) : banners.length === 0 ? (
        <EmptyState
          title="No promotional banners yet"
          description="Create promotional banners to highlight seasonal or specialty farm products."
          actionLabel="Add Promo Banner"
          onAction={openCreateBanner}
        />
      ) : (
        <DataTable
          columns={bannerColumns}
          rows={banners}
          rowKey={(r) => r.id}
          onRowClick={openEditBanner}
        />
      )}

      {/* Product Drawer */}
      <SlideOverDrawer
        open={prodDrawerOpen}
        onClose={() => setProdDrawerOpen(false)}
        title={editingProd ? `Edit ${editingProd.name}` : 'Add Extra Product'}
        footer={
          editingProd ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDeleteProdTarget(editingProd)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Product
              </button>
              <button
                type="button"
                onClick={() => setProdDrawerOpen(false)}
                className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-medium"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        <form onSubmit={handleSaveProd} className="space-y-4">
          <div>
            <label htmlFor="prod-name" className="block text-sm font-medium">
              Product Name *
            </label>
            <input
              id="prod-name"
              type="text"
              required
              value={pName}
              onChange={(e) => setPName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-unit" className="block text-sm font-medium">
                Pack Label *
              </label>
              <input
                id="prod-unit"
                type="text"
                required
                value={pUnit}
                onChange={(e) => setPUnit(e.target.value)}
                placeholder="500 ml Glass Jar"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="prod-price" className="block text-sm font-medium">
                Price (₹) *
              </label>
              <input
                id="prod-price"
                type="text"
                inputMode="decimal"
                required
                value={pPriceRupees}
                onChange={(e) => setPPriceRupees(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-stock" className="block text-sm font-medium">
                Stock Quantity
              </label>
              <input
                id="prod-stock"
                type="number"
                min={0}
                value={pStock}
                onChange={(e) => setPStock(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="prod-sort" className="block text-sm font-medium">
                Display Order
              </label>
              <input
                id="prod-sort"
                type="number"
                min={0}
                value={pSort}
                onChange={(e) => setPSort(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div>
            <label htmlFor="prod-img" className="block text-sm font-medium">
              Image Link (optional)
            </label>
            <input
              id="prod-img"
              type="text"
              value={pImageUrl}
              onChange={(e) => setPImageUrl(e.target.value)}
              placeholder="/brand/organic-hills-banner.png or https://..."
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="prod-desc" className="block text-sm font-medium">
              Description (optional)
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
              Category &amp; Checkout Rules (COD / Min Threshold)
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="prod-cat" className="block text-xs font-medium">
                  Category
                </label>
                <select
                  id="prod-cat"
                  value={pCategory}
                  onChange={(e) =>
                    setPCategory(
                      e.target.value as 'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL',
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                >
                  <option value="DAIRY">Dairy &amp; Ghee</option>
                  <option value="VEGETABLES">Vegetables</option>
                  <option value="FRUITS">Farm Fruits</option>
                  <option value="SEASONAL">Seasonal Specials</option>
                  <option value="MILK">Daily Milk</option>
                </select>
              </div>
              <div>
                <label htmlFor="prod-minqty" className="block text-xs font-medium">
                  Min Qty
                </label>
                <input
                  id="prod-minqty"
                  type="number"
                  min={1}
                  value={pMinQty}
                  onChange={(e) => setPMinQty(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="prod-minrs" className="block text-xs font-medium">
                  Min Order (₹)
                </label>
                <input
                  id="prod-minrs"
                  type="number"
                  min={0}
                  value={pMinOrderRs}
                  onChange={(e) => setPMinOrderRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pAllowCod}
                  onChange={(e) => setPAllowCod(e.target.checked)}
                  className="h-4 w-4 rounded border-hills-border text-hills-green"
                />
                Allow Cash on Delivery
              </label>
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={pAllowPartialCod}
                  onChange={(e) => setPAllowPartialCod(e.target.checked)}
                  className="h-4 w-4 rounded border-hills-border text-hills-green"
                />
                Allow Partial COD
              </label>
              {pAllowPartialCod ? (
                <label className="inline-flex items-center gap-1.5">
                  Advance %:
                  <input
                    type="number"
                    min={5}
                    max={90}
                    value={pPartialCodPct}
                    onChange={(e) => setPPartialCodPct(e.target.value)}
                    className="w-16 rounded-lg border border-hills-border bg-white px-2 py-1 text-xs"
                  />
                </label>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
              SKU, Pricing (MRP / Cost), Nutrition &amp; Merchandising
            </p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-medium">SKU</label>
                <input
                  type="text"
                  value={pSku}
                  onChange={(e) => setPSku(e.target.value)}
                  placeholder="OH-GHEE-500"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Barcode</label>
                <input
                  type="text"
                  value={pBarcode}
                  onChange={(e) => setPBarcode(e.target.value)}
                  placeholder="8901234567890"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">MRP (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={pMrpRupees}
                  onChange={(e) => setPMrpRupees(e.target.value)}
                  placeholder="950"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium">Cost Price (₹)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={pCostRupees}
                  onChange={(e) => setPCostRupees(e.target.value)}
                  placeholder="600"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-medium">Home Section</label>
                <select
                  value={pHomeSection}
                  onChange={(e) => setPHomeSection(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                >
                  <option value="NONE">None</option>
                  <option value="DAILY_ESSENTIALS">Daily Essentials</option>
                  <option value="BEST_SELLERS">Best Sellers</option>
                  <option value="OFFERS">Offers</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium">Shelf Life (Days)</label>
                <input
                  type="number"
                  min={1}
                  value={pShelfLife}
                  onChange={(e) => setPShelfLife(e.target.value)}
                  placeholder="180"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
                />
              </div>
              <div className="flex items-end pb-1.5">
                <label className="inline-flex items-center gap-1.5 text-xs">
                  <input
                    type="checkbox"
                    checked={pSubEligible}
                    onChange={(e) => setPSubEligible(e.target.checked)}
                    className="h-4 w-4 rounded border-hills-border text-hills-green"
                  />
                  Subscription Eligible
                </label>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium">Nutrition / Ingredients (optional)</label>
              <input
                type="text"
                value={pNutrition}
                onChange={(e) => setPNutrition(e.target.value)}
                placeholder="100% Pure A2 Gir Cow Bilona Ghee • 900 kcal / 100g"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-2.5 py-2 text-xs"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pActive}
              onChange={(e) => setPActive(e.target.checked)}
              className="h-4 w-4 rounded border-hills-border text-hills-green"
            />
            Active for customers to order
          </label>
          <button
            type="submit"
            disabled={savingProd}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {savingProd ? 'Saving...' : editingProd ? 'Save Changes' : 'Add Product'}
          </button>
        </form>
      </SlideOverDrawer>

      {/* Banner Drawer */}
      <SlideOverDrawer
        open={bannerDrawerOpen}
        onClose={() => setBannerDrawerOpen(false)}
        title={editingBanner ? 'Edit Promo Banner' : 'Add Promo Banner'}
        footer={
          editingBanner ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDeleteBannerTarget(editingBanner)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove Banner
              </button>
              <button
                type="button"
                onClick={() => setBannerDrawerOpen(false)}
                className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-medium"
              >
                Close
              </button>
            </div>
          ) : undefined
        }
      >
        <form onSubmit={handleSaveBanner} className="space-y-4">
          {/* Live Banner Preview */}
          <div className="rounded-2xl border border-hills-border bg-hills-green-soft/60 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-hills-green">
              Customer App Preview
            </p>
            <p className="mt-1 text-base font-bold text-hills-text">
              {bTitle || 'Banner Headline'}
            </p>
            <p className="mt-0.5 text-xs text-hills-secondary">
              {bSubtitle || 'Promotional subtitle appears here'}
            </p>
          </div>

          <div>
            <label htmlFor="ban-title" className="block text-sm font-medium">
              Banner Title *
            </label>
            <input
              id="ban-title"
              type="text"
              required
              value={bTitle}
              onChange={(e) => setBTitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ban-sub" className="block text-sm font-medium">
              Subtitle (optional)
            </label>
            <input
              id="ban-sub"
              type="text"
              value={bSubtitle}
              onChange={(e) => setBSubtitle(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="ban-target" className="block text-sm font-medium">
              Linked Extra Product (optional)
            </label>
            <select
              id="ban-target"
              value={bTargetProdId}
              onChange={(e) => setBTargetProdId(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            >
              <option value="">No specific product</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.priceFormatted})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="ban-order" className="block text-sm font-medium">
                Display Order
              </label>
              <input
                id="ban-order"
                type="number"
                min={0}
                value={bOrder}
                onChange={(e) => setBOrder(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="ban-img" className="block text-sm font-medium">
                Image Link (optional)
              </label>
              <input
                id="ban-img"
                type="text"
                value={bImageUrl}
                onChange={(e) => setBImageUrl(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={bActive}
              onChange={(e) => setBActive(e.target.checked)}
              className="h-4 w-4 rounded border-hills-border text-hills-green"
            />
            Show banner in Customer App
          </label>
          <button
            type="submit"
            disabled={savingBanner}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {savingBanner ? 'Saving...' : editingBanner ? 'Save Changes' : 'Add Banner'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteProdTarget)}
        onClose={() => setDeleteProdTarget(null)}
        onConfirm={() => void handleDeleteProd()}
        isSubmitting={deleting}
        title={`Remove "${deleteProdTarget?.name ?? ''}"?`}
        description="This extra product will no longer appear for new orders."
        confirmLabel="Remove Product"
        tone="danger"
      />
      <ConfirmDialog
        open={Boolean(deleteBannerTarget)}
        onClose={() => setDeleteBannerTarget(null)}
        onConfirm={() => void handleDeleteBanner()}
        isSubmitting={deleting}
        title={`Remove "${deleteBannerTarget?.title ?? ''}"?`}
        description="This banner will be hidden from the Customer App."
        confirmLabel="Remove Banner"
        tone="danger"
      />
    </div>
  );
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={4} cols={5} />}>
      <CatalogInner />
    </Suspense>
  );
}
