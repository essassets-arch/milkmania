'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Phone,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Users,
} from 'lucide-react';
import {
  formatInrFromMinor,
  getTodayIst,
  getTomorrowIst,
  rupeesToPaise,
} from '@milkmania/shared';
import { ApiClientError } from '@/lib/api-client';
import { deliveryApi, type DeliveryRouteResponse, type DeliveryStop } from '@/lib/delivery-api';

function formatLitres(ml: number): string {
  if (ml <= 0) return '0 L';
  const l = ml / 1000;
  return Number.isInteger(l) ? `${l} L` : `${l.toFixed(1)} L`;
}

const DIRECT_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 4.5 * 1024 * 1024;

async function prepareLeakagePhoto(file: File): Promise<File> {
  if (DIRECT_IMAGE_MIMES.has(file.type) && file.size <= MAX_UPLOAD_BYTES) {
    return file;
  }

  return new Promise<File>((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round((img.width || 1) * scale));
      const height = Math.max(1, Math.round((img.height || 1) * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Please upload a JPG, PNG, or WebP photo under 5 MB.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Could not process that photo. Please upload a JPG, PNG, or WebP image.'));
            return;
          }
          if (blob.size > 5 * 1024 * 1024) {
            reject(new Error('Photo is still larger than 5 MB. Please take a closer photo.'));
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, '') || 'leakage-proof';
          resolve(new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' }));
        },
        'image/jpeg',
        0.84,
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unsupported photo format. Please upload a JPG, PNG, or WebP image.'));
    };
    img.src = objectUrl;
  });
}

function formatLeakageStatus(status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'): {
  label: string;
  cls: string;
} {
  if (status === 'APPROVED') {
    return {
      label: 'Approved',
      cls: 'border-emerald-200 bg-hills-green-soft text-hills-green',
    };
  }
  if (status === 'REJECTED') {
    return {
      label: 'Not approved',
      cls: 'border-red-200 bg-red-50 text-hills-danger',
    };
  }
  return {
    label: 'Waiting for check',
    cls: 'border-amber-200 bg-amber-50 text-amber-800',
  };
}

export default function TodayRoutePage() {
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);
  const [date, setDate] = useState(() => getTodayIst());
  const [route, setRoute] = useState<DeliveryRouteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyStopId, setBusyStopId] = useState<string | null>(null);
  const [codByCustomer, setCodByCustomer] = useState<Record<string, string>>({});

  // Leakage report form
  const [leakOpen, setLeakOpen] = useState(false);
  const [leakPouches, setLeakPouches] = useState('1');
  const [leakNotes, setLeakNotes] = useState('');
  const [leakPhoto, setLeakPhoto] = useState<File | null>(null);
  const [leakPhotoPreview, setLeakPhotoPreview] = useState<string | null>(null);
  const [submittingLeak, setSubmittingLeak] = useState(false);

  useEffect(() => {
    if (!leakPhoto) {
      setLeakPhotoPreview(null);
      return;
    }
    const url = URL.createObjectURL(leakPhoto);
    setLeakPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [leakPhoto]);

  const loadRoute = useCallback(async (targetDate: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await deliveryApi.getRouteByDate(targetDate);
      setRoute(res);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load your delivery route right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRoute(date);
  }, [date, loadRoute]);

  const handleMarkDelivered = async (stop: DeliveryStop) => {
    if (busyStopId) return;
    setBusyStopId(stop.customerId);
    setNotice(null);
    setError(null);

    let deliveryLatitude: number | undefined;
    let deliveryLongitude: number | undefined;
    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      try {
        const pos = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: false,
            timeout: 3000,
          });
        });
        deliveryLatitude = Number(pos.coords.latitude.toFixed(6));
        deliveryLongitude = Number(pos.coords.longitude.toFixed(6));
      } catch {
        // Proceed without GPS if browser permission is declined
      }
    }

    let codCollectedMinor: number | undefined;
    const rawCod = (codByCustomer[stop.customerId] ?? '').trim();
    if (rawCod) {
      try {
        const parsed = rupeesToPaise(rawCod);
        if (parsed < 0) {
          setError('Cash collected cannot be negative.');
          setBusyStopId(null);
          return;
        }
        if (parsed > 0) {
          codCollectedMinor = parsed;
        }
      } catch {
        setError('Please enter a valid rupee amount for COD cash collected.');
        setBusyStopId(null);
        return;
      }
    }

    try {
      const res = await deliveryApi.markDelivered({
        customerId: stop.customerId,
        date,
        codCollectedMinor,
        deliveryLatitude,
        deliveryLongitude,
      });
      setCodByCustomer((prev) => {
        const next = { ...prev };
        delete next[stop.customerId];
        return next;
      });
      setNotice(
        res.tooFarWarning
          ? `Marked ${stop.fullName} as delivered${codCollectedMinor ? ` with ${formatInrFromMinor(codCollectedMinor)} COD cash` : ''} (note: recorded outside usual pin range).`
          : `Marked ${stop.fullName} as delivered${codCollectedMinor ? ` with ${formatInrFromMinor(codCollectedMinor)} COD cash` : ''}!`,
      );
      await loadRoute(date);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not mark delivery right now.',
      );
    } finally {
      setBusyStopId(null);
    }
  };

  const handleLeakageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingLeak) return;
    const wasted = Number.parseInt(leakPouches, 10);
    if (!Number.isInteger(wasted) || wasted <= 0) {
      setError('Please enter a valid number of leaked pouches.');
      return;
    }
    if (!leakPhoto) {
      setError('Please capture or upload a photo of the leaked pouch.');
      return;
    }

    setSubmittingLeak(true);
    setError(null);
    setNotice(null);
    try {
      const preparedPhoto = await prepareLeakagePhoto(leakPhoto);
      await deliveryApi.submitLeakageClaim({
        date,
        wastedPouches: wasted,
        photo: preparedPhoto,
        notes: leakNotes.trim() || undefined,
      });
      setNotice('Leakage proof submitted for verification.');
      setLeakOpen(false);
      setLeakPouches('1');
      setLeakNotes('');
      setLeakPhoto(null);
      await loadRoute(date);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.userMessage
          : err instanceof Error
            ? err.message
            : 'Could not submit leakage claim.',
      );
    } finally {
      setSubmittingLeak(false);
    }
  };

  const stops = route?.deliveries ?? [];
  const assignedZones = route?.assignedZones ?? [];
  const unscheduledCustomers = route?.unscheduledCustomers ?? [];
  const extraOrders = route?.extraOrders ?? [];
  const dayLeakageClaims = route?.leakageClaims ?? route?.allocation?.leakageClaims ?? [];
  const existingReportedPouches = dayLeakageClaims
    .filter((c) => c.status !== 'REJECTED')
    .reduce((sum, c) => sum + c.wastedPouches, 0);
  const remainingLeakablePouches =
    route?.allocation && route.allocation.allocatedPouches > 0
      ? Math.max(0, route.allocation.allocatedPouches - existingReportedPouches)
      : null;
  const totalAssignedCustomers =
    route?.assignedCustomersCount ?? stops.length + unscheduledCustomers.length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-hills-text sm:text-2xl">
            Daily Delivery Route
          </h1>
          <p className="mt-0.5 text-xs text-hills-secondary sm:text-sm">
            Confirm each doorstep delivery, navigate with Google Maps, or submit leakage photo proof
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Quick route date"
            className="inline-flex rounded-xl border border-hills-border bg-white p-0.5"
          >
            <button
              type="button"
              onClick={() => setDate(todayIst)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                date === todayIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setDate(tomorrowIst)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                date === tomorrowIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              Tomorrow
            </button>
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-label="Route date"
            className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold sm:text-sm"
          />
          <button
            type="button"
            onClick={() => setLeakOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
          >
            <Camera className="h-3.5 w-3.5" />
            Report Leakage
          </button>
          <button
            type="button"
            onClick={() => void loadRoute(date)}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-4 py-2.5 text-xs font-semibold text-hills-green">
          {notice}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-semibold text-hills-danger">
          {error}
        </div>
      ) : null}

      {/* Leakage Report Form */}
      {leakOpen ? (
        <form
          onSubmit={handleLeakageSubmit}
          className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              <span>Submit Pouch Leakage Proof ({date})</span>
            </div>
            {route?.allocation ? (
              <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Dispatched: {route.allocation.allocatedPouches} pouches · Reported:{' '}
                {existingReportedPouches}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-amber-900">
                No vendor dispatch logged yet — proof will link automatically once dispatched
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="leak-qty" className="block text-xs font-semibold text-hills-text">
                Leaked Pouches Count *
              </label>
              <input
                id="leak-qty"
                type="number"
                min={1}
                max={remainingLeakablePouches !== null && remainingLeakablePouches > 0 ? remainingLeakablePouches : 100}
                required
                value={leakPouches}
                onChange={(e) => setLeakPouches(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="leak-photo" className="block text-xs font-semibold text-hills-text">
                Camera / Photo Proof (JPG, PNG, WebP) *
              </label>
              <input
                id="leak-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp,image/*"
                capture="environment"
                required
                onChange={(e) => setLeakPhoto(e.target.files?.[0] ?? null)}
                className="mt-1 block w-full text-xs text-hills-secondary file:mr-2 file:rounded-lg file:border-0 file:bg-amber-200 file:px-3 file:py-1.5 file:text-xs font-semibold file:text-amber-950"
              />
            </div>
          </div>
          {leakPhotoPreview ? (
            <div className="overflow-hidden rounded-xl border border-amber-200 bg-white p-1.5 max-w-[200px]">
              <img
                src={leakPhotoPreview}
                alt="Selected leakage photo preview"
                className="max-h-32 w-full rounded-lg object-cover"
              />
            </div>
          ) : null}
          <input
            type="text"
            value={leakNotes}
            onChange={(e) => setLeakNotes(e.target.value)}
            placeholder="Optional note (e.g. burst during loading)"
            className="w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setLeakOpen(false)}
              className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingLeak}
              className="rounded-xl bg-amber-700 px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {submittingLeak ? 'Uploading...' : 'Submit Leakage Claim'}
            </button>
          </div>
        </form>
      ) : null}

      {/* Submitted Leakage Claims Strip */}
      {!loading && dayLeakageClaims.length > 0 ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50/50 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-1.5 text-sm font-bold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              Leakage Proof Submitted ({date})
            </h2>
            <span className="text-xs font-semibold text-amber-900">
              {dayLeakageClaims.length}{' '}
              {dayLeakageClaims.length === 1 ? 'claim' : 'claims'}
            </span>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            {dayLeakageClaims.map((claim) => {
              const badge = formatLeakageStatus(claim.status);
              return (
                <div
                  key={claim.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-amber-200/80 bg-white px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-hills-text">
                      {claim.wastedPouches}{' '}
                      {claim.wastedPouches === 1 ? 'leaked pouch' : 'leaked pouches'}
                    </p>
                    {claim.notes ? (
                      <p className="truncate text-hills-secondary">{claim.notes}</p>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badge.cls}`}
                  >
                    {badge.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      {/* Assigned Delivery Areas / Routes Banner */}
      {!loading && route ? (
        <section className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-hills-green" />
              <h2 className="text-sm font-bold text-hills-text">
                My Assigned Delivery Areas ({assignedZones.length})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-hills-canvas px-2.5 py-0.5 text-xs font-semibold text-hills-secondary">
              <Users className="h-3.5 w-3.5 text-hills-green" />
              {totalAssignedCustomers}{' '}
              {totalAssignedCustomers === 1 ? 'assigned customer' : 'assigned customers'}
            </span>
          </div>

          {assignedZones.length === 0 ? (
            <p className="text-xs text-hills-muted">
              No delivery area polygon is linked to your account yet. Contact Super Admin to assign
              your delivery area.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {assignedZones.map((zone) => (
                <div
                  key={zone.id}
                  className="flex flex-wrap items-center gap-2 rounded-xl border border-hills-border bg-hills-canvas/60 px-3 py-2 text-xs"
                >
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: zone.color || '#0E7A3E' }}
                  />
                  <span className="font-bold text-hills-text">{zone.name}</span>
                  {zone.isCoverZone ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      Cover Area
                    </span>
                  ) : null}
                  {zone.pincodes.length > 0 ? (
                    <span className="text-[11px] font-medium text-hills-green tabular-nums">
                      Pincodes: {zone.pincodes.map((p) => p.pincode).join(', ')}
                    </span>
                  ) : null}
                  <span className="text-[11px] text-hills-muted">
                    · {zone.customerCount}{' '}
                    {zone.customerCount === 1 ? 'customer' : 'customers'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Active Stops</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-hills-text">
            {route?.activeCustomerCount ?? 0}
          </p>
          {totalAssignedCustomers > (route?.activeCustomerCount ?? 0) ? (
            <p className="mt-0.5 text-[11px] text-hills-muted">
              of {totalAssignedCustomers} assigned
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Delivered</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-hills-green">
            {route?.deliveredCustomersCount ?? 0} / {route?.activeCustomerCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Total Pouches</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-hills-brown">
            {route?.totalPouches ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Total Milk</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums text-hills-green">
            {formatLitres(route?.totalLitresMl ?? 0)}
          </p>
        </div>
      </div>

      {/* Pouch Load Summary */}
      {route && route.totalsByPouch.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-hills-border bg-white px-4 py-3 text-xs">
          <span className="font-bold text-hills-text">Load Summary:</span>
          {route.totalsByPouch.map((p) => (
            <span
              key={p.milkPouchId}
              className="rounded-full bg-hills-green-soft px-3 py-1 font-semibold text-hills-green"
            >
              {p.name}: {p.totalQuantity} pcs ({formatLitres(p.totalVolumeMl)})
            </span>
          ))}
        </div>
      ) : null}

      {/* Today's Leakage Claims Status */}
      {route?.allocation && route.allocation.leakageClaims.length > 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 space-y-2">
          <p className="text-xs font-bold text-amber-950">
            Submitted Leakage Claims ({route.allocation.leakageClaims.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {route.allocation.leakageClaims.map((claim) => {
              const statusLabel =
                claim.status === 'APPROVED'
                  ? 'Approved'
                  : claim.status === 'REJECTED'
                    ? 'Rejected'
                    : 'Pending Review';
              const toneCls =
                claim.status === 'APPROVED'
                  ? 'bg-hills-green-soft text-hills-green'
                  : claim.status === 'REJECTED'
                    ? 'bg-red-100 text-hills-danger'
                    : 'bg-amber-100 text-amber-900';
              return (
                <div
                  key={claim.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-amber-200/80 bg-white px-3 py-1.5 text-xs"
                >
                  <span className="font-semibold text-hills-text">
                    {claim.wastedPouches} {claim.wastedPouches === 1 ? 'pouch' : 'pouches'}
                  </span>
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${toneCls}`}>
                    {statusLabel}
                  </span>
                  {claim.notes ? (
                    <span className="text-hills-muted">· {claim.notes}</span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* Stops List */}
      {loading ? (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-2xl bg-hills-subtle" />
          <div className="h-28 animate-pulse rounded-2xl bg-hills-subtle" />
        </div>
      ) : stops.length === 0 ? (
        <div className="rounded-2xl border border-hills-border bg-white p-8 text-center space-y-1.5">
          <p className="text-sm font-semibold text-hills-text">
            No scheduled milk deliveries on your route for {date}.
          </p>
          <p className="text-xs text-hills-muted">
            {totalAssignedCustomers > 0
              ? `You have ${totalAssignedCustomers} assigned ${totalAssignedCustomers === 1 ? 'customer' : 'customers'} listed below, but none have milk pouches scheduled for this date yet.`
              : assignedZones.length > 0
                ? 'Your delivery areas are active above. Approved customers in these areas with a daily milk plan will appear here automatically.'
                : 'Once Super Admin assigns a delivery area and customers with milk plans, your daily stops will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {stops.map((stop, idx) => {
            const isDelivered = stop.deliveryStatus === 'DELIVERED';
            const mapsUrl =
              stop.latitude !== null && stop.longitude !== null
                ? `https://www.google.com/maps/dir/?api=1&destination=${stop.latitude},${stop.longitude}`
                : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                    [stop.addressLine, stop.pincode].filter(Boolean).join(', ') || stop.fullName,
                  )}`;
            return (
              <article
                key={stop.customerId}
                className={`rounded-2xl border p-4 shadow-sm transition ${
                  isDelivered
                    ? 'border-emerald-200 bg-hills-green-soft/30'
                    : 'border-hills-border bg-white'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-hills-canvas text-xs font-bold text-hills-brown">
                        {idx + 1}
                      </span>
                      <h2 className="text-base font-bold text-hills-text">{stop.fullName}</h2>
                      {stop.zone ? (
                        <span className="rounded-full bg-hills-canvas px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
                          {stop.zone.name}
                        </span>
                      ) : null}
                      {stop.isSubstituteStop ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          Cover Stop
                        </span>
                      ) : null}
                      {stop.source === 'OVERRIDE' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                          <Sparkles className="h-3 w-3" />
                          {(stop.deltaLitresMl ?? 0) > 0
                            ? `Extra Milk (+${formatLitres(stop.deltaLitresMl ?? 0)})`
                            : 'Custom Qty'}
                          {(stop.baselineLitresMl ?? 0) > 0
                            ? ` · usual ${formatLitres(stop.baselineLitresMl ?? 0)}`
                            : ''}
                        </span>
                      ) : null}
                    </div>
                    <p className="flex items-start gap-1.5 text-xs text-hills-secondary">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                      <span>
                        {stop.addressLine?.trim() || 'Address not added yet'}
                        {stop.landmark ? ` (${stop.landmark})` : ''}
                        {stop.pincode ? ` · ${stop.pincode}` : ''}
                      </span>
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <a
                      href={`tel:${stop.phone}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      <Phone className="h-3.5 w-3.5 text-hills-green" />
                      Call
                    </a>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      <Navigation className="h-3.5 w-3.5 text-blue-600" />
                      Maps
                    </a>
                  </div>
                </div>

                {/* Pouches & Mark Delivered */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-hills-border/70 pt-3">
                  <div className="flex flex-wrap gap-1.5">
                    {stop.items.map((item) => (
                      <span
                        key={item.milkPouchId}
                        className="rounded-lg border border-hills-border bg-hills-canvas px-2.5 py-1 text-xs font-semibold text-hills-text"
                      >
                        {item.quantity} × {item.pouchName} ({formatInrFromMinor(item.lineAmountMinor)})
                      </span>
                    ))}
                  </div>

                  {isDelivered ? (
                    <span className="inline-flex items-center gap-1 rounded-xl bg-hills-green-soft px-3 py-1.5 text-xs font-bold text-hills-green">
                      <CheckCircle2 className="h-4 w-4" />
                      Delivered
                    </span>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas/60 px-2.5 py-1.5 text-xs text-hills-secondary">
                        <span className="font-semibold">COD ₹</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          placeholder="0"
                          aria-label={`Cash collected from ${stop.fullName}`}
                          value={codByCustomer[stop.customerId] ?? ''}
                          onChange={(e) =>
                            setCodByCustomer((prev) => ({
                              ...prev,
                              [stop.customerId]: e.target.value,
                            }))
                          }
                          className="w-20 bg-transparent text-right text-xs font-semibold text-hills-text focus:outline-none"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busyStopId === stop.customerId}
                        onClick={() => void handleMarkDelivered(stop)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4" />
                        {busyStopId === stop.customerId ? 'Saving...' : 'Mark Delivered'}
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Extra Store Orders on Route */}
      {!loading && extraOrders.length > 0 ? (
        <section className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-hills-green" />
            <h2 className="text-sm font-bold text-hills-text">
              Active Farm Store Orders on Your Route ({extraOrders.length})
            </h2>
          </div>
          <div className="space-y-2.5">
            {extraOrders.map((ord) => (
              <div
                key={ord.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/50 p-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-hills-text">#{ord.orderNumber}</span>
                    <span className="font-semibold text-hills-text">{ord.customerName}</span>
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                      {ord.statusLabel}
                    </span>
                  </div>
                  <p className="text-hills-secondary">{ord.itemsSummary}</p>
                  <p className="text-[11px] text-hills-muted">
                    {ord.deliveryAddress || 'Address not provided'} · {ord.paymentMethodLabel} ·{' '}
                    <strong className="text-hills-brown">{ord.totalAmountFormatted}</strong>
                  </p>
                </div>
                <a
                  href={`tel:${ord.customerPhone}`}
                  className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  <Phone className="h-3.5 w-3.5 text-hills-green" />
                  Call
                </a>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Assigned Route Customers with No Milk Scheduled Today / On Leave */}
      {!loading && unscheduledCustomers.length > 0 ? (
        <section className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-hills-brown" />
              <h2 className="text-sm font-bold text-hills-text">
                Assigned Route Customers — No Milk Today ({unscheduledCustomers.length})
              </h2>
            </div>
            <span className="text-[11px] text-hills-muted">
              On leave, skipped for {date}, or awaiting daily milk plan
            </span>
          </div>

          <div className="space-y-2.5">
            {unscheduledCustomers.map((cust) => {
              const mapsUrl =
                cust.latitude !== null && cust.longitude !== null
                  ? `https://www.google.com/maps/dir/?api=1&destination=${cust.latitude},${cust.longitude}`
                  : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                      [cust.addressLine, cust.pincode].filter(Boolean).join(', ') || cust.fullName,
                    )}`;
              const badgeCls =
                cust.reason === 'ON_LEAVE'
                  ? 'bg-amber-100 text-amber-900'
                  : cust.reason === 'ZERO_OVERRIDE'
                    ? 'bg-hills-subtle text-hills-secondary'
                    : 'bg-blue-50 text-blue-800';
              return (
                <div
                  key={cust.customerId}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-hills-border bg-hills-canvas/40 p-3.5"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-hills-text">{cust.fullName}</p>
                      {cust.zone ? (
                        <span className="rounded-full bg-white border border-hills-border px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
                          {cust.zone.name}
                        </span>
                      ) : null}
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${badgeCls}`}>
                        {cust.reasonLabel}
                      </span>
                    </div>
                    <p className="flex items-start gap-1.5 text-xs text-hills-secondary">
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                      <span>
                        {cust.addressLine?.trim() || 'Address not added yet'}
                        {cust.landmark ? ` (${cust.landmark})` : ''}
                        {cust.pincode ? ` · ${cust.pincode}` : ''}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <a
                      href={`tel:${cust.phone}`}
                      className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      <Phone className="h-3.5 w-3.5 text-hills-green" />
                      Call
                    </a>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                    >
                      <Navigation className="h-3.5 w-3.5 text-blue-600" />
                      Maps
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
    </div>
  );
}
