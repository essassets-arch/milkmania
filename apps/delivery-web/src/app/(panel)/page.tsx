'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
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
import {
  deliveryApi,
  type AssignedRouteZone,
  type DeliveryRouteResponse,
  type DeliveryStop,
  type UnscheduledRouteCustomer,
} from '@/lib/delivery-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { useAuthority } from '@/lib/use-authority';

function formatLitres(ml: number): string {
  if (ml <= 0) return '0 L';
  const l = ml / 1000;
  return Number.isInteger(l) ? `${l} L` : `${l.toFixed(1)} L`;
}

function formatIstTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(dt);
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
            reject(
              new Error(
                'Could not process that photo. Please upload a JPG, PNG, or WebP image.',
              ),
            );
            return;
          }
          if (blob.size > 5 * 1024 * 1024) {
            reject(
              new Error('Photo is still larger than 5 MB. Please take a closer photo.'),
            );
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
      reject(
        new Error('Unsupported photo format. Please upload a JPG, PNG, or WebP image.'),
      );
    };
    img.src = objectUrl;
  });
}

type IndexedStop = DeliveryStop & { stopNumber: number };
type DayLeakageRow = NonNullable<DeliveryRouteResponse['leakageClaims']>[number];

function leakageStatusBadge(status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED') {
  if (status === 'APPROVED') return { label: 'Approved', tone: 'green' as const };
  if (status === 'REJECTED') return { label: 'Not approved', tone: 'red' as const };
  return { label: 'Waiting for check', tone: 'amber' as const };
}

function getMapsUrl(
  lat: number | null,
  lng: number | null,
  addressLine: string,
  pincode: string | null | undefined,
  fallbackName: string,
): string {
  if (lat !== null && lng !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [addressLine, pincode].filter(Boolean).join(', ') || fallbackName,
  )}`;
}

export default function TodayRoutePage() {
  const { canEdit, canWrite, syncIfAuthorityError } = useAuthority();
  const canMarkDelivered = canEdit('delivery_route');
  const canReportLeakage = canWrite('delivery_route');
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => getTomorrowIst(), []);
  const [date, setDate] = useState(() => getTodayIst());
  const [route, setRoute] = useState<DeliveryRouteResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyStopId, setBusyStopId] = useState<string | null>(null);
  const [codByCustomer, setCodByCustomer] = useState<Record<string, string>>({});
  const [stopSearch, setStopSearch] = useState('');
  const [stopStatusFilter, setStopStatusFilter] = useState<'ALL' | 'PENDING' | 'DELIVERED'>(
    'ALL',
  );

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
        setError('Please enter a valid rupee amount for cash collected.');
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
          ? `Marked ${stop.fullName} as delivered${codCollectedMinor ? ` with ${formatInrFromMinor(codCollectedMinor)} cash collected` : ''} (note: recorded outside usual pin range).`
          : `Marked ${stop.fullName} as delivered${codCollectedMinor ? ` with ${formatInrFromMinor(codCollectedMinor)} cash collected` : ''}!`,
      );
      await loadRoute(date);
    } catch (err) {
      syncIfAuthorityError(err);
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
      syncIfAuthorityError(err);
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

  const stops = useMemo<IndexedStop[]>(
    () => (route?.deliveries ?? []).map((stop, idx) => ({ ...stop, stopNumber: idx + 1 })),
    [route?.deliveries],
  );
  const assignedZones = route?.assignedZones ?? [];
  const unscheduledCustomers = route?.unscheduledCustomers ?? [];
  const dayLeakageClaims: DayLeakageRow[] =
    route?.leakageClaims ?? route?.allocation?.leakageClaims ?? [];
  const existingReportedPouches = dayLeakageClaims
    .filter((c) => c.status !== 'REJECTED')
    .reduce((sum, c) => sum + c.wastedPouches, 0);
  const remainingLeakablePouches =
    route?.allocation && route.allocation.allocatedPouches > 0
      ? Math.max(0, route.allocation.allocatedPouches - existingReportedPouches)
      : null;
  const totalAssignedCustomers =
    route?.assignedCustomersCount ?? stops.length + unscheduledCustomers.length;

  const filteredStops = useMemo(() => {
    const q = stopSearch.trim().toLowerCase();
    return stops.filter((stop) => {
      if (stopStatusFilter === 'DELIVERED' && stop.deliveryStatus !== 'DELIVERED') {
        return false;
      }
      if (stopStatusFilter === 'PENDING' && stop.deliveryStatus === 'DELIVERED') {
        return false;
      }
      if (!q) return true;
      return (
        stop.fullName.toLowerCase().includes(q) ||
        stop.addressLine.toLowerCase().includes(q) ||
        (stop.landmark ?? '').toLowerCase().includes(q) ||
        (stop.pincode ?? '').toLowerCase().includes(q) ||
        (stop.zone?.name ?? '').toLowerCase().includes(q) ||
        (stop.societyGroup?.name ?? '').toLowerCase().includes(q)
      );
    });
  }, [stops, stopSearch, stopStatusFilter]);

  const stopColumns: TableColumn<IndexedStop>[] = [
    {
      key: 'stopNumber',
      header: '#',
      sortValue: (s) => s.stopNumber,
      render: (s) => (
        <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-hills-canvas text-xs font-bold tabular-nums text-hills-brown">
          {s.stopNumber}
        </span>
      ),
    },
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (s) => s.fullName,
      render: (s) => (
        <div className="space-y-1">
          <p className="font-bold text-hills-text">{s.fullName}</p>
          <div className="flex flex-wrap items-center gap-1">
            {s.societyGroup ? (
              <span className="rounded-full bg-hills-subtle px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
                {s.societyGroup.name}
              </span>
            ) : null}
            {s.isSubstituteStop ? (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                Cover Stop
              </span>
            ) : null}
            {s.source === 'OVERRIDE' ? (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                <Sparkles className="h-2.5 w-2.5" />
                {(s.deltaLitresMl ?? 0) > 0
                  ? `Extra +${formatLitres(s.deltaLitresMl ?? 0)}`
                  : 'Custom Qty'}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      key: 'address',
      header: 'Address & Area',
      sortValue: (s) => s.zone?.name ?? s.addressLine,
      render: (s) => (
        <div className="max-w-xs space-y-0.5 text-xs">
          <p className="text-hills-text">
            {s.addressLine?.trim() || 'Address not added yet'}
            {s.landmark ? ` (${s.landmark})` : ''}
          </p>
          <p className="text-hills-muted">
            {s.zone?.name ?? 'No area'}
            {s.pincode ? ` · ${s.pincode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'pouches',
      header: 'Milk Pouches',
      sortValue: (s) => s.totalLitresMl,
      render: (s) => (
        <div className="space-y-1">
          <div className="flex flex-wrap gap-1">
            {s.items.map((item) => (
              <span
                key={item.milkPouchId}
                className="rounded-md border border-hills-border bg-hills-canvas px-2 py-0.5 text-xs font-semibold text-hills-text"
              >
                {item.quantity} × {item.pouchName}
              </span>
            ))}
          </div>
          <p className="text-[11px] font-medium tabular-nums text-hills-secondary">
            {s.totalPouches} {s.totalPouches === 1 ? 'pouch' : 'pouches'} ·{' '}
            {formatLitres(s.totalLitresMl)}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (s) => (s.deliveryStatus === 'DELIVERED' ? 1 : 0),
      render: (s) =>
        s.deliveryStatus === 'DELIVERED' ? (
          <StatusBadge label="Delivered" tone="green" />
        ) : (
          <StatusBadge label="Pending" tone="amber" />
        ),
    },
    {
      key: 'cod',
      header: 'Cash Collected (₹)',
      align: 'right',
      render: (s) =>
        s.deliveryStatus === 'DELIVERED' ? (
          <span className="text-xs text-hills-muted">—</span>
        ) : (
          <label
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-hills-canvas/60 px-2 py-1 text-xs text-hills-secondary"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="font-semibold">₹</span>
            <input
              type="number"
              min="0"
              step="0.01"
              inputMode="decimal"
              placeholder="0"
              aria-label={`Cash collected from ${s.fullName}`}
              value={codByCustomer[s.customerId] ?? ''}
              onChange={(e) =>
                setCodByCustomer((prev) => ({
                  ...prev,
                  [s.customerId]: e.target.value,
                }))
              }
              className="w-16 bg-transparent text-right text-xs font-semibold tabular-nums text-hills-text focus:outline-none"
            />
          </label>
        ),
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (s) => {
        const isDelivered = s.deliveryStatus === 'DELIVERED';
        const mapsUrl = getMapsUrl(s.latitude, s.longitude, s.addressLine, s.pincode, s.fullName);
        return (
          <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
            <a
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
            >
              <Navigation className="h-3.5 w-3.5 text-blue-600" />
              Maps
            </a>
            {isDelivered ? (
              <span className="inline-flex items-center gap-1 rounded-lg bg-hills-green-soft px-2.5 py-1.5 text-xs font-bold text-hills-green">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Done
              </span>
            ) : canMarkDelivered ? (
              <button
                type="button"
                disabled={busyStopId === s.customerId}
                onClick={() => void handleMarkDelivered(s)}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {busyStopId === s.customerId ? 'Saving...' : 'Mark Delivered'}
              </button>
            ) : (
              <span className="inline-flex items-center rounded-lg border border-hills-border bg-hills-subtle px-2.5 py-1.5 text-xs font-medium text-hills-muted">
                View only
              </span>
            )}
          </div>
        );
      },
    },
  ];

  const zoneColumns: TableColumn<AssignedRouteZone>[] = [
    {
      key: 'name',
      header: 'Delivery Area',
      sortValue: (z) => z.name,
      render: (z) => (
        <div className="flex items-center gap-2">
          <span
            className="h-3 w-3 shrink-0 rounded-full border border-white shadow"
            style={{ backgroundColor: z.color || '#0E7A3E' }}
          />
          <span className="font-semibold text-hills-text">{z.name}</span>
        </div>
      ),
    },
    {
      key: 'type',
      header: 'Route Type',
      sortValue: (z) => (z.isCoverZone ? 'Cover' : 'Primary'),
      render: (z) => (
        <StatusBadge
          label={z.isCoverZone ? 'Cover Area' : 'Primary Area'}
          tone={z.isCoverZone ? 'amber' : 'green'}
        />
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
      key: 'customerCount',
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

  const leakageColumns: TableColumn<DayLeakageRow>[] = [
    {
      key: 'pouches',
      header: 'Leaked Pouches',
      sortValue: (c) => c.wastedPouches,
      render: (c) => (
        <span className="font-bold tabular-nums text-hills-text">
          {c.wastedPouches} {c.wastedPouches === 1 ? 'pouch' : 'pouches'}
        </span>
      ),
    },
    {
      key: 'notes',
      header: 'Notes',
      sortValue: (c) => c.notes ?? '',
      render: (c) => (
        <span className="text-xs text-hills-secondary">{c.notes || '—'}</span>
      ),
    },
    {
      key: 'capturedAt',
      header: 'Submitted At',
      sortValue: (c) => c.capturedAt,
      render: (c) => (
        <span className="text-xs tabular-nums text-hills-secondary">
          {formatIstTime(c.capturedAt)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      align: 'right',
      sortValue: (c) => c.status,
      render: (c) => {
        const badge = leakageStatusBadge(c.status);
        return <StatusBadge label={badge.label} tone={badge.tone} />;
      },
    },
  ];

  const unscheduledColumns: TableColumn<UnscheduledRouteCustomer>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortValue: (c) => c.fullName,
      render: (c) => <span className="font-bold text-hills-text">{c.fullName}</span>,
    },
    {
      key: 'address',
      header: 'Address & Area',
      sortValue: (c) => c.zone?.name ?? c.addressLine,
      render: (c) => (
        <div className="space-y-0.5 text-xs">
          <p className="text-hills-text">
            {c.addressLine?.trim() || 'Address not added yet'}
            {c.landmark ? ` (${c.landmark})` : ''}
          </p>
          <p className="text-hills-muted">
            {c.zone?.name ?? 'No area'}
            {c.pincode ? ` · ${c.pincode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'reason',
      header: 'Reason',
      sortValue: (c) => c.reasonLabel,
      render: (c) => (
        <StatusBadge
          label={c.reasonLabel}
          tone={
            c.reason === 'ON_LEAVE'
              ? 'amber'
              : c.reason === 'ZERO_OVERRIDE'
                ? 'neutral'
                : 'blue'
          }
        />
      ),
    },
    {
      key: 'maps',
      header: 'Navigation',
      align: 'right',
      render: (c) => {
        const mapsUrl = getMapsUrl(c.latitude, c.longitude, c.addressLine, c.pincode, c.fullName);
        return (
          <a
            href={mapsUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
          >
            <Navigation className="h-3.5 w-3.5 text-blue-600" />
            Maps
          </a>
        );
      },
    },
  ];

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header & Mobile-Friendly Route Controls */}
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div className="hidden md:block">
          <h1 className="text-2xl font-bold text-hills-text">Daily Delivery Route</h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Confirm each doorstep delivery, navigate with Google Maps, or submit leakage photo proof
          </p>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
          {/* Date Switcher Row */}
          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Quick route date"
              className="grid flex-1 grid-cols-2 rounded-xl border border-hills-border bg-white p-0.5 sm:inline-flex sm:flex-none"
            >
              <button
                type="button"
                onClick={() => setDate(todayIst)}
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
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
                className={`min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-bold transition sm:min-h-0 ${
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
              className="min-h-[42px] rounded-xl border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold sm:min-h-0 sm:px-3 sm:text-sm"
            />
          </div>

          {/* Action Buttons Row */}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
            {canReportLeakage ? (
              <button
                type="button"
                onClick={() => setLeakOpen((v) => !v)}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 active:scale-[0.98] sm:min-h-0 sm:py-1.5"
              >
                <Camera className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
                Report Leakage
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void loadRoute(date)}
              disabled={loading}
              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-bold text-hills-text hover:bg-hills-subtle active:scale-[0.98] sm:min-h-0 sm:py-1.5"
            >
              <RefreshCw
                className={`h-4 w-4 text-hills-green sm:h-3.5 sm:w-3.5 ${loading ? 'animate-spin' : ''}`}
              />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {notice ? (
        <div className="rounded-xl border border-emerald-200 bg-hills-green-soft px-4 py-3 text-xs font-semibold text-hills-green">
          {notice}
        </div>
      ) : null}
      {error ? (
        <ErrorBanner message={error} onRetry={() => void loadRoute(date)} />
      ) : null}

      {/* Leakage Report Form */}
      {leakOpen && canReportLeakage ? (
        <form
          onSubmit={handleLeakageSubmit}
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold text-amber-950">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              <span>Submit Pouch Leakage Proof ({date})</span>
            </div>
            {route?.allocation ? (
              <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                Dispatched: {route.allocation.allocatedPouches} · Reported:{' '}
                {existingReportedPouches}
              </span>
            ) : (
              <span className="text-[11px] font-medium text-amber-900">
                Will link automatically once vendor logs dispatch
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
                max={
                  remainingLeakablePouches !== null && remainingLeakablePouches > 0
                    ? remainingLeakablePouches
                    : 100
                }
                required
                value={leakPouches}
                onChange={(e) => setLeakPouches(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2.5 text-base sm:py-2 sm:text-sm"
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
                className="mt-1 block w-full text-xs text-hills-secondary file:mr-2 file:rounded-lg file:border-0 file:bg-amber-200 file:px-3 file:py-2 file:text-xs font-semibold file:text-amber-950"
              />
            </div>
          </div>
          {leakPhotoPreview ? (
            <div className="max-w-[200px] overflow-hidden rounded-xl border border-amber-200 bg-white p-1.5">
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
            className="w-full rounded-xl border border-hills-border bg-white px-3 py-2.5 text-base sm:py-2 sm:text-sm"
          />
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button
              type="button"
              onClick={() => setLeakOpen(false)}
              className="min-h-[42px] rounded-xl border border-hills-border bg-white px-3 py-2 text-xs font-semibold sm:min-h-0 sm:py-1.5"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingLeak}
              className="min-h-[42px] rounded-xl bg-amber-700 px-4 py-2 text-xs font-bold text-white hover:bg-amber-800 disabled:opacity-50 sm:min-h-0 sm:py-1.5"
            >
              {submittingLeak ? 'Uploading...' : 'Submit Claim'}
            </button>
          </div>
        </form>
      ) : null}

      {/* KPI Strip — Compact 2x2 on Mobile, 4-col on Desktop */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-muted sm:text-[11px]">
            Active Stops
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-text sm:mt-1 sm:text-2xl">
            {route?.activeCustomerCount ?? 0}
          </p>
          {totalAssignedCustomers > (route?.activeCustomerCount ?? 0) ? (
            <p className="text-[10px] text-hills-muted sm:text-[11px]">
              of {totalAssignedCustomers} assigned
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-muted sm:text-[11px]">
            Delivered
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-green sm:mt-1 sm:text-2xl">
            {route?.deliveredCustomersCount ?? 0} / {route?.activeCustomerCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-muted sm:text-[11px]">
            Total Pouches
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-brown sm:mt-1 sm:text-2xl">
            {route?.totalPouches ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm sm:p-4">
          <p className="text-[10px] font-bold uppercase tracking-wide text-hills-muted sm:text-[11px]">
            Total Milk
          </p>
          <p className="mt-0.5 text-xl font-black tabular-nums text-hills-green sm:mt-1 sm:text-2xl">
            {formatLitres(route?.totalLitresMl ?? 0)}
          </p>
        </div>
      </div>

      {/* Pouch Load Summary — Horizontally Swipeable on Mobile */}
      {route && route.totalsByPouch.length > 0 ? (
        <div className="no-scrollbar flex items-center gap-2 overflow-x-auto rounded-2xl border border-hills-border bg-white px-3.5 py-2.5 text-xs shadow-sm sm:flex-wrap sm:px-4 sm:py-3">
          <span className="shrink-0 font-bold text-hills-text">Load:</span>
          {route.totalsByPouch.map((p) => (
            <span
              key={p.milkPouchId}
              className="shrink-0 rounded-full bg-hills-green-soft px-3 py-1 font-semibold text-hills-green"
            >
              {p.name}: {p.totalQuantity} pcs ({formatLitres(p.totalVolumeMl)})
            </span>
          ))}
        </div>
      ) : null}

      {/* Daily Delivery Stops — Native Mobile Cards + Desktop Table */}
      <section className="space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-base font-bold text-hills-text">
              Scheduled Milk Deliveries ({filteredStops.length})
            </h2>
            <p className="text-xs text-hills-secondary">
              Customer phone numbers are kept private. Use Maps navigation and mark each stop delivered.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative flex-1 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
              <input
                type="text"
                value={stopSearch}
                onChange={(e) => setStopSearch(e.target.value)}
                placeholder="Search name, address, or area..."
                aria-label="Search stops by name, address, or area"
                className="min-h-[42px] w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-3 text-base text-hills-text focus:border-hills-green focus:outline-none sm:min-h-0 sm:w-56 sm:py-1.5 sm:text-xs"
              />
            </div>
            <div className="grid grid-cols-3 rounded-xl border border-hills-border bg-white p-0.5 text-xs sm:inline-flex">
              {(['ALL', 'PENDING', 'DELIVERED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStopStatusFilter(tab)}
                  className={`min-h-[38px] rounded-lg px-3 py-1.5 font-bold transition sm:min-h-0 sm:px-2.5 sm:py-1 ${
                    stopStatusFilter === tab
                      ? 'bg-hills-green text-white shadow-sm'
                      : 'text-hills-secondary hover:bg-hills-subtle'
                  }`}
                >
                  {tab === 'ALL' ? 'All' : tab === 'PENDING' ? 'Pending' : 'Delivered'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {loading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : filteredStops.length === 0 ? (
          <EmptyState
            title={
              stops.length === 0
                ? `No scheduled milk deliveries for ${date}`
                : 'No matching delivery stops'
            }
            description={
              stops.length === 0
                ? totalAssignedCustomers > 0
                  ? `You have ${totalAssignedCustomers} assigned ${totalAssignedCustomers === 1 ? 'customer' : 'customers'} listed below, but none have milk pouches scheduled for this date yet.`
                  : 'Once delivery areas and customers with daily milk plans are assigned, your stops will appear here.'
                : 'Try clearing the search box or switching status filter.'
            }
            actionLabel={stops.length > 0 ? 'Reset Filters' : undefined}
            onAction={
              stops.length > 0
                ? () => {
                    setStopSearch('');
                    setStopStatusFilter('ALL');
                  }
                : undefined
            }
          />
        ) : (
          <DataTable<IndexedStop>
            columns={stopColumns}
            rows={filteredStops}
            rowKey={(s) => s.customerId}
            clientPagination
            defaultPageSize={25}
            renderMobileCard={(s) => {
              const isDelivered = s.deliveryStatus === 'DELIVERED';
              const mapsUrl = getMapsUrl(
                s.latitude,
                s.longitude,
                s.addressLine,
                s.pincode,
                s.fullName,
              );
              return (
                <article
                  className={`space-y-3 rounded-2xl border p-4 shadow-sm transition ${
                    isDelivered
                      ? 'border-emerald-200 bg-hills-green-soft/35'
                      : 'border-hills-border bg-white'
                  }`}
                >
                  {/* Top Row: Stop # + Name + Status */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-hills-canvas text-xs font-extrabold tabular-nums text-hills-brown">
                        {s.stopNumber}
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate text-[15px] font-extrabold text-hills-text">
                          {s.fullName}
                        </h3>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          {s.zone ? (
                            <span className="rounded-full bg-hills-canvas px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
                              {s.zone.name}
                            </span>
                          ) : null}
                          {s.societyGroup ? (
                            <span className="rounded-full bg-hills-subtle px-2 py-0.5 text-[10px] font-semibold text-hills-secondary">
                              {s.societyGroup.name}
                            </span>
                          ) : null}
                          {s.isSubstituteStop ? (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Cover Stop
                            </span>
                          ) : null}
                          {s.source === 'OVERRIDE' ? (
                            <span className="inline-flex items-center gap-0.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                              <Sparkles className="h-2.5 w-2.5" />
                              {(s.deltaLitresMl ?? 0) > 0
                                ? `Extra +${formatLitres(s.deltaLitresMl ?? 0)}`
                                : 'Custom Qty'}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </div>
                    {isDelivered ? (
                      <StatusBadge label="Delivered" tone="green" />
                    ) : (
                      <StatusBadge label="Pending" tone="amber" />
                    )}
                  </div>

                  {/* Address */}
                  <div className="flex items-start gap-2 rounded-xl bg-hills-canvas/60 px-3 py-2 text-xs text-hills-secondary">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                    <p className="leading-snug">
                      {s.addressLine?.trim() || 'Address not added yet'}
                      {s.landmark ? ` (${s.landmark})` : ''}
                      {s.pincode ? ` · ${s.pincode}` : ''}
                    </p>
                  </div>

                  {/* Pouches */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap gap-1.5">
                      {s.items.map((item) => (
                        <span
                          key={item.milkPouchId}
                          className="rounded-lg border border-hills-border bg-white px-2.5 py-1 text-xs font-bold text-hills-text"
                        >
                          {item.quantity} × {item.pouchName}
                        </span>
                      ))}
                    </div>
                    <span className="text-xs font-bold tabular-nums text-hills-green">
                      {formatLitres(s.totalLitresMl)}
                    </span>
                  </div>

                  {/* Cash input + Big Thumb Actions */}
                  {isDelivered ? (
                    <div className="flex items-center gap-2 border-t border-emerald-200/70 pt-3">
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 text-xs font-bold text-hills-text active:scale-[0.98]"
                      >
                        <Navigation className="h-4 w-4 text-blue-600" />
                        Open Maps
                      </a>
                      <span className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-hills-green-soft px-3 text-xs font-extrabold text-hills-green">
                        <CheckCircle2 className="h-4 w-4" />
                        Delivered
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-2.5 border-t border-hills-border/80 pt-3">
                      {canMarkDelivered ? (
                        <label className="flex items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/60 px-3 py-2 text-xs text-hills-secondary">
                          <span className="font-semibold">Cash Collected (Optional)</span>
                          <span className="inline-flex items-center gap-1">
                            <span className="font-bold text-hills-text">₹</span>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              inputMode="decimal"
                              placeholder="0"
                              aria-label={`Cash collected from ${s.fullName}`}
                              value={codByCustomer[s.customerId] ?? ''}
                              onChange={(e) =>
                                setCodByCustomer((prev) => ({
                                  ...prev,
                                  [s.customerId]: e.target.value,
                                }))
                              }
                              className="w-24 rounded-lg border border-hills-border bg-white px-2 py-1 text-right text-base font-bold tabular-nums text-hills-text focus:border-hills-green focus:outline-none"
                            />
                          </span>
                        </label>
                      ) : null}
                      <div className="grid grid-cols-5 gap-2">
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className={`${canMarkDelivered ? 'col-span-2' : 'col-span-5'} inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 text-xs font-bold text-hills-text active:scale-[0.98]`}
                        >
                          <Navigation className="h-4 w-4 text-blue-600" />
                          Maps
                        </a>
                        {canMarkDelivered ? (
                          <button
                            type="button"
                            disabled={busyStopId === s.customerId}
                            onClick={() => void handleMarkDelivered(s)}
                            className="col-span-3 inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-hills-green px-4 text-xs font-extrabold text-white shadow-sm active:scale-[0.98] disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {busyStopId === s.customerId ? 'Saving...' : 'Mark Delivered'}
                          </button>
                        ) : null}
                      </div>
                    </div>
                  )}
                </article>
              );
            }}
          />
        )}
      </section>

      {/* Submitted Leakage Claims */}
      {!loading && dayLeakageClaims.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-700" />
            <h2 className="text-base font-bold text-hills-text">
              Submitted Leakage Proofs ({dayLeakageClaims.length})
            </h2>
          </div>
          <DataTable<DayLeakageRow>
            columns={leakageColumns}
            rows={dayLeakageClaims}
            rowKey={(c) => c.id}
            clientPagination
            defaultPageSize={10}
            renderMobileCard={(c) => {
              const badge = leakageStatusBadge(c.status);
              return (
                <div className="space-y-1.5 rounded-2xl border border-amber-200 bg-white p-3.5 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-extrabold tabular-nums text-hills-text">
                      {c.wastedPouches} {c.wastedPouches === 1 ? 'leaked pouch' : 'leaked pouches'}
                    </span>
                    <StatusBadge label={badge.label} tone={badge.tone} />
                  </div>
                  {c.notes ? (
                    <p className="text-xs text-hills-secondary">{c.notes}</p>
                  ) : null}
                  <p className="text-[11px] tabular-nums text-hills-muted">
                    Submitted: {formatIstTime(c.capturedAt)}
                  </p>
                </div>
              );
            }}
          />
        </section>
      ) : null}

      {/* Assigned Delivery Areas */}
      {!loading && route ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">
                My Assigned Areas ({assignedZones.length})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full border border-hills-border bg-white px-2.5 py-1 text-xs font-semibold text-hills-secondary">
              <Users className="h-3.5 w-3.5 text-hills-green" />
              {totalAssignedCustomers}{' '}
              {totalAssignedCustomers === 1 ? 'customer' : 'customers'}
            </span>
          </div>
          {assignedZones.length === 0 ? (
            <EmptyState
              title="No delivery areas linked yet"
              description="Contact Super Admin or Vendor Manager to assign your delivery area."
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
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-3 w-3 shrink-0 rounded-full border border-white shadow"
                        style={{ backgroundColor: z.color || '#0E7A3E' }}
                      />
                      <p className="truncate text-sm font-bold text-hills-text">{z.name}</p>
                    </div>
                    <StatusBadge
                      label={z.isCoverZone ? 'Cover' : 'Primary'}
                      tone={z.isCoverZone ? 'amber' : 'green'}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap gap-1">
                      {z.pincodes.length > 0 ? (
                        z.pincodes.map((p) => (
                          <span
                            key={p.pincode}
                            className="rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-emerald-800"
                          >
                            {p.pincode}
                          </span>
                        ))
                      ) : (
                        <span className="text-hills-muted">No pincodes</span>
                      )}
                    </div>
                    <span className="font-semibold tabular-nums text-hills-secondary">
                      {z.customerCount} {z.customerCount === 1 ? 'customer' : 'customers'}
                    </span>
                  </div>
                </div>
              )}
            />
          )}
        </section>
      ) : null}

      {/* Assigned Route Customers with No Milk Scheduled Today */}
      {!loading && unscheduledCustomers.length > 0 ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-hills-brown" />
              <h2 className="text-base font-bold text-hills-text">
                No Milk Today ({unscheduledCustomers.length})
              </h2>
            </div>
            <span className="text-xs text-hills-muted">
              On leave, skipped, or awaiting milk plan
            </span>
          </div>
          <DataTable<UnscheduledRouteCustomer>
            columns={unscheduledColumns}
            rows={unscheduledCustomers}
            rowKey={(c) => c.customerId}
            clientPagination
            defaultPageSize={10}
            renderMobileCard={(c) => {
              const mapsUrl = getMapsUrl(
                c.latitude,
                c.longitude,
                c.addressLine,
                c.pincode,
                c.fullName,
              );
              return (
                <div className="space-y-2.5 rounded-2xl border border-hills-border bg-white p-3.5 shadow-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-hills-text">{c.fullName}</p>
                      {c.zone ? (
                        <p className="text-[11px] text-hills-muted">{c.zone.name}</p>
                      ) : null}
                    </div>
                    <StatusBadge
                      label={c.reasonLabel}
                      tone={
                        c.reason === 'ON_LEAVE'
                          ? 'amber'
                          : c.reason === 'ZERO_OVERRIDE'
                            ? 'neutral'
                            : 'blue'
                      }
                    />
                  </div>
                  <p className="flex items-start gap-1.5 text-xs text-hills-secondary">
                    <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                    <span>
                      {c.addressLine?.trim() || 'Address not added yet'}
                      {c.landmark ? ` (${c.landmark})` : ''}
                      {c.pincode ? ` · ${c.pincode}` : ''}
                    </span>
                  </p>
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl border border-hills-border bg-hills-canvas/60 text-xs font-bold text-hills-text active:scale-[0.98]"
                  >
                    <Navigation className="h-3.5 w-3.5 text-blue-600" />
                    Open in Google Maps
                  </a>
                </div>
              );
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
