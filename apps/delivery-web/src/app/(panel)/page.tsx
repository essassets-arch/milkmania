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
import {
  deliveryApi,
  type AssignedRouteZone,
  type DeliveryRouteResponse,
  type DeliveryStop,
  type RouteExtraOrder,
  type UnscheduledRouteCustomer,
} from '@/lib/delivery-api';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge, orderTone } from '@/components/ui/StatusBadge';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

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

  const stops = useMemo<IndexedStop[]>(
    () => (route?.deliveries ?? []).map((stop, idx) => ({ ...stop, stopNumber: idx + 1 })),
    [route?.deliveries],
  );
  const assignedZones = route?.assignedZones ?? [];
  const unscheduledCustomers = route?.unscheduledCustomers ?? [];
  const extraOrders = route?.extraOrders ?? [];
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
        const mapsUrl =
          s.latitude !== null && s.longitude !== null
            ? `https://www.google.com/maps/dir/?api=1&destination=${s.latitude},${s.longitude}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                [s.addressLine, s.pincode].filter(Boolean).join(', ') || s.fullName,
              )}`;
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
            ) : (
              <button
                type="button"
                disabled={busyStopId === s.customerId}
                onClick={() => void handleMarkDelivered(s)}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-3 py-1.5 text-xs font-bold text-white hover:bg-hills-green-hover disabled:opacity-50"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                {busyStopId === s.customerId ? 'Saving...' : 'Mark Delivered'}
              </button>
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

  const extraOrderColumns: TableColumn<RouteExtraOrder>[] = [
    {
      key: 'orderNumber',
      header: 'Order #',
      sortValue: (o) => o.orderNumber,
      render: (o) => <span className="font-bold text-hills-text">#{o.orderNumber}</span>,
    },
    {
      key: 'customerName',
      header: 'Customer',
      sortValue: (o) => o.customerName,
      render: (o) => <span className="font-semibold text-hills-text">{o.customerName}</span>,
    },
    {
      key: 'items',
      header: 'Items',
      sortValue: (o) => o.itemsSummary,
      render: (o) => <span className="text-xs text-hills-secondary">{o.itemsSummary}</span>,
    },
    {
      key: 'address',
      header: 'Delivery Address',
      sortValue: (o) => o.deliveryAddress,
      render: (o) => (
        <span className="text-xs text-hills-secondary">
          {o.deliveryAddress || 'Address not provided'}
        </span>
      ),
    },
    {
      key: 'payment',
      header: 'Payment',
      sortValue: (o) => o.paymentMethodLabel,
      render: (o) => <span className="text-xs text-hills-secondary">{o.paymentMethodLabel}</span>,
    },
    {
      key: 'status',
      header: 'Status',
      sortValue: (o) => o.statusLabel,
      render: (o) => <StatusBadge label={o.statusLabel} tone={orderTone(o.status)} />,
    },
    {
      key: 'total',
      header: 'Total',
      align: 'right',
      sortValue: (o) => o.totalAmountMinor,
      render: (o) => (
        <span className="font-extrabold tabular-nums text-hills-brown">
          {o.totalAmountFormatted}
        </span>
      ),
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
        const mapsUrl =
          c.latitude !== null && c.longitude !== null
            ? `https://www.google.com/maps/dir/?api=1&destination=${c.latitude},${c.longitude}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                [c.addressLine, c.pincode].filter(Boolean).join(', ') || c.fullName,
              )}`;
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
    <div className="space-y-6">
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
            <RefreshCw
              className={`h-3.5 w-3.5 text-hills-green ${loading ? 'animate-spin' : ''}`}
            />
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
        <ErrorBanner message={error} onRetry={() => void loadRoute(date)} />
      ) : null}

      {/* Leakage Report Form */}
      {leakOpen ? (
        <form
          onSubmit={handleLeakageSubmit}
          className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/70 p-4"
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
                max={
                  remainingLeakablePouches !== null && remainingLeakablePouches > 0
                    ? remainingLeakablePouches
                    : 100
                }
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

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Active Stops</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-hills-text">
            {route?.activeCustomerCount ?? 0}
          </p>
          {totalAssignedCustomers > (route?.activeCustomerCount ?? 0) ? (
            <p className="mt-0.5 text-[11px] text-hills-muted">
              of {totalAssignedCustomers} assigned
            </p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Delivered</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-hills-green">
            {route?.deliveredCustomersCount ?? 0} / {route?.activeCustomerCount ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Total Pouches</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-hills-brown">
            {route?.totalPouches ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-hills-border bg-white p-4 shadow-sm">
          <p className="text-[11px] font-semibold uppercase text-hills-muted">Total Milk</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums text-hills-green">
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

      {/* Daily Delivery Stops Table */}
      <section className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-hills-text">
              Scheduled Milk Deliveries ({filteredStops.length})
            </h2>
            <p className="text-xs text-hills-secondary">
              Customer phone numbers are kept private. Use Google Maps navigation and mark each stop delivered.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-hills-muted" />
              <input
                type="text"
                value={stopSearch}
                onChange={(e) => setStopSearch(e.target.value)}
                placeholder="Search name, address, or area..."
                aria-label="Search stops by name, address, or area"
                className="rounded-xl border border-hills-border bg-white py-1.5 pl-8 pr-3 text-xs text-hills-text focus:border-hills-green focus:outline-none sm:w-56"
              />
            </div>
            <div className="inline-flex rounded-xl border border-hills-border bg-white p-0.5 text-xs">
              {(['ALL', 'PENDING', 'DELIVERED'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStopStatusFilter(tab)}
                  className={`rounded-lg px-2.5 py-1 font-semibold transition ${
                    stopStatusFilter === tab
                      ? 'bg-hills-green text-white'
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
          <TableSkeleton rows={5} cols={7} />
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
          />
        )}
      </section>

      {/* Submitted Leakage Claims Table */}
      {!loading && dayLeakageClaims.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-700" />
              <h2 className="text-base font-bold text-hills-text">
                Submitted Leakage Proofs ({dayLeakageClaims.length})
              </h2>
            </div>
          </div>
          <DataTable<DayLeakageRow>
            columns={leakageColumns}
            rows={dayLeakageClaims}
            rowKey={(c) => c.id}
            clientPagination
            defaultPageSize={10}
          />
        </section>
      ) : null}

      {/* Active Farm Store Orders on Route Table */}
      {!loading && extraOrders.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-hills-green" />
            <h2 className="text-base font-bold text-hills-text">
              Active Farm Store Orders on Your Route ({extraOrders.length})
            </h2>
          </div>
          <DataTable<RouteExtraOrder>
            columns={extraOrderColumns}
            rows={extraOrders}
            rowKey={(o) => o.id}
            clientPagination
            defaultPageSize={10}
          />
        </section>
      ) : null}

      {/* Assigned Delivery Areas Table */}
      {!loading && route ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-hills-green" />
              <h2 className="text-base font-bold text-hills-text">
                My Assigned Delivery Areas ({assignedZones.length})
              </h2>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-white border border-hills-border px-2.5 py-1 text-xs font-semibold text-hills-secondary">
              <Users className="h-3.5 w-3.5 text-hills-green" />
              {totalAssignedCustomers}{' '}
              {totalAssignedCustomers === 1 ? 'assigned customer' : 'assigned customers'}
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
            />
          )}
        </section>
      ) : null}

      {/* Assigned Route Customers with No Milk Scheduled Today Table */}
      {!loading && unscheduledCustomers.length > 0 ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-hills-brown" />
              <h2 className="text-base font-bold text-hills-text">
                Assigned Route Customers — No Milk Today ({unscheduledCustomers.length})
              </h2>
            </div>
            <span className="text-xs text-hills-muted">
              On leave, skipped for {date}, or awaiting daily milk plan
            </span>
          </div>
          <DataTable<UnscheduledRouteCustomer>
            columns={unscheduledColumns}
            rows={unscheduledCustomers}
            rowKey={(c) => c.customerId}
            clientPagination
            defaultPageSize={10}
          />
        </section>
      ) : null}
    </div>
  );
}
