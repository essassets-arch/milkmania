'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Scale,
  XCircle,
} from 'lucide-react';
import { formatInrFromMinor as formatPaise, getTodayIst } from '@milkmania/shared';
import { vendorOpsApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime, rupeesToPaise } from '@/lib/format';
import type { VendorProfileDto, VendorReconciliationDto } from '@/lib/types';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

function buildGoogleMapsUrl(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
  address: string | null | undefined,
): string | null {
  if (typeof latitude === 'number' && typeof longitude === 'number' && !Number.isNaN(latitude) && !Number.isNaN(longitude)) {
    return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
  }
  const trimmed = address?.trim();
  if (trimmed) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
  }
  return null;
}

export default function VendorOpsPage() {
  const { showToast } = useToast();
  const [date, setDate] = useState(() => getTodayIst());
  const [vendors, setVendors] = useState<VendorProfileDto[]>([]);
  const [recon, setRecon] = useState<VendorReconciliationDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorProfileDto | null>(null);
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rateRs, setRateRs] = useState('55');
  const [locationAddress, setLocationAddress] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [pinningGps, setPinningGps] = useState(false);
  const [savingVendor, setSavingVendor] = useState(false);
  const [togglingVendorId, setTogglingVendorId] = useState<string | null>(null);

  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [photoTitle, setPhotoTitle] = useState('');
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const loadData = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const [vRes, rRes] = await Promise.all([
          vendorOpsApi.listVendors(signal),
          vendorOpsApi.getReconciliation(date, signal),
        ]);
        setVendors(vRes.items);
        setRecon(rRes);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load vendor reconciliation sheet.',
        );
      } finally {
        setLoading(false);
      }
    },
    [date],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  useEffect(() => {
    return () => {
      if (photoUrl) URL.revokeObjectURL(photoUrl);
    };
  }, [photoUrl]);

  const openCreateVendor = () => {
    setEditingVendor(null);
    setFullName('');
    setCompanyName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setRateRs('55');
    setLocationAddress('');
    setLatitude('');
    setLongitude('');
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEditVendor = (vendor: VendorProfileDto) => {
    setEditingVendor(vendor);
    setFullName(vendor.fullName);
    setCompanyName(vendor.companyName);
    setPhone(vendor.phone);
    setEmail(vendor.email ?? '');
    setPassword('');
    setShowPassword(false);
    setRateRs(String((vendor.ratePerLitreMinor / 100).toFixed(2).replace(/\.00$/, '')));
    setLocationAddress(vendor.locationAddress ?? '');
    setLatitude(vendor.latitude !== null ? String(vendor.latitude) : '');
    setLongitude(vendor.longitude !== null ? String(vendor.longitude) : '');
    setIsActive(vendor.isActive);
    setDrawerOpen(true);
  };

  const handlePinGps = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location detection is not supported in this browser.', 'error');
      return;
    }
    setPinningGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatitude(pos.coords.latitude.toFixed(6));
        setLongitude(pos.coords.longitude.toFixed(6));
        setPinningGps(false);
        showToast('Current GPS location pinned.');
      },
      () => {
        setPinningGps(false);
        showToast('Could not read your current location. Please allow browser location access or enter coordinates manually.', 'error');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSaveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingVendor) return;

    const cleanPhoneDigits = phone.replace(/\D/g, '');
    if (cleanPhoneDigits.length < 10 || cleanPhoneDigits.length > 15) {
      showToast('Please enter a valid 10-digit phone number.', 'error');
      return;
    }

    const trimmedPass = password.trim();
    if (!editingVendor && trimmedPass.length < 8) {
      showToast('Please set a password with at least 8 characters.', 'error');
      return;
    }
    if (editingVendor && trimmedPass.length > 0 && trimmedPass.length < 8) {
      showToast('New password must be at least 8 characters.', 'error');
      return;
    }

    const latTrim = latitude.trim();
    const lngTrim = longitude.trim();
    if ((latTrim && !lngTrim) || (!latTrim && lngTrim)) {
      showToast('Please enter both latitude and longitude, or leave both empty.', 'error');
      return;
    }

    let parsedLat: number | null = null;
    let parsedLng: number | null = null;
    if (latTrim && lngTrim) {
      parsedLat = Number(latTrim);
      parsedLng = Number(lngTrim);
      if (
        Number.isNaN(parsedLat) ||
        Number.isNaN(parsedLng) ||
        parsedLat < -90 ||
        parsedLat > 90 ||
        parsedLng < -180 ||
        parsedLng > 180
      ) {
        showToast('Please enter valid latitude (-90 to 90) and longitude (-180 to 180).', 'error');
        return;
      }
    }

    let rateMinor: number;
    try {
      rateMinor = rateRs.trim() ? rupeesToPaise(rateRs.trim()) : 0;
    } catch {
      showToast('Please enter a valid wholesale rate per litre in rupees.', 'error');
      return;
    }
    if (rateMinor < 0) {
      showToast('Wholesale rate cannot be negative.', 'error');
      return;
    }
    const trimmedAddress = locationAddress.trim();

    setSavingVendor(true);
    try {
      if (editingVendor) {
        await vendorOpsApi.updateVendor(editingVendor.id, {
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          ...(trimmedPass ? { password: trimmedPass } : {}),
          ratePerLitreMinor: rateMinor,
          locationAddress: trimmedAddress || null,
          latitude: parsedLat,
          longitude: parsedLng,
          isActive,
        });
        showToast(`Updated vendor "${companyName.trim()}".`);
      } else {
        await vendorOpsApi.createVendor({
          fullName: fullName.trim(),
          companyName: companyName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          password: trimmedPass,
          ratePerLitreMinor: rateMinor,
          locationAddress: trimmedAddress || undefined,
          latitude: parsedLat ?? undefined,
          longitude: parsedLng ?? undefined,
        });
        showToast(`Added vendor "${companyName.trim()}".`);
      }
      setDrawerOpen(false);
      setEditingVendor(null);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : editingVendor
            ? 'Could not update vendor.'
            : 'Could not add vendor.',
        'error',
      );
    } finally {
      setSavingVendor(false);
    }
  };

  const handleSetVendorStatus = async (vendor: VendorProfileDto, nextActive: boolean) => {
    if (vendor.isActive === nextActive || togglingVendorId) return;
    setTogglingVendorId(vendor.id);
    try {
      await vendorOpsApi.updateVendor(vendor.id, { isActive: nextActive });
      showToast(
        nextActive
          ? `"${vendor.companyName}" is now Active.`
          : `"${vendor.companyName}" is now Inactive and cannot sign in to Vendor Panel.`,
      );
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update vendor status.',
        'error',
      );
    } finally {
      setTogglingVendorId(null);
    }
  };

  const handleOpenPhoto = async (claimId: string, label: string) => {
    try {
      const blob = await vendorOpsApi.getLeakagePhotoBlob(claimId);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(blob));
      setPhotoTitle(label);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not load camera proof photo.',
        'error',
      );
    }
  };

  const handleReviewLeakage = async (claimId: string, decision: 'APPROVE' | 'REJECT') => {
    if (reviewingId) return;
    setReviewingId(claimId);
    try {
      await vendorOpsApi.reviewLeakage(
        claimId,
        decision,
        decision === 'APPROVE'
          ? 'Verified camera proof of damaged pouches'
          : 'Proof unclear — rejected by Super Admin',
      );
      showToast(
        decision === 'APPROVE'
          ? 'Leakage approved — 0-0 sheet updated.'
          : 'Leakage claim rejected.',
      );
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not review leakage claim.',
        'error',
      );
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Vendor & 0-0 Reconciliation
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Daily bulk milk batches, partner distribution, camera leakage checks, and 0-0 balance
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label="Reconciliation date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          />
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-sm font-medium text-hills-text hover:bg-hills-subtle"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreateVendor}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
          >
            <Plus className="h-4 w-4" />
            Add Vendor
          </button>
        </div>
      </div>

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadData()} /> : null}

      {recon ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Imported Pouches</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {recon.totals.totalImportedPouches}
            </p>
            <p className="text-xs text-hills-secondary">
              {recon.totals.unallocatedPouches} unallocated
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Dispatched to Partners</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
              {recon.totals.allocatedPouches}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Delivered</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
              {recon.totals.deliveredPouches}
            </p>
          </div>
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4">
            <p className="text-xs font-medium text-hills-muted">Approved Leakage + Return</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-hills-brown">
              {recon.totals.approvedLeakagePouches + recon.totals.returnedPouches}
            </p>
            <p className="text-xs text-hills-secondary">
              {recon.totals.approvedLeakagePouches} leaked · {recon.totals.returnedPouches} returned
            </p>
          </div>
          <div
            className={`rounded-2xl border p-4 ${
              recon.totals.isBalanced
                ? 'border-emerald-200 bg-hills-green-soft/60'
                : 'border-amber-300 bg-amber-50'
            }`}
          >
            <p className="text-xs font-medium text-hills-secondary">0-0 Variance</p>
            <p className="mt-1 flex items-center gap-1.5 text-2xl font-bold tabular-nums text-hills-text">
              <Scale className="h-5 w-5 text-hills-green" />
              {recon.totals.variancePouches}
            </p>
            <p className="text-xs font-medium text-hills-secondary">
              {recon.totals.isBalanced ? 'Exact 0-0 match' : 'Needs check'}
            </p>
          </div>
        </div>
      ) : null}

      {/* Pending Leakage Claims */}
      {recon && recon.pendingClaims.length > 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/50 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-700" />
            <h2 className="text-base font-semibold text-hills-text">
              Pending Leakage Camera Proofs ({recon.pendingClaims.length})
            </h2>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {recon.pendingClaims.map((claim) => (
              <div
                key={claim.id}
                className="flex flex-col justify-between gap-3 rounded-xl border border-hills-border bg-white p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-hills-text">{claim.deliveryBoyName}</p>
                    <p className="text-xs text-hills-secondary">
                      {claim.wastedPouches} wasted pouch(es) · Captured{' '}
                      {formatIstDateTime(claim.capturedAt)}
                    </p>
                    {claim.notes ? (
                      <p className="mt-1 text-xs text-hills-muted">{claim.notes}</p>
                    ) : null}
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void handleOpenPhoto(
                        claim.id,
                        `${claim.deliveryBoyName} — ${claim.wastedPouches} pouches`,
                      )
                    }
                    className="rounded-lg border border-hills-border px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                  >
                    View Photo
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={reviewingId === claim.id}
                    onClick={() => void handleReviewLeakage(claim.id, 'APPROVE')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-hills-green px-3 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Approve Leakage
                  </button>
                  <button
                    type="button"
                    disabled={reviewingId === claim.id}
                    onClick={() => void handleReviewLeakage(claim.id, 'REJECT')}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-60"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {/* Per-Partner 0-0 Sheet */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <h2 className="text-base font-semibold text-hills-text">
          Partner-Wise 0-0 Daily Sheet ({date})
        </h2>
        {loading ? (
          <TableSkeleton rows={4} cols={6} />
        ) : !recon || recon.boySheets.length === 0 ? (
          <EmptyState
            title="No vendor dispatches recorded for this date"
            description="Once the vendor logs today's milk batch and assigns pouches to delivery partners, the 0-0 reconciliation sheet appears here."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-hills-border text-xs uppercase tracking-wider text-hills-muted">
                  <th className="py-2.5 pr-4">Delivery Partner</th>
                  <th className="py-2.5 px-3 text-right">Dispatched</th>
                  <th className="py-2.5 px-3 text-right">Delivered</th>
                  <th className="py-2.5 px-3 text-right">Leakage</th>
                  <th className="py-2.5 px-3 text-right">Returned</th>
                  <th className="py-2.5 pl-3 text-right">0-0 Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hills-border">
                {recon.boySheets.map((row) => (
                  <tr key={row.allocationId} className="hover:bg-hills-canvas/40">
                    <td className="py-3 pr-4">
                      <p className="font-semibold text-hills-text">{row.deliveryBoyName}</p>
                      <p className="text-xs text-hills-muted">{row.vendorName}</p>
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums font-medium">
                      {row.allocatedPouches}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums text-hills-green font-medium">
                      {row.deliveredPouches}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">
                      {row.approvedLeakagePouches}
                      {row.pendingLeakagePouches > 0 ? (
                        <span className="ml-1 text-xs text-amber-700">
                          (+{row.pendingLeakagePouches} pending)
                        </span>
                      ) : null}
                    </td>
                    <td className="py-3 px-3 text-right tabular-nums">{row.returnedPouches}</td>
                    <td className="py-3 pl-3 text-right">
                      <StatusBadge
                        label={
                          row.isBalanced
                            ? '0-0 Balanced'
                            : `${row.variancePouches > 0 ? '+' : ''}${row.variancePouches} gap`
                        }
                        tone={row.isBalanced ? 'green' : 'amber'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Registered Milk Vendors */}
      <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-hills-text">
            Milk Vendors ({vendors.length})
          </h2>
          <span className="text-xs text-hills-muted">
            Vendor portal URL: <code className="rounded bg-hills-subtle px-1.5 py-0.5">/vendor</code>
          </span>
        </div>
        {vendors.length === 0 ? (
          <EmptyState
            title="No milk vendors added yet"
            description="Add your milk supplier so they can enter daily milk batches and distribute pouches to your delivery partners."
            actionLabel="Add Vendor"
            onAction={openCreateVendor}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {vendors.map((v) => {
              const mapsUrl = buildGoogleMapsUrl(v.latitude, v.longitude, v.locationAddress);
              return (
                <div
                  key={v.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/40 p-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-hills-text">{v.companyName}</p>
                    <p className="text-xs text-hills-secondary">
                      {v.fullName} · {v.phone} {v.email ? `· ${v.email}` : ''}
                    </p>
                    <p className="text-xs text-hills-muted">
                      Base rate: {formatPaise(v.ratePerLitreMinor)} / litre
                    </p>
                    {v.locationAddress ? (
                      <p className="flex items-start gap-1.5 pt-0.5 text-xs text-hills-secondary">
                        <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                        <span className="break-words">{v.locationAddress}</span>
                      </p>
                    ) : null}
                    {mapsUrl ? (
                      <div className="pt-0.5">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-hills-green hover:underline"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          Check on Map
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    ) : null}
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 self-end sm:self-start">
                    <div
                      role="group"
                      aria-label={`Status for ${v.companyName}`}
                      className="inline-flex rounded-lg border border-hills-border bg-white p-0.5"
                    >
                      <button
                        type="button"
                        disabled={togglingVendorId === v.id}
                        aria-pressed={v.isActive}
                        onClick={() => void handleSetVendorStatus(v, true)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                          v.isActive
                            ? 'bg-hills-green text-white shadow-sm'
                            : 'text-hills-secondary hover:bg-hills-green-soft hover:text-hills-green'
                        }`}
                      >
                        Active
                      </button>
                      <button
                        type="button"
                        disabled={togglingVendorId === v.id}
                        aria-pressed={!v.isActive}
                        onClick={() => void handleSetVendorStatus(v, false)}
                        className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                          !v.isActive
                            ? 'bg-stone-600 text-white shadow-sm'
                            : 'text-hills-secondary hover:bg-amber-50 hover:text-amber-900'
                        }`}
                      >
                        Inactive
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditVendor(v)}
                      aria-label={`Edit ${v.companyName}`}
                      title="Edit vendor"
                      className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Photo Preview Modal */}
      {photoUrl ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-hills-text/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-lg w-full rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-hills-text">{photoTitle}</p>
              <button
                type="button"
                onClick={() => {
                  URL.revokeObjectURL(photoUrl);
                  setPhotoUrl(null);
                }}
                className="rounded-lg border border-hills-border px-2.5 py-1 text-xs font-medium"
              >
                Close
              </button>
            </div>
            <img
              src={photoUrl}
              alt={photoTitle}
              className="max-h-[70vh] w-full rounded-xl object-contain bg-hills-canvas"
            />
          </div>
        </div>
      ) : null}

      {/* Add / Edit Vendor Drawer */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingVendor(null);
        }}
        title={editingVendor ? 'Edit Milk Vendor' : 'Add Milk Vendor'}
        subtitle="Vendors sign in on the Vendor Panel (/vendor) to import daily pouches and track 0-0 sheets"
      >
        <form onSubmit={handleSaveVendor} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="v-company" className="block text-sm font-medium">
              Dairy / Vendor Company Name *
            </label>
            <input
              id="v-company"
              name="vendor-company-name"
              type="text"
              autoComplete="off"
              required
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              placeholder="Organic HILLS Dairy Farm"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="v-name" className="block text-sm font-medium">
              Contact Person Name *
            </label>
            <input
              id="v-name"
              name="vendor-contact-name"
              type="text"
              autoComplete="off"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ramesh Patel"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="v-phone" className="block text-sm font-medium">
                Phone *
              </label>
              <input
                id="v-phone"
                name="vendor-mobile-number"
                type="tel"
                autoComplete="off"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="v-email" className="block text-sm font-medium">
                Email (optional)
              </label>
              <input
                id="v-email"
                name="vendor-contact-email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="v-rate" className="block text-sm font-medium">
              Wholesale Rate per Litre (₹)
            </label>
            <input
              id="v-rate"
              type="number"
              min="0"
              step="0.5"
              value={rateRs}
              onChange={(e) => setRateRs(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          {/* Vendor / Dairy Location Section */}
          <div className="rounded-xl border border-hills-border bg-hills-canvas/50 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-hills-green" />
                <span className="text-sm font-semibold text-hills-text">
                  Vendor / Dairy Location
                </span>
              </div>
              <button
                type="button"
                onClick={handlePinGps}
                disabled={pinningGps}
                className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1 text-xs font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-60"
              >
                <MapPin className="h-3.5 w-3.5 text-hills-green" />
                {pinningGps ? 'Detecting...' : 'Pin Current GPS'}
              </button>
            </div>
            <div>
              <label htmlFor="v-location-address" className="block text-xs font-medium text-hills-secondary">
                Dairy / Farm Address (optional)
              </label>
              <input
                id="v-location-address"
                type="text"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                placeholder="Plot 12, SG Highway Dairy Hub, Ahmedabad"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="v-lat" className="block text-xs font-medium text-hills-secondary">
                  Latitude (optional)
                </label>
                <input
                  id="v-lat"
                  type="number"
                  step="any"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="23.0225"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-lng" className="block text-xs font-medium text-hills-secondary">
                  Longitude (optional)
                </label>
                <input
                  id="v-lng"
                  type="number"
                  step="any"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="72.5714"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>
            {(() => {
              const previewLat = latitude.trim() ? Number(latitude.trim()) : null;
              const previewLng = longitude.trim() ? Number(longitude.trim()) : null;
              const previewUrl = buildGoogleMapsUrl(
                previewLat !== null && !Number.isNaN(previewLat) ? previewLat : null,
                previewLng !== null && !Number.isNaN(previewLng) ? previewLng : null,
                locationAddress,
              );
              return previewUrl ? (
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-hills-green hover:underline"
                >
                  <MapPin className="h-3.5 w-3.5" />
                  Check Location on Map
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : (
                <p className="text-xs text-hills-muted">
                  Enter an address or pin GPS coordinates to enable one-click map verification.
                </p>
              );
            })()}
          </div>

          <div>
            <label htmlFor="v-pass" className="block text-sm font-medium">
              {editingVendor
                ? 'New Portal Password (optional, min 8 chars)'
                : 'Portal Password * (min 8 chars)'}
            </label>
            <div className="relative mt-1">
              <input
                id="v-pass"
                name="vendor-portal-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required={!editingVendor}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editingVendor ? 'Leave blank to keep current password' : ''}
                className="w-full rounded-xl border border-hills-border py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {editingVendor ? (
            <label className="flex items-center gap-2.5 rounded-xl border border-hills-border bg-hills-canvas/40 px-3 py-2.5 text-sm font-medium text-hills-text">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green focus:ring-hills-green"
              />
              Active Vendor Account (can sign in to Vendor Panel)
            </label>
          ) : null}

          <button
            type="submit"
            disabled={savingVendor}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {savingVendor
              ? 'Saving...'
              : editingVendor
                ? 'Save Vendor Changes'
                : 'Create Vendor Account'}
          </button>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
