'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Crosshair,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Store,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import {
  GeoJsonPolygonSchema,
  type GeoJsonPolygon,
} from '@milkmania/shared';
import { deliveryBoysApi, vendorOpsApi, zonesApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { pluralize } from '@/lib/copy';
import type {
  DeliveryBoyDto,
  DeliveryZoneDto,
  DetectedPincodeDto,
  PlaceSearchResultDto,
  TestPointResultDto,
  VendorProfileDto,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';
import { ZoneMapWrapper } from '@/components/zones/ZoneMapWrapper';

const ZONE_COLOR_PRESETS = [
  '#0E7A3E',
  '#4A3525',
  '#C88A2B',
  '#1D4ED8',
  '#0F766E',
  '#9333EA',
];

const DEFAULT_CITY_SUGGESTIONS = [
  'Ahmedabad',
  'Gandhinagar',
  'Surat',
  'Vadodara',
  'Rajkot',
  'Bhavnagar',
  'Jamnagar',
  'Pune',
  'Mumbai',
  'Jaipur',
  'Indore',
];

export default function ZonesPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateZone = canWrite('admin_zones');
  const canEditZone = canEdit('admin_zones');
  const canDeleteZone = canDelete('admin_zones');

  const [zones, setZones] = useState<DeliveryZoneDto[]>([]);
  const [vendors, setVendors] = useState<VendorProfileDto[]>([]);
  const [deliveryBoys, setDeliveryBoys] = useState<DeliveryBoyDto[]>([]);
  const [cityListFilter, setCityListFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [assignedVendorId, setAssignedVendorId] = useState('');
  const [assignedDeliveryBoyId, setAssignedDeliveryBoyId] = useState('');
  const [name, setName] = useState('');
  const [color, setColor] = useState('#0E7A3E');
  const [priority, setPriority] = useState('1');
  const [isActive, setIsActive] = useState(true);
  const [draftPolygon, setDraftPolygon] = useState<GeoJsonPolygon | null>(null);
  const [polygonError, setPolygonError] = useState('');
  const [drawTrigger, setDrawTrigger] = useState(0);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  // Auto-detected & manually attached pincodes for this zone
  const [attachedPincodes, setAttachedPincodes] = useState<DetectedPincodeDto[]>([]);
  const [detectingPincodes, setDetectingPincodes] = useState(false);
  const [manualPincode, setManualPincode] = useState('');
  const [manualPincodeError, setManualPincodeError] = useState('');
  const detectSeqRef = useRef(0);

  // City / Locality Map Search
  const [placeQuery, setPlaceQuery] = useState('');
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [placeResults, setPlaceResults] = useState<PlaceSearchResultDto[]>([]);
  const [placeSearched, setPlaceSearched] = useState(false);
  const [focusLocation, setFocusLocation] = useState<{
    lat: number;
    lng: number;
    boundingBox?: [number, number, number, number];
    seq: number;
  } | null>(null);

  // Test Location Pin state
  const [testPinMode, setTestPinMode] = useState(false);
  const [testLat, setTestLat] = useState('18.525');
  const [testLng, setTestLng] = useState('73.855');
  const [testPin, setTestPin] = useState<{ lat: number; lng: number } | null>(
    null,
  );
  const [testingPoint, setTestingPoint] = useState(false);
  const [testResult, setTestResult] = useState<TestPointResultDto | null>(null);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<DeliveryZoneDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [zonesRes, boysRes, vendorsRes] = await Promise.all([
        zonesApi.list({ limit: 100, sortBy: 'priority', sortOrder: 'desc' }, signal),
        deliveryBoysApi.list({ isActive: 'true', limit: 100 }, signal),
        vendorOpsApi.listVendors(signal).catch(() => ({ items: [] })),
      ]);
      setZones(zonesRes.items);
      setDeliveryBoys(boysRes.items);
      setVendors((vendorsRes.items ?? []).filter((v) => v.isActive));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setErrorMsg(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not load delivery areas right now.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadData(controller.signal);
    return () => controller.abort();
  }, [loadData]);

  const runDetectPincodes = useCallback(async (polygon: GeoJsonPolygon, replaceExisting = false) => {
    const seq = ++detectSeqRef.current;
    setDetectingPincodes(true);
    try {
      const res = await zonesApi.detectPincodes(polygon);
      if (seq !== detectSeqRef.current) return;
      const found = res.detected ?? [];
      const firstDetectedCity = found.find((item) => item.city?.trim())?.city?.trim();
      if (firstDetectedCity) {
        setCity((prev) => (prev.trim() ? prev : firstDetectedCity));
      }
      setAttachedPincodes((prev) => {
        const map = new Map<string, DetectedPincodeDto>();
        if (!replaceExisting) {
          for (const item of prev) {
            map.set(item.pincode, item);
          }
        }
        for (const item of found) {
          if (!map.has(item.pincode)) {
            map.set(item.pincode, item);
          }
        }
        return Array.from(map.values()).sort((a, b) =>
          a.pincode.localeCompare(b.pincode),
        );
      });
    } catch {
      // Non-fatal: admin can still add pincodes manually
    } finally {
      if (seq === detectSeqRef.current) {
        setDetectingPincodes(false);
      }
    }
  }, []);

  const handlePolygonChange = useCallback(
    (poly: GeoJsonPolygon | null) => {
      setDraftPolygon(poly);
      if (poly) {
        void runDetectPincodes(poly, false);
      }
    },
    [runDetectPincodes],
  );

  const handleAddManualPincode = () => {
    const clean = manualPincode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setManualPincodeError('Enter a valid 6-digit Indian pincode.');
      return;
    }
    setManualPincodeError('');
    setAttachedPincodes((prev) => {
      if (prev.some((p) => p.pincode === clean)) return prev;
      return [...prev, { pincode: clean, city: city.trim() || null, areaName: null }].sort(
        (a, b) => a.pincode.localeCompare(b.pincode),
      );
    });
    setManualPincode('');
  };

  const handleRemovePincode = (code: string) => {
    setAttachedPincodes((prev) => prev.filter((p) => p.pincode !== code));
  };

  const startNewZone = () => {
    setSelectedZoneId(null);
    setCity('');
    setAssignedVendorId('');
    setAssignedDeliveryBoyId('');
    setName('');
    setColor('#0E7A3E');
    setPriority('1');
    setIsActive(true);
    setDraftPolygon(null);
    setAttachedPincodes([]);
    setManualPincode('');
    setManualPincodeError('');
    setPolygonError('');
    setTestPinMode(false);
    setDrawTrigger((n) => n + 1);
  };

  const selectZone = (zone: DeliveryZoneDto) => {
    setSelectedZoneId(zone.id);
    setCity(zone.city ?? zone.pincodes?.find((p) => p.city)?.city ?? '');
    setAssignedVendorId(zone.assignedVendorId ?? '');
    setAssignedDeliveryBoyId(zone.assignedDeliveryBoyId ?? '');
    setName(zone.name);
    setColor(zone.color);
    setPriority(String(zone.priority));
    setIsActive(zone.isActive);
    setDraftPolygon(zone.geoJsonPolygon);
    setAttachedPincodes(
      (zone.pincodes ?? []).map((p) => ({
        pincode: p.pincode,
        city: p.city,
        areaName: p.areaName,
      })),
    );
    setManualPincode('');
    setManualPincodeError('');
    setPolygonError('');
    setTestPinMode(false);
  };

  const citySuggestions = useMemo(() => {
    const set = new Set<string>(DEFAULT_CITY_SUGGESTIONS);
    for (const z of zones) {
      if (z.city?.trim()) set.add(z.city.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [zones]);

  const savedCities = useMemo(() => {
    const set = new Set<string>();
    for (const z of zones) {
      if (z.city?.trim()) set.add(z.city.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [zones]);

  const filteredZones = useMemo(() => {
    if (!cityListFilter) return zones;
    return zones.filter(
      (z) => (z.city ?? '').trim().toLowerCase() === cityListFilter.toLowerCase(),
    );
  }, [zones, cityListFilter]);

  const handleSaveZone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      showToast('Please enter an area name with at least 2 characters.', 'error');
      return;
    }

    if (polygonError) {
      showToast(polygonError, 'error');
      return;
    }

    if (!draftPolygon) {
      showToast(
        'Please draw the delivery area boundary on the map first.',
        'error',
      );
      return;
    }

    const parsedPoly = GeoJsonPolygonSchema.safeParse(draftPolygon);
    if (!parsedPoly.success) {
      const msg =
        parsedPoly.error.issues[0]?.message ??
        'Please draw a valid closed delivery boundary.';
      setPolygonError(msg);
      showToast(msg, 'error');
      return;
    }

    const parsedPriority = Number.parseInt(priority, 10);
    if (
      !Number.isInteger(parsedPriority) ||
      parsedPriority < 0 ||
      parsedPriority > 1000
    ) {
      showToast('Priority must be a whole number from 0 to 1000.', 'error');
      return;
    }

    const trimmedCity = city.trim() || null;
    savingRef.current = true;
    setSaving(true);
    try {
      if (selectedZoneId) {
        const updated = await zonesApi.update(selectedZoneId, {
          city: trimmedCity,
          name: trimmedName,
          color,
          priority: parsedPriority,
          isActive,
          assignedVendorId: assignedVendorId || null,
          assignedDeliveryBoyId: assignedDeliveryBoyId || null,
          geoJsonPolygon: parsedPoly.data,
          pincodes: attachedPincodes,
        });
        showToast(`Updated delivery area "${updated.name}".`);
        setSelectedZoneId(updated.id);
        setCity(updated.city ?? '');
        setAssignedVendorId(updated.assignedVendorId ?? '');
        setAttachedPincodes(
          (updated.pincodes ?? []).map((p) => ({
            pincode: p.pincode,
            city: p.city,
            areaName: p.areaName,
          })),
        );
      } else {
        const created = await zonesApi.create({
          city: trimmedCity,
          name: trimmedName,
          color,
          priority: parsedPriority,
          isActive,
          assignedVendorId: assignedVendorId || null,
          assignedDeliveryBoyId: assignedDeliveryBoyId || null,
          geoJsonPolygon: parsedPoly.data,
          pincodes: attachedPincodes,
        });
        showToast(`Saved new delivery area "${created.name}".`);
        setSelectedZoneId(created.id);
        setCity(created.city ?? '');
        setAssignedVendorId(created.assignedVendorId ?? '');
        setAttachedPincodes(
          (created.pincodes ?? []).map((p) => ({
            pincode: p.pincode,
            city: p.city,
            areaName: p.areaName,
          })),
        );
      }
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save this delivery area.',
        'error',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDeleteZone = async () => {
    if (!deleteTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await zonesApi.remove(deleteTarget.id);
      showToast(`Removed delivery area "${deleteTarget.name}".`);
      if (selectedZoneId === deleteTarget.id) {
        setSelectedZoneId(null);
        setDraftPolygon(null);
        setCity('');
        setAssignedVendorId('');
        setAssignedDeliveryBoyId('');
        setName('');
      }
      setDeleteTarget(null);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not remove this delivery area.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const runTestPoint = async (latNum: number, lngNum: number) => {
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum)) {
      showToast('Please enter valid latitude and longitude numbers.', 'error');
      return;
    }
    setTestPin({ lat: latNum, lng: lngNum });
    setTestingPoint(true);
    try {
      const res = await zonesApi.testPoint(latNum, lngNum);
      setTestResult(res);
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not check that map location.',
        'error',
      );
    } finally {
      setTestingPoint(false);
    }
  };

  const handlePlaceSearch = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const q = placeQuery.trim();
    if (q.length < 2) {
      showToast('Enter at least 2 characters to search a city, locality, or pincode.', 'info');
      return;
    }
    setSearchingPlaces(true);
    setPlaceSearched(false);
    try {
      const res = await zonesApi.searchPlaces(q);
      setPlaceResults(res.items);
      setPlaceSearched(true);
      if (res.items.length === 1 && res.items[0]) {
        jumpToPlace(res.items[0]);
      }
    } catch {
      showToast('Could not search map locations right now.', 'error');
    } finally {
      setSearchingPlaces(false);
    }
  };

  const jumpToPlace = (place: PlaceSearchResultDto) => {
    setFocusLocation((prev) => ({
      lat: place.lat,
      lng: place.lng,
      boundingBox: place.boundingBox,
      seq: (prev?.seq ?? 0) + 1,
    }));
    setTestLat(String(place.lat));
    setTestLng(String(place.lng));
    setPlaceResults([]);
    setPlaceSearched(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Delivery Areas (Map)
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Draw delivery boundaries on OpenStreetMap and assign each area to a delivery partner. New customers inside an area are assigned automatically.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTestPinMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
              testPinMode
                ? 'border-hills-accent bg-amber-50 text-hills-brown'
                : 'border-hills-border bg-white text-hills-text hover:bg-hills-subtle'
            }`}
          >
            <Crosshair className="h-4 w-4" />
            {testPinMode ? 'Click map to test pin (On)' : 'Test Location Pin'}
          </button>
          {canCreateZone ? (
            <button
              type="button"
              onClick={startNewZone}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-hills-green-hover"
            >
              <Plus className="h-4 w-4" />
              Draw New Area
            </button>
          ) : null}
        </div>
      </div>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadData()} />
      ) : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Map Canvas (60%) */}
        <div className="space-y-3 lg:col-span-7">
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-3 shadow-sm space-y-2.5">
            {/* City / Locality Search Bar */}
            <div className="relative">
              <form onSubmit={handlePlaceSearch} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-hills-muted" />
                  <input
                    type="text"
                    value={placeQuery}
                    onChange={(e) => {
                      setPlaceQuery(e.target.value);
                      if (!e.target.value.trim()) {
                        setPlaceResults([]);
                        setPlaceSearched(false);
                      }
                    }}
                    id="zones-place-search"
                    name="zonePlaceSearch"
                    placeholder="Search city, locality, or pincode (e.g. Bopal, 380015)"
                    aria-label="Search city or locality on map"
                    className="w-full rounded-xl border border-hills-border bg-white py-2 pl-9 pr-8 text-xs text-hills-text focus:border-hills-green focus:outline-none sm:text-sm"
                  />
                  {placeQuery ? (
                    <button
                      type="button"
                      onClick={() => {
                        setPlaceQuery('');
                        setPlaceResults([]);
                        setPlaceSearched(false);
                      }}
                      aria-label="Clear location search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-hills-muted hover:text-hills-text"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                <button
                  type="submit"
                  disabled={searchingPlaces}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-hills-green px-3.5 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                >
                  {searchingPlaces ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  Find Area
                </button>
              </form>

              {placeResults.length > 0 ? (
                <div className="no-scrollbar absolute left-0 right-0 z-[500] mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-hills-border bg-white p-1.5 shadow-xl">
                  {placeResults.map((place, idx) => (
                    <button
                      key={`${place.lat}-${place.lng}-${idx}`}
                      type="button"
                      onClick={() => jumpToPlace(place)}
                      className="flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left text-xs text-hills-text hover:bg-hills-green-soft/60"
                    >
                      <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                      <span className="line-clamp-2">{place.label}</span>
                    </button>
                  ))}
                </div>
              ) : placeSearched && !searchingPlaces ? (
                <div className="mt-1.5 rounded-xl border border-hills-border bg-hills-canvas/70 px-3 py-2 text-xs text-hills-secondary">
                  No matching Indian city or locality found for &ldquo;{placeQuery}&rdquo;. Try a broader area name or 6-digit pincode.
                </div>
              ) : null}
            </div>

            <ZoneMapWrapper
              zones={zones}
              selectedZoneId={selectedZoneId}
              draftPolygon={draftPolygon}
              draftColor={color}
              testPin={testPin}
              testPinMode={testPinMode}
              drawTrigger={drawTrigger}
              focusLocation={focusLocation}
              onSelectZone={selectZone}
              onPolygonChange={handlePolygonChange}
              onPolygonValidationError={setPolygonError}
              onMapTestClick={(lat, lng) => {
                setTestLat(String(lat));
                setTestLng(String(lng));
                void runTestPoint(lat, lng);
              }}
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-hills-secondary">
              <span>
                Use the polygon tool on the top-left of the map (or click &ldquo;Draw New Area&rdquo;) to mark corners and double-click to finish.
              </span>
              {draftPolygon ? (
                <span className="font-medium text-hills-green">
                  Boundary ready ({Math.max((draftPolygon.coordinates[0]?.length ?? 1) - 1, 0)} corners)
                </span>
              ) : null}
            </div>
            {polygonError ? (
              <p className="mt-1 px-1 text-xs font-medium text-hills-danger">
                {polygonError}
              </p>
            ) : null}
          </div>

          {/* Test Location Pin Panel */}
          <div className="rounded-2xl border border-hills-border bg-hills-surface p-4 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
              <div className="flex-1">
                <label
                  htmlFor="test-lat"
                  className="block text-xs font-medium text-hills-secondary"
                >
                  Test Latitude
                </label>
                <input
                  id="test-lat"
                  type="number"
                  step="any"
                  value={testLat}
                  onChange={(e) => setTestLat(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hills-border bg-white px-3 py-1.5 text-sm tabular-nums focus:border-hills-green focus:outline-none"
                />
              </div>
              <div className="flex-1">
                <label
                  htmlFor="test-lng"
                  className="block text-xs font-medium text-hills-secondary"
                >
                  Test Longitude
                </label>
                <input
                  id="test-lng"
                  type="number"
                  step="any"
                  value={testLng}
                  onChange={(e) => setTestLng(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-hills-border bg-white px-3 py-1.5 text-sm tabular-nums focus:border-hills-green focus:outline-none"
                />
              </div>
              <button
                type="button"
                disabled={testingPoint}
                onClick={() =>
                  void runTestPoint(
                    Number.parseFloat(testLat),
                    Number.parseFloat(testLng),
                  )
                }
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-hills-border bg-hills-canvas px-4 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-60"
              >
                <MapPin className="h-3.5 w-3.5 text-hills-green" />
                {testingPoint ? 'Checking...' : 'Check Pin Match'}
              </button>
            </div>

            {testResult ? (
              <div className="mt-3 rounded-xl border border-hills-border bg-hills-canvas/70 px-3.5 py-2.5 text-sm">
                {testResult.matched && testResult.zone ? (
                  <div className="flex items-center gap-2 text-hills-text">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-hills-green" />
                    <span>
                      Matches area <strong>{testResult.zone.zoneName}</strong> · Assigned partner:{' '}
                      <strong>
                        {testResult.zone.assignedDeliveryBoy?.fullName ??
                          'Unassigned'}
                      </strong>
                    </span>
                  </div>
                ) : (
                  <span className="text-hills-secondary">
                    This pin is outside all active delivery areas.
                  </span>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {/* Zone Form + Saved Areas List (40%) */}
        <div className="space-y-5 lg:col-span-5">
          <form
            onSubmit={handleSaveZone}
            className="rounded-2xl border border-hills-border bg-hills-surface p-5 shadow-sm space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-hills-text">
                {selectedZoneId ? 'Edit Delivery Area' : 'New Delivery Area'}
              </h2>
              {selectedZoneId ? (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedZoneId(null);
                    setCity('');
                    setAssignedVendorId('');
                    setAssignedDeliveryBoyId('');
                    setName('');
                    setDraftPolygon(null);
                    setAttachedPincodes([]);
                    setManualPincode('');
                    setManualPincodeError('');
                  }}
                  className="text-xs font-medium text-hills-secondary hover:underline"
                >
                  Clear selection
                </button>
              ) : null}
            </div>

            {/* 1. City */}
            <div>
              <label
                htmlFor="zone-city"
                className="flex items-center gap-1.5 text-sm font-medium text-hills-text"
              >
                <Building2 className="h-3.5 w-3.5 text-hills-green" />
                <span>City</span>
              </label>
              <input
                id="zone-city"
                type="text"
                list="zone-city-suggestions"
                maxLength={100}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="e.g. Ahmedabad, Gandhinagar, Surat..."
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
              />
              <datalist id="zone-city-suggestions">
                {citySuggestions.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            {/* 2. Assigned Vendor / Warehouse */}
            <div>
              <label
                htmlFor="zone-vendor"
                className="flex items-center gap-1.5 text-sm font-medium text-hills-text"
              >
                <Store className="h-3.5 w-3.5 text-hills-green" />
                <span>Vendor / Warehouse</span>
              </label>
              <select
                id="zone-vendor"
                value={assignedVendorId}
                onChange={(e) => setAssignedVendorId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
              >
                <option value="">Not assigned yet</option>
                {vendors.map((v) => {
                  const displayName = v.fullName || v.companyName;
                  return (
                    <option key={v.id} value={v.id}>
                      {displayName}
                      {v.locationAddress ? ` — ${v.locationAddress}` : ` (${v.phone})`}
                    </option>
                  );
                })}
              </select>
            </div>

            {/* 3. Assigned Delivery Partner */}
            <div>
              <label
                htmlFor="zone-delivery-boy"
                className="flex items-center gap-1.5 text-sm font-medium text-hills-text"
              >
                <Truck className="h-3.5 w-3.5 text-hills-green" />
                <span>Assigned Delivery Partner</span>
              </label>
              <select
                id="zone-delivery-boy"
                value={assignedDeliveryBoyId}
                onChange={(e) => setAssignedDeliveryBoyId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
              >
                <option value="">Not assigned yet</option>
                {deliveryBoys.map((boy) => (
                  <option key={boy.id} value={boy.id}>
                    {boy.fullName} ({boy.employeeCode ?? boy.phone})
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Area Name */}
            <div>
              <label
                htmlFor="zone-name"
                className="block text-sm font-medium text-hills-text"
              >
                Area Name <span className="text-hills-danger">*</span>
              </label>
              <input
                id="zone-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Green Valley Phase 2"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none focus:ring-2 focus:ring-hills-green/20"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="zone-priority"
                  className="block text-sm font-medium text-hills-text"
                >
                  Priority
                </label>
                <input
                  id="zone-priority"
                  type="number"
                  min={0}
                  max={1000}
                  value={priority}
                  onChange={(e) => setPriority(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm tabular-nums focus:border-hills-green focus:outline-none"
                />
              </div>

              <div>
                <span className="block text-sm font-medium text-hills-text">
                  Map Color
                </span>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {ZONE_COLOR_PRESETS.map((presetColor) => (
                    <button
                      key={presetColor}
                      type="button"
                      onClick={() => setColor(presetColor)}
                      aria-label={`Select color ${presetColor}`}
                      className={`h-6 w-6 rounded-full border-2 transition ${
                        color === presetColor
                          ? 'scale-110 border-hills-text ring-2 ring-hills-green/30'
                          : 'border-white shadow'
                      }`}
                      style={{ backgroundColor: presetColor }}
                    />
                  ))}
                </div>
              </div>
            </div>

            {/* Covered Pincodes (auto-detected from drawn polygon + manual add) */}
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="block text-sm font-medium text-hills-text">
                    Covered Pincodes ({attachedPincodes.length})
                  </span>
                  <span className="block text-[11px] text-hills-secondary">
                    Auto-detected when you draw the area. Attached automatically on save so customers can access services by pincode.
                  </span>
                </div>
                {draftPolygon ? (
                  <button
                    type="button"
                    disabled={detectingPincodes}
                    onClick={() => void runDetectPincodes(draftPolygon, false)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1 text-[11px] font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-60"
                  >
                    {detectingPincodes ? (
                      <Loader2 className="h-3 w-3 animate-spin text-hills-green" />
                    ) : (
                      <RefreshCw className="h-3 w-3 text-hills-green" />
                    )}
                    Detect
                  </button>
                ) : null}
              </div>

              {detectingPincodes ? (
                <div className="flex items-center gap-1.5 text-xs text-hills-green">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Detecting pincodes inside drawn boundary...</span>
                </div>
              ) : null}

              {attachedPincodes.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {attachedPincodes.map((item) => (
                    <span
                      key={item.pincode}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900"
                    >
                      <span className="font-semibold tabular-nums">
                        {item.pincode}
                      </span>
                      {item.areaName || item.city ? (
                        <span className="max-w-[120px] truncate text-[11px] text-emerald-700">
                          · {item.areaName ?? item.city}
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => handleRemovePincode(item.pincode)}
                        aria-label={`Remove pincode ${item.pincode}`}
                        className="ml-0.5 rounded-full p-0.5 text-emerald-700 hover:bg-emerald-200/70"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : !detectingPincodes ? (
                <p className="text-xs text-hills-muted">
                  Draw a boundary on the map to auto-detect pincodes, or add a 6-digit pincode below.
                </p>
              ) : null}

              <div className="flex items-center gap-2 pt-0.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={manualPincode}
                  onChange={(e) => {
                    setManualPincode(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (manualPincodeError) setManualPincodeError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddManualPincode();
                    }
                  }}
                  placeholder="Add 6-digit pincode (e.g. 380009)"
                  className="flex-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs tabular-nums focus:border-hills-green focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleAddManualPincode}
                  className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  <Plus className="h-3.5 w-3.5 text-hills-green" />
                  Add
                </button>
              </div>
              {manualPincodeError ? (
                <p className="text-[11px] font-medium text-hills-danger">
                  {manualPincodeError}
                </p>
              ) : null}
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-hills-text">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green focus:ring-hills-green"
              />
              Active for automatic customer assignment
            </label>

            <div className="flex items-center gap-2.5 pt-1">
              {(selectedZoneId ? canEditZone : canCreateZone) ? (
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover disabled:opacity-60"
                >
                  {saving
                    ? 'Saving...'
                    : selectedZoneId
                      ? 'Save Area Changes'
                      : 'Save Delivery Area'}
                </button>
              ) : (
                <p className="flex-1 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-center text-xs font-medium text-amber-900">
                  View-only access for delivery areas.
                </p>
              )}
              {selectedZoneId && canDeleteZone ? (
                <button
                  type="button"
                  onClick={() => {
                    const found = zones.find((z) => z.id === selectedZoneId);
                    if (found) setDeleteTarget(found);
                  }}
                  aria-label="Remove delivery area"
                  className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-medium text-hills-danger hover:bg-red-100"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              ) : null}
            </div>
          </form>
        </div>
      </div>

      {/* Saved Delivery Areas — Full-Width Sortable DataTable */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-hills-text">
              Saved Delivery Areas ({filteredZones.length})
            </h2>
            <p className="text-xs text-hills-secondary">
              Click any delivery area row to edit its boundary, city, vendor/warehouse, or delivery partner on the map above
            </p>
          </div>
          {savedCities.length > 0 ? (
            <select
              aria-label="Filter saved areas by city"
              value={cityListFilter}
              onChange={(e) => setCityListFilter(e.target.value)}
              className="rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text focus:border-hills-green focus:outline-none"
            >
              <option value="">All Cities</option>
              {savedCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          ) : null}
        </div>

        {loading && zones.length === 0 ? (
          <TableSkeleton rows={4} cols={8} />
        ) : filteredZones.length === 0 ? (
          <EmptyState
            title={zones.length === 0 ? 'No delivery areas yet' : 'No areas in this city'}
            description={
              zones.length === 0
                ? 'Draw your first area boundary on the map to start auto-assigning customers.'
                : 'Switch back to All Cities or draw a new area for this city.'
            }
            actionLabel={zones.length === 0 ? 'Draw New Area' : 'Show All Cities'}
            onAction={zones.length === 0 ? startNewZone : () => setCityListFilter('')}
          />
        ) : (
          <DataTable<DeliveryZoneDto>
            columns={((): TableColumn<DeliveryZoneDto>[] => [
              {
                key: 'name',
                header: 'Area Name',
                sortValue: (zone) => zone.name,
                render: (zone) => (
                  <div className="flex items-center gap-2.5">
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-white shadow"
                      style={{ backgroundColor: zone.color }}
                    />
                    <span className="font-semibold text-hills-text">{zone.name}</span>
                    {zone.id === selectedZoneId ? (
                      <span className="rounded-full bg-hills-green-soft px-2 py-0.5 text-[10px] font-bold text-hills-green">
                        Selected
                      </span>
                    ) : null}
                  </div>
                ),
              },
              {
                key: 'city',
                header: 'City',
                sortValue: (zone) => zone.city ?? null,
                render: (zone) =>
                  zone.city ? (
                    <span className="inline-flex items-center rounded-full border border-hills-border bg-hills-canvas px-2.5 py-0.5 text-xs font-medium text-hills-text">
                      {zone.city}
                    </span>
                  ) : (
                    <span className="text-xs text-hills-muted">—</span>
                  ),
              },
              {
                key: 'vendor',
                header: 'Vendor / Warehouse',
                sortValue: (zone) => zone.assignedVendor?.fullName ?? null,
                render: (zone) => (
                  <span className="text-sm text-hills-text">
                    {zone.assignedVendor?.fullName ?? (
                      <span className="text-xs text-hills-muted">Unassigned</span>
                    )}
                  </span>
                ),
              },
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (zone) => zone.assignedDeliveryBoy?.fullName ?? null,
                render: (zone) => (
                  <span className="text-sm text-hills-text">
                    {zone.assignedDeliveryBoy?.fullName ?? (
                      <span className="text-xs text-hills-muted">Unassigned</span>
                    )}
                  </span>
                ),
              },
              {
                key: 'pincodes',
                header: 'Pincodes',
                sortValue: (zone) => zone.pincodes?.length ?? 0,
                render: (zone) =>
                  zone.pincodes && zone.pincodes.length > 0 ? (
                    <div className="flex flex-wrap gap-1 max-w-[200px]">
                      {zone.pincodes.slice(0, 4).map((p) => (
                        <span
                          key={p.id}
                          className="inline-flex rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-emerald-800 border border-emerald-200/70"
                        >
                          {p.pincode}
                        </span>
                      ))}
                      {zone.pincodes.length > 4 ? (
                        <span className="inline-flex rounded bg-hills-subtle px-1.5 py-0.5 text-[10px] font-medium text-hills-secondary">
                          +{zone.pincodes.length - 4}
                        </span>
                      ) : null}
                    </div>
                  ) : (
                    <span className="text-xs text-hills-muted">—</span>
                  ),
              },
              {
                key: 'customers',
                header: 'Customers',
                align: 'right',
                sortValue: (zone) => zone._count.customers,
                render: (zone) => (
                  <span className="text-xs font-medium tabular-nums text-hills-secondary">
                    {pluralize(zone._count.customers, 'customer')}
                  </span>
                ),
              },
              {
                key: 'priority',
                header: 'Priority',
                align: 'right',
                sortValue: (zone) => zone.priority,
                render: (zone) => (
                  <span className="text-xs font-medium tabular-nums text-hills-secondary">
                    {zone.priority}
                  </span>
                ),
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (zone) => (zone.isActive ? 1 : 0),
                render: (zone) => (
                  <StatusBadge
                    label={zone.isActive ? 'Active' : 'Inactive'}
                    tone={zone.isActive ? 'green' : 'neutral'}
                  />
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (zone) => (
                  <div
                    className="inline-flex items-center justify-end gap-1.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {canEditZone ? (
                      <button
                        type="button"
                        onClick={() => {
                          selectZone(zone);
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                      >
                        <Pencil className="h-3 w-3" />
                        Edit
                      </button>
                    ) : null}
                    {canDeleteZone ? (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(zone)}
                        aria-label={`Remove ${zone.name}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                ),
              },
            ])()}
            rows={filteredZones}
            rowKey={(zone) => zone.id}
            onRowClick={(zone) => {
              selectZone(zone);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </section>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDeleteZone()}
        isSubmitting={deleting}
        title={`Remove "${deleteTarget?.name ?? ''}"?`}
        description="This delivery area will become inactive and will no longer auto-assign new customers."
        confirmLabel="Remove area"
        tone="danger"
      />
    </div>
  );
}
