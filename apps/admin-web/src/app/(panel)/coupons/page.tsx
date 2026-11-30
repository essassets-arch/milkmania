'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, RefreshCw, Tag, Trash2 } from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { couponsApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { CouponDto } from '@/lib/types';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

export default function CouponsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<CouponDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'PERCENTAGE' | 'FLAT_MINOR'>('PERCENTAGE');
  const [valueInput, setValueInput] = useState('10');
  const [minOrderRs, setMinOrderRs] = useState('500');
  const [maxDiscountRs, setMaxDiscountRs] = useState('150');
  const [usageLimit, setUsageLimit] = useState('200');
  const [saving, setSaving] = useState(false);

  const loadCoupons = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await couponsApi.list(signal);
      setItems(res.items);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError ? err.userMessage : 'Could not load coupons.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadCoupons(c.signal);
    return () => c.abort();
  }, [loadCoupons]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const rawVal = Number(valueInput) || 0;
      const value = type === 'PERCENTAGE' ? Math.round(rawVal) : Math.round(rawVal * 100);
      await couponsApi.create({
        code: code.trim().toUpperCase(),
        description: description.trim() || undefined,
        type,
        value,
        minOrderMinor: Math.max(0, Math.round((Number(minOrderRs) || 0) * 100)),
        maxDiscountMinor: maxDiscountRs.trim()
          ? Math.max(0, Math.round((Number(maxDiscountRs) || 0) * 100))
          : null,
        usageLimit: usageLimit.trim() ? Math.max(1, Number.parseInt(usageLimit, 10) || 1) : null,
      });
      showToast(`Created coupon "${code.trim().toUpperCase()}".`);
      setDrawerOpen(false);
      setCode('');
      setDescription('');
      await loadCoupons();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not create coupon.',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (coupon: CouponDto) => {
    try {
      await couponsApi.update(coupon.id, { isActive: !coupon.isActive });
      showToast(`${coupon.code} is now ${coupon.isActive ? 'paused' : 'active'}.`);
      await loadCoupons();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update coupon.',
        'error',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Coupons &amp; Promotions
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Create discount codes for customer website and mobile app checkout
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadCoupons()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
          >
            <Plus className="h-4 w-4" />
            Create Coupon
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadCoupons()} /> : null}

      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5">
        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : items.length === 0 ? (
          <EmptyState
            title="No coupons created yet"
            description="Create promotional codes like FRESH10 or MANGO100 to boost seasonal orders."
            actionLabel="Create Coupon"
            onAction={() => setDrawerOpen(true)}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Code</th>
                  <th className="py-2.5 px-3">Discount</th>
                  <th className="py-2.5 px-3">Min Order</th>
                  <th className="py-2.5 px-3 text-right">Used</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {items.map((c) => (
                  <tr key={c.id} className="hover:bg-hills-canvas/40">
                    <td className="py-3 pr-4">
                      <p className="inline-flex items-center gap-1.5 font-bold text-hills-text">
                        <Tag className="h-3.5 w-3.5 text-hills-green" />
                        {c.code}
                      </p>
                      {c.description ? (
                        <p className="text-xs text-hills-muted">{c.description}</p>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 font-medium">
                      {c.type === 'PERCENTAGE'
                        ? `${c.value}% off${c.maxDiscountMinor ? ` (max ${formatInrFromMinor(c.maxDiscountMinor)})` : ''}`
                        : `${formatInrFromMinor(c.value)} flat off`}
                    </td>
                    <td className="py-3 px-3 text-hills-secondary">
                      {c.minOrderMinor > 0 ? formatInrFromMinor(c.minOrderMinor) : 'None'}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {c.usedCount}
                      {c.usageLimit ? ` / ${c.usageLimit}` : ''}
                    </td>
                    <td className="py-3 px-3">
                      <StatusBadge
                        label={c.isActive ? 'Active' : 'Paused'}
                        tone={c.isActive ? 'green' : 'neutral'}
                      />
                    </td>
                    <td className="py-3 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleToggle(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium hover:bg-hills-subtle"
                      >
                        {c.isActive ? (
                          <>
                            <Trash2 className="h-3.5 w-3.5 text-hills-danger" />
                            Pause
                          </>
                        ) : (
                          'Activate'
                        )}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Create Coupon Code"
        subtitle="Coupons work automatically on both Customer Website and Mobile App"
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label htmlFor="c-code" className="block text-sm font-medium">
              Coupon Code *
            </label>
            <input
              id="c-code"
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="FRESH10"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm uppercase"
            />
          </div>
          <div>
            <label htmlFor="c-desc" className="block text-sm font-medium">
              Short Description
            </label>
            <input
              id="c-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="10% off on orders above ₹500"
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
                <option value="PERCENTAGE">Percentage (%)</option>
                <option value="FLAT_MINOR">Flat Rupees (₹)</option>
              </select>
            </div>
            <div>
              <label htmlFor="c-val" className="block text-xs font-medium">
                {type === 'PERCENTAGE' ? 'Percent (1–100) *' : 'Flat Amount (₹) *'}
              </label>
              <input
                id="c-val"
                type="number"
                required
                min={1}
                value={valueInput}
                onChange={(e) => setValueInput(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <div>
              <label htmlFor="c-min" className="block text-xs font-medium">
                Min Order (₹)
              </label>
              <input
                id="c-min"
                type="number"
                min={0}
                value={minOrderRs}
                onChange={(e) => setMinOrderRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="c-max" className="block text-xs font-medium">
                Max Cap (₹)
              </label>
              <input
                id="c-max"
                type="number"
                min={0}
                value={maxDiscountRs}
                onChange={(e) => setMaxDiscountRs(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="c-lim" className="block text-xs font-medium">
                Usage Limit
              </label>
              <input
                id="c-lim"
                type="number"
                min={1}
                value={usageLimit}
                onChange={(e) => setUsageLimit(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Create Coupon'}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
