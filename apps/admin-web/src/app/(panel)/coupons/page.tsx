'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Gift,
  MessageCircle,
  PauseCircle,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { formatInrFromMinor, rupeesToPaise } from '@milkmania/shared';
import { couponsApi, customersApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { CouponDto, CustomerDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function generateVoucherCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `OH-VCH-${suffix}`;
}

function buildShareMessage(c: CouponDto): string {
  const customerGreeting = c.assignedCustomer
    ? `Hi ${c.assignedCustomer.fullName},`
    : 'Hello,';
  const discountText =
    c.type === 'PERCENTAGE'
      ? `${c.value}% off${c.maxDiscountMinor ? ` (up to ${formatInrFromMinor(c.maxDiscountMinor)})` : ''}`
      : `${formatInrFromMinor(c.value)} off`;
  const minText =
    c.minOrderMinor > 0 ? ` on orders above ${formatInrFromMinor(c.minOrderMinor)}` : '';
  const expiryText = c.endsAt
    ? ` Valid until ${new Date(c.endsAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.`
    : '';
  const storeUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/store`
      : 'https://organic.emperorsmartsolutions.com/store';

  const redeemHint =
    c.type === 'FLAT_MINOR'
      ? `Apply it during checkout or in your Billing Wallet at ${storeUrl}`
      : `Apply it during checkout at ${storeUrl}`;

  return `${customerGreeting} here is your exclusive Organic HILLS™ ${c.isVoucher ? 'voucher' : 'coupon'} code ${c.code} for ${discountText}${minText}!${expiryText} ${redeemHint}`;
}

function toWhatsAppDigits(phone: string | null | undefined): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export default function CouponsPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateCoupon = canWrite('admin_coupons');
  const canEditCoupon = canEdit('admin_coupons');
  const canDeleteCoupon = canDelete('admin_coupons');
  const [items, setItems] = useState<CouponDto[]>([]);
  const [customers, setCustomers] = useState<CustomerDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'all' | 'vouchers' | 'coupons'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState<CouponDto | null>(null);
  const [isVoucher, setIsVoucher] = useState(false);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [assignedCustomerId, setAssignedCustomerId] = useState('');
  const [customerSearch, setCustomerSearch] = useState('');
  const [type, setType] = useState<'PERCENTAGE' | 'FLAT_MINOR'>('PERCENTAGE');
  const [valueInput, setValueInput] = useState('10');
  const [minOrderRs, setMinOrderRs] = useState('500');
  const [maxDiscountRs, setMaxDiscountRs] = useState('150');
  const [usageLimit, setUsageLimit] = useState('200');
  const [startsAtDate, setStartsAtDate] = useState('');
  const [endsAtDate, setEndsAtDate] = useState('');
  const [saving, setSaving] = useState(false);

  const [recentlyCreatedVoucher, setRecentlyCreatedVoucher] = useState<CouponDto | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CouponDto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [cRes, custRes] = await Promise.all([
        couponsApi.list(signal),
        customersApi.list({ limit: 100 }, signal).catch(() => ({ items: [] as CustomerDto[] })),
      ]);
      setItems(cRes.items);
      setCustomers(custRes.items);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError ? err.userMessage : 'Could not load coupons and vouchers.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  const filteredItems = useMemo(() => {
    const byTab =
      activeTab === 'vouchers'
        ? items.filter((i) => i.isVoucher)
        : activeTab === 'coupons'
          ? items.filter((i) => !i.isVoucher)
          : items;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return byTab;
    return byTab.filter(
      (i) =>
        i.code.toLowerCase().includes(q) ||
        (i.description ?? '').toLowerCase().includes(q) ||
        (i.assignedCustomer?.fullName ?? '').toLowerCase().includes(q) ||
        (i.assignedCustomer?.phone ?? '').toLowerCase().includes(q),
    );
  }, [items, activeTab, searchQuery]);

  const voucherCount = useMemo(() => items.filter((i) => i.isVoucher).length, [items]);
  const couponCount = useMemo(() => items.filter((i) => !i.isVoucher).length, [items]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q),
    );
  }, [customers, customerSearch]);

  const openCreateModal = (mode: 'coupon' | 'voucher') => {
    const voucherMode = mode === 'voucher';
    setEditingCoupon(null);
    setIsVoucher(voucherMode);
    setCode(voucherMode ? generateVoucherCode() : '');
    setDescription('');
    setAssignedCustomerId('');
    setCustomerSearch('');
    setType(voucherMode ? 'FLAT_MINOR' : 'PERCENTAGE');
    setValueInput(voucherMode ? '100' : '10');
    setMinOrderRs(voucherMode ? '0' : '500');
    setMaxDiscountRs(voucherMode ? '' : '150');
    setUsageLimit(voucherMode ? '1' : '200');
    setStartsAtDate('');
    setEndsAtDate('');
    setDrawerOpen(true);
  };

  const openEditModal = (c: CouponDto) => {
    setEditingCoupon(c);
    setIsVoucher(c.isVoucher);
    setCode(c.code);
    setDescription(c.description ?? '');
    setAssignedCustomerId(c.assignedCustomerId ?? '');
    setCustomerSearch('');
    setType(c.type);
    setValueInput(
      c.type === 'PERCENTAGE'
        ? String(c.value)
        : (c.value / 100).toFixed(2).replace(/\.00$/, ''),
    );
    setMinOrderRs((c.minOrderMinor / 100).toFixed(2).replace(/\.00$/, ''));
    setMaxDiscountRs(
      c.maxDiscountMinor !== null
        ? (c.maxDiscountMinor / 100).toFixed(2).replace(/\.00$/, '')
        : '',
    );
    setUsageLimit(c.usageLimit !== null ? String(c.usageLimit) : '');
    setStartsAtDate(c.startsAt ? c.startsAt.slice(0, 10) : '');
    setEndsAtDate(c.endsAt ? c.endsAt.slice(0, 10) : '');
    setDrawerOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    const normCode = code.trim().toUpperCase();
    if (!editingCoupon && normCode.length < 3) {
      showToast('Code must be at least 3 characters.', 'error');
      return;
    }

    let value: number;
    let minOrderMinor: number;
    let maxDiscountMinor: number | null = null;
    try {
      if (type === 'PERCENTAGE') {
        const pct = Math.round(Number(valueInput));
        if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
          showToast('Percentage discount must be between 1% and 100%.', 'error');
          return;
        }
        value = pct;
      } else {
        value = rupeesToPaise(valueInput);
        if (value < 1) {
          showToast('Flat discount must be greater than ₹0.', 'error');
          return;
        }
      }
      minOrderMinor = Math.max(0, rupeesToPaise(minOrderRs.trim() || '0'));
      if (type === 'PERCENTAGE' && maxDiscountRs.trim()) {
        maxDiscountMinor = Math.max(0, rupeesToPaise(maxDiscountRs.trim()));
      }
    } catch {
      showToast('Please enter valid discount and order rupee amounts.', 'error');
      return;
    }

    const parsedLimit = usageLimit.trim()
      ? Math.max(1, Number.parseInt(usageLimit, 10) || 1)
      : null;
    const startsAt = startsAtDate ? `${startsAtDate}T00:00:00+05:30` : null;
    const endsAt = endsAtDate ? `${endsAtDate}T23:59:59+05:30` : null;

    setSaving(true);
    try {
      if (editingCoupon) {
        const updated = await couponsApi.update(editingCoupon.id, {
          description: description.trim() || null,
          isVoucher,
          assignedCustomerId: isVoucher ? assignedCustomerId || null : null,
          type,
          value,
          minOrderMinor,
          maxDiscountMinor,
          usageLimit: parsedLimit,
          startsAt,
          endsAt,
        });
        showToast(`Updated "${updated.code}".`);
        setDrawerOpen(false);
        setEditingCoupon(null);
      } else {
        const created = await couponsApi.create({
          code: normCode,
          description: description.trim() || undefined,
          isVoucher,
          assignedCustomerId: isVoucher ? assignedCustomerId || null : null,
          type,
          value,
          minOrderMinor,
          maxDiscountMinor,
          usageLimit: parsedLimit,
          startsAt,
          endsAt,
        });
        showToast(
          created.isVoucher
            ? `Created voucher "${created.code}" — ready to share!`
            : `Created coupon "${created.code}".`,
        );
        setDrawerOpen(false);
        if (created.isVoucher) {
          setRecentlyCreatedVoucher(created);
          setActiveTab('vouchers');
        }
      }
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save code.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCopyText = async (text: string, idKey: string, label: string, markVoucher?: CouponDto) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(idKey);
      showToast(label);
      setTimeout(() => setCopiedId((prev) => (prev === idKey ? null : prev)), 2000);
      if (markVoucher && markVoucher.isVoucher && !markVoucher.sharedAt) {
        await couponsApi.markShared(markVoucher.id).catch(() => undefined);
        await loadData();
      }
    } catch {
      showToast('Could not copy to clipboard.', 'error');
    }
  };

  const handleShareWhatsApp = async (c: CouponDto) => {
    const msg = buildShareMessage(c);
    const digits = toWhatsAppDigits(c.assignedCustomer?.phone);
    const waUrl = digits
      ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (c.isVoucher) {
      try {
        const updated = await couponsApi.markShared(c.id);
        if (recentlyCreatedVoucher?.id === c.id) {
          setRecentlyCreatedVoucher(updated);
        }
        await loadData();
      } catch {
        // Non-blocking
      }
    }
  };

  const handleToggle = async (coupon: CouponDto) => {
    try {
      await couponsApi.update(coupon.id, { isActive: !coupon.isActive });
      showToast(`${coupon.code} is now ${coupon.isActive ? 'paused' : 'active'}.`);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update status.',
        'error',
      );
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await couponsApi.remove(deleteTarget.id);
      showToast(`Removed "${deleteTarget.code}".`);
      if (recentlyCreatedVoucher?.id === deleteTarget.id) {
        setRecentlyCreatedVoucher(null);
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not remove code.',
        'error',
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Coupons &amp; Customer Vouchers
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Create promo coupons or personal customer vouchers, share manually via WhatsApp, and auto-apply discounts at checkout &amp; billing
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          {canCreateCoupon ? (
            <>
              <button
                type="button"
                onClick={() => openCreateModal('voucher')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hills-green bg-hills-green-soft px-4 py-2 text-sm font-semibold text-hills-green hover:bg-emerald-100"
              >
                <Gift className="h-4 w-4" />
                Create Voucher
              </button>
              <button
                type="button"
                onClick={() => openCreateModal('coupon')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
              >
                <Plus className="h-4 w-4" />
                Create Coupon
              </button>
            </>
          ) : null}
        </div>
      </div>

      {/* Recently Created Voucher Quick-Share Banner */}
      {recentlyCreatedVoucher ? (
        <div className="flex flex-col justify-between gap-3 rounded-2xl border border-emerald-200 bg-hills-green-soft/70 p-4 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-hills-green">
              <Gift className="h-4 w-4" />
              Voucher Ready to Share
            </p>
            <p className="text-sm font-semibold text-hills-text">
              Code <code className="rounded bg-white px-2 py-0.5 font-bold">{recentlyCreatedVoucher.code}</code>
              {recentlyCreatedVoucher.assignedCustomer
                ? ` for ${recentlyCreatedVoucher.assignedCustomer.fullName} (${recentlyCreatedVoucher.assignedCustomer.phone})`
                : ' (shareable with any customer)'}
            </p>
            <p className="text-xs text-hills-secondary">
              Customer enters this code at checkout or in their Billing Wallet to receive the discount automatically.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleShareWhatsApp(recentlyCreatedVoucher)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Share on WhatsApp
            </button>
            <button
              type="button"
              onClick={() =>
                void handleCopyText(
                  buildShareMessage(recentlyCreatedVoucher),
                  `banner-${recentlyCreatedVoucher.id}`,
                  'Share message copied!',
                  recentlyCreatedVoucher,
                )
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy Message
            </button>
            <button
              type="button"
              onClick={() => setRecentlyCreatedVoucher(null)}
              className="rounded-xl px-2.5 py-2 text-xs font-medium text-hills-secondary hover:bg-white/60"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(
            [
              { key: 'all', label: `All (${items.length})` },
              { key: 'vouchers', label: `Customer Vouchers (${voucherCount})` },
              { key: 'coupons', label: `Promo Coupons (${couponCount})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`rounded-full border px-4 py-1.5 text-xs font-semibold transition ${
                activeTab === tab.key
                  ? 'border-hills-green bg-hills-green text-white'
                  : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search code, note, or customer..."
            aria-label="Search coupons and vouchers"
            className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-xs text-hills-text"
          />
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadData()} /> : null}

      {loading && items.length === 0 ? (
        <TableSkeleton rows={4} cols={6} />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          title={
            activeTab === 'vouchers'
              ? 'No customer vouchers created yet'
              : 'No coupons created yet'
          }
          description={
            activeTab === 'vouchers'
              ? 'Create a personal voucher code and share it with a specific customer via WhatsApp or SMS.'
              : 'Create promotional codes like FRESH10 or MANGO100 to boost seasonal orders.'
          }
          actionLabel={activeTab === 'vouchers' ? 'Create Voucher' : 'Create Coupon'}
          onAction={() => openCreateModal(activeTab === 'vouchers' ? 'voucher' : 'coupon')}
        />
      ) : (
        <DataTable<CouponDto>
          columns={((): TableColumn<CouponDto>[] => [
            {
              key: 'code',
              header: 'Code & Type',
              sortValue: (c) => c.code,
              render: (c) => (
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 font-bold text-hills-text">
                      {c.isVoucher ? (
                        <Gift className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <Tag className="h-3.5 w-3.5 text-hills-green" />
                      )}
                      {c.code}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        c.isVoucher
                          ? 'bg-amber-50 text-amber-800 border border-amber-200'
                          : 'bg-emerald-50 text-hills-green border border-emerald-200'
                      }`}
                    >
                      {c.isVoucher ? 'Voucher' : 'Coupon'}
                    </span>
                  </div>
                  {c.description ? (
                    <p className="mt-0.5 text-xs text-hills-muted">{c.description}</p>
                  ) : null}
                  {c.endsAt ? (
                    <p className="mt-0.5 text-[11px] text-hills-muted">
                      Expires:{' '}
                      {new Date(c.endsAt).toLocaleDateString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                  ) : null}
                </div>
              ),
            },
            {
              key: 'customer',
              header: 'Assigned Customer',
              sortValue: (c) => c.assignedCustomer?.fullName ?? null,
              render: (c) =>
                c.assignedCustomer ? (
                  <div>
                    <p className="inline-flex items-center gap-1 text-xs font-semibold text-hills-text">
                      <User className="h-3 w-3 text-hills-green" />
                      {c.assignedCustomer.fullName}
                    </p>
                    <p className="text-[11px] text-hills-secondary">
                      {c.assignedCustomer.phone}
                    </p>
                  </div>
                ) : (
                  <span className="text-xs text-hills-muted">Any customer</span>
                ),
            },
            {
              key: 'discount',
              header: 'Discount',
              sortValue: (c) => c.value,
              render: (c) => (
                <div className="font-medium">
                  <p>
                    {c.type === 'PERCENTAGE'
                      ? `${c.value}% off${c.maxDiscountMinor ? ` (max ${formatInrFromMinor(c.maxDiscountMinor)})` : ''}`
                      : `${formatInrFromMinor(c.value)} flat off`}
                  </p>
                  <p className="text-[11px] text-hills-muted">
                    {c.minOrderMinor > 0
                      ? `Min order: ${formatInrFromMinor(c.minOrderMinor)}`
                      : 'No min order'}
                  </p>
                </div>
              ),
            },
            {
              key: 'used',
              header: 'Used',
              align: 'right',
              sortValue: (c) => c.usedCount,
              render: (c) => (
                <span className="tabular-nums">
                  {c.usedCount}
                  {c.usageLimit ? ` / ${c.usageLimit}` : ''}
                </span>
              ),
            },
            {
              key: 'status',
              header: 'Status',
              sortValue: (c) => {
                const isExpired = Boolean(c.endsAt && new Date(c.endsAt) < new Date());
                const isUsedUp = c.usageLimit !== null && c.usedCount >= c.usageLimit;
                return isUsedUp ? 1 : isExpired ? 2 : c.isActive ? 4 : 3;
              },
              render: (c) => {
                const isExpired = Boolean(c.endsAt && new Date(c.endsAt) < new Date());
                const isUsedUp = c.usageLimit !== null && c.usedCount >= c.usageLimit;
                return (
                  <div className="flex flex-col items-start gap-1">
                    <StatusBadge
                      label={
                        isUsedUp
                          ? 'Redeemed'
                          : isExpired
                            ? 'Expired'
                            : c.isActive
                              ? 'Active'
                              : 'Paused'
                      }
                      tone={
                        isUsedUp
                          ? 'neutral'
                          : isExpired
                            ? 'amber'
                            : c.isActive
                              ? 'green'
                              : 'neutral'
                      }
                    />
                    {c.sharedAt ? (
                      <span className="text-[10px] font-medium text-hills-green">
                        Shared ✓
                      </span>
                    ) : null}
                  </div>
                );
              },
            },
            {
              key: 'actions',
              header: 'Share & Actions',
              align: 'right',
              render: (c) => (
                <div
                  className="inline-flex flex-wrap items-center justify-end gap-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => void handleShareWhatsApp(c)}
                    title="Share via WhatsApp"
                    className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-hills-green hover:bg-emerald-100"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        buildShareMessage(c),
                        `msg-${c.id}`,
                        `Copied share message for ${c.code}.`,
                        c,
                      )
                    }
                    title="Copy share message"
                    className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                  >
                    {copiedId === `msg-${c.id}` ? (
                      <Check className="h-3.5 w-3.5 text-hills-green" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    Copy
                  </button>
                  {canEditCoupon ? (
                    <button
                      type="button"
                      onClick={() => openEditModal(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  ) : null}
                  {canEditCoupon ? (
                    <button
                      type="button"
                      onClick={() => void handleToggle(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium hover:bg-hills-subtle"
                    >
                      {c.isActive ? (
                        <>
                          <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                          Pause
                        </>
                      ) : (
                        <>
                          <PlayCircle className="h-3.5 w-3.5 text-hills-green" />
                          Activate
                        </>
                      )}
                    </button>
                  ) : null}
                  {canDeleteCoupon ? (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(c)}
                      aria-label={`Delete ${c.code}`}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete
                    </button>
                  ) : null}
                </div>
              ),
            },
          ])()}
          rows={filteredItems}
          rowKey={(c) => c.id}
          onRowClick={canEditCoupon ? openEditModal : undefined}
          clientPagination
        />
      )}

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingCoupon(null);
        }}
        title={
          editingCoupon
            ? `Edit ${editingCoupon.code}`
            : isVoucher
              ? 'Create Customer Voucher'
              : 'Create Promo Coupon'
        }
        subtitle={
          isVoucher
            ? 'Assign a personal voucher to a customer and share it manually via WhatsApp or message'
            : 'Promo coupons work on both Customer Website and Mobile App checkout'
        }
      >
        <form onSubmit={handleSave} className="space-y-4">
          {/* Type Switcher */}
          <div className="grid grid-cols-2 gap-2 rounded-xl border border-hills-border bg-hills-canvas/60 p-1">
            <button
              type="button"
              onClick={() => {
                setIsVoucher(true);
                if (!code) setCode(generateVoucherCode());
                setType('FLAT_MINOR');
                setValueInput('100');
                setMinOrderRs('0');
                setUsageLimit('1');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                isVoucher ? 'bg-hills-green text-white shadow-sm' : 'text-hills-secondary'
              }`}
            >
              <Gift className="h-3.5 w-3.5" />
              Customer Voucher
            </button>
            <button
              type="button"
              onClick={() => {
                setIsVoucher(false);
                setAssignedCustomerId('');
                setType('PERCENTAGE');
                setValueInput('10');
                setMinOrderRs('500');
                setUsageLimit('200');
              }}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                !isVoucher ? 'bg-hills-green text-white shadow-sm' : 'text-hills-secondary'
              }`}
            >
              <Tag className="h-3.5 w-3.5" />
              Promo Coupon
            </button>
          </div>

          <div>
            <div className="flex items-center justify-between">
              <label htmlFor="c-code" className="block text-sm font-medium">
                {isVoucher ? 'Voucher Code *' : 'Coupon Code *'}
              </label>
              {!editingCoupon ? (
                <button
                  type="button"
                  onClick={() => setCode(generateVoucherCode())}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-hills-green hover:underline"
                >
                  <Sparkles className="h-3 w-3" />
                  Auto-Generate
                </button>
              ) : null}
            </div>
            <input
              id="c-code"
              type="text"
              required
              disabled={Boolean(editingCoupon)}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s+/g, ''))}
              placeholder={isVoucher ? 'OH-VCH-8K4P2M' : 'FRESH10'}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm uppercase disabled:bg-hills-canvas disabled:text-hills-muted"
            />
          </div>

          {isVoucher ? (
            <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5 space-y-2">
              <label htmlFor="c-cust-search" className="block text-xs font-semibold text-hills-text">
                Assign to Specific Customer (Recommended)
              </label>
              <input
                id="c-cust-search"
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search customer by name or phone..."
                className="w-full rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs"
              />
              <select
                aria-label="Select assigned customer"
                value={assignedCustomerId}
                onChange={(e) => setAssignedCustomerId(e.target.value)}
                className="w-full rounded-lg border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="">Any customer (not locked to one account)</option>
                {filteredCustomers.map((cust) => (
                  <option key={cust.id} value={cust.id}>
                    {cust.fullName} ({cust.phone})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-hills-muted">
                When locked to a customer, only that customer can apply this voucher during billing or checkout.
              </p>
            </div>
          ) : null}

          <div>
            <label htmlFor="c-desc" className="block text-sm font-medium">
              Short Description
            </label>
            <input
              id="c-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                isVoucher
                  ? 'Festival thank-you gift ₹100 off'
                  : '10% off on orders above ₹500'
              }
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-type" className="block text-xs font-medium">
                Discount Type
              </label>
              <select
                id="c-type"
                value={type}
                onChange={(e) => setType(e.target.value as 'PERCENTAGE' | 'FLAT_MINOR')}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              >
                <option value="FLAT_MINOR">Flat Rupees (₹)</option>
                <option value="PERCENTAGE">Percentage (%)</option>
              </select>
            </div>
            <div>
              <label htmlFor="c-val" className="block text-xs font-medium">
                {type === 'PERCENTAGE' ? 'Percent (1–100) *' : 'Flat Discount (₹) *'}
              </label>
              <input
                id="c-val"
                type="number"
                min="1"
                max={type === 'PERCENTAGE' ? 100 : undefined}
                required
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-min" className="block text-xs font-medium">
                Min Order (₹)
              </label>
              <input
                id="c-min"
                type="number"
                min="0"
                value={minOrderRs}
                onChange={(e) => setMinOrderRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            {type === 'PERCENTAGE' ? (
              <div>
                <label htmlFor="c-max" className="block text-xs font-medium">
                  Max Discount (₹)
                </label>
                <input
                  id="c-max"
                  type="number"
                  min="0"
                  value={maxDiscountRs}
                  onChange={(e) => setMaxDiscountRs(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            ) : (
              <div>
                <label htmlFor="c-limit" className="block text-xs font-medium">
                  Usage Limit
                </label>
                <input
                  id="c-limit"
                  type="number"
                  min="1"
                  value={usageLimit}
                  onChange={(e) => setUsageLimit(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
                />
              </div>
            )}
          </div>

          {type === 'PERCENTAGE' ? (
            <div>
              <label htmlFor="c-limit-pct" className="block text-xs font-medium">
                Usage Limit (optional)
              </label>
              <input
                id="c-limit-pct"
                type="number"
                min="1"
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="c-start" className="block text-xs font-medium">
                Start Date (optional)
              </label>
              <input
                id="c-start"
                type="date"
                value={startsAtDate}
                onChange={(e) => setStartsAtDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="c-expiry" className="block text-xs font-medium">
                Expiry Date (optional)
              </label>
              <input
                id="c-expiry"
                type="date"
                value={endsAtDate}
                onChange={(e) => setEndsAtDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {saving
              ? 'Saving...'
              : editingCoupon
                ? 'Save Changes'
                : isVoucher
                  ? 'Create Customer Voucher'
                  : 'Create Promo Coupon'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        isSubmitting={deleting}
        title={`Remove "${deleteTarget?.code ?? ''}"?`}
        description={
          deleteTarget && deleteTarget.usedCount > 0
            ? 'This code has already been used on orders, so it will be paused to preserve billing history.'
            : 'This unused code will be permanently removed.'
        }
        confirmLabel="Remove"
        tone="danger"
      />
    </div>
  );
}
