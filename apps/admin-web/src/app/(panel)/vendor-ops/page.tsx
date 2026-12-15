'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Droplets,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Scale,
  Sparkles,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import {
  addDaysIst,
  formatInrFromMinor as formatPaise,
  getTodayIst,
  VENDOR_CATEGORY_DEFAULT_PRODUCT_NAMES,
  VENDOR_PRODUCT_CATEGORIES,
  VENDOR_PRODUCT_CATEGORY_LABELS,
  VENDOR_WEIGHT_PRESETS,
  type VendorProductCategory,
} from '@milkmania/shared';
import { customersApi, vendorOpsApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { formatIstDateTime, formatLitresFromMl, rupeesToPaise } from '@/lib/format';
import type {
  CustomMilkDemandChangeDto,
  VendorDemandDto,
  VendorProfileDto,
  VendorReconciliationDto,
} from '@/lib/types';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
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

function mlToLitresInput(ml: number): string {
  const litres = ml / 1000;
  return Number.isInteger(litres) ? String(litres) : litres.toFixed(2).replace(/0$/, '');
}

interface VendorProductDraftRow {
  uid: string;
  category: VendorProductCategory;
  productName: string;
  weightPreset: string;
  customWeight: string;
  priceRs: string;
}

function makeProductDraftRow(
  category: VendorProductCategory,
  initial?: { productName?: string; weightLabel?: string; priceMinor?: number },
): VendorProductDraftRow {
  const presets = VENDOR_WEIGHT_PRESETS[category] ?? ['1 kg'];
  const defaultPreset =
    category === 'MILK'
      ? '1 Litre'
      : category === 'GHEE'
        ? '500 ml'
        : presets.includes('1 kg')
          ? '1 kg'
          : (presets[0] ?? '1 kg');
  const rawWeight = initial?.weightLabel?.trim() ?? defaultPreset;
  const isKnownPreset = presets.includes(rawWeight);

  return {
    uid: `vp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    category,
    productName:
      initial?.productName?.trim() ||
      VENDOR_CATEGORY_DEFAULT_PRODUCT_NAMES[category] ||
      'Farm Product',
    weightPreset: isKnownPreset ? rawWeight : '__CUSTOM__',
    customWeight: isKnownPreset ? '' : rawWeight,
    priceRs:
      initial?.priceMinor !== undefined
        ? (initial.priceMinor / 100).toFixed(2).replace(/\.00$/, '')
        : category === 'MILK'
          ? '55'
          : '',
  };
}

export default function VendorOpsPage() {
  const { showToast } = useToast();
  const { canWrite, canEdit } = useAuthority();
  const canCreateVendorOps = canWrite('admin_vendor_ops');
  const canEditVendorOps = canEdit('admin_vendor_ops');
  const todayIst = useMemo(() => getTodayIst(), []);
  const tomorrowIst = useMemo(() => addDaysIst(todayIst, 1), [todayIst]);
  const [date, setDate] = useState(() => getTodayIst());
  const [vendors, setVendors] = useState<VendorProfileDto[]>([]);
  const [demand, setDemand] = useState<VendorDemandDto | null>(null);
  const [tomorrowPreview, setTomorrowPreview] = useState<VendorDemandDto | null>(null);
  const [recon, setRecon] = useState<VendorReconciliationDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoAssigningId, setAutoAssigningId] = useState<string | null>(null);

  // Direct batch & partner dispatch controls (Super Admin override/fallback)
  const [dispatchOpen, setDispatchOpen] = useState(false);
  const [batchVendorId, setBatchVendorId] = useState('');
  const [importLitres, setImportLitres] = useState('0');
  const [importPouches, setImportPouches] = useState('0');
  const [batchNotes, setBatchNotes] = useState('');
  const [allocLitres, setAllocLitres] = useState<Record<string, string>>({});
  const [allocPouches, setAllocPouches] = useState<Record<string, string>>({});
  const [savingDispatch, setSavingDispatch] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const paramDate = new URLSearchParams(window.location.search).get('date');
    if (paramDate && /^\d{4}-\d{2}-\d{2}$/.test(paramDate)) {
      setDate(paramDate);
    }
  }, []);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingVendor, setEditingVendor] = useState<VendorProfileDto | null>(null);
  const [vendorName, setVendorName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [suppliedRows, setSuppliedRows] = useState<VendorProductDraftRow[]>([]);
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
        const [vRes, dRes, rRes, tmwRes] = await Promise.all([
          vendorOpsApi.listVendors(signal),
          vendorOpsApi.getDemand(date, signal),
          vendorOpsApi.getReconciliation(date, signal),
          date === tomorrowIst
            ? Promise.resolve<VendorDemandDto | null>(null)
            : vendorOpsApi.getDemand(tomorrowIst, signal).catch(() => null),
        ]);
        setVendors(vRes.items);
        setDemand(dRes);
        setRecon(rRes);
        setTomorrowPreview(date === tomorrowIst ? dRes : tmwRes);

        const activeVendors = vRes.items.filter((v) => v.isActive);
        const existingBatch = rRes.batches[0];
        if (existingBatch) {
          setBatchVendorId(existingBatch.vendorId);
          setImportPouches(String(existingBatch.totalImportedPouches));
          setImportLitres(mlToLitresInput(existingBatch.totalImportedVolumeMl));
          setBatchNotes(existingBatch.notes ?? '');
        } else {
          setBatchVendorId((prev) => prev || activeVendors[0]?.id || vRes.items[0]?.id || '');
          setImportPouches(String(dRes.totalPouches));
          setImportLitres(mlToLitresInput(dRes.totalVolumeMl));
          setBatchNotes('');
        }

        const nextL: Record<string, string> = {};
        const nextP: Record<string, string> = {};
        for (const boy of dRes.deliveryBoys) {
          const sheet = rRes.boySheets.find((s) => s.deliveryBoyId === boy.deliveryBoyId);
          if (sheet) {
            const allocMl =
              (sheet as { allocatedVolumeMl?: number }).allocatedVolumeMl ??
              sheet.allocatedPouches * 1000;
            nextL[boy.deliveryBoyId] = mlToLitresInput(allocMl);
            nextP[boy.deliveryBoyId] = String(sheet.allocatedPouches);
          } else {
            nextL[boy.deliveryBoyId] = mlToLitresInput(boy.requiredVolumeMl);
            nextP[boy.deliveryBoyId] = String(boy.requiredPouches);
          }
        }
        setAllocLitres(nextL);
        setAllocPouches(nextP);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setErrorMsg(
          err instanceof ApiClientError
            ? err.userMessage
            : 'Could not load vendor demand and reconciliation sheet.',
        );
      } finally {
        setLoading(false);
      }
    },
    [date, tomorrowIst],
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

  const selectedCategories = useMemo(
    () => Array.from(new Set(suppliedRows.map((row) => row.category))),
    [suppliedRows],
  );

  const toggleProductCategory = (category: VendorProductCategory) => {
    setSuppliedRows((prev) => {
      const exists = prev.some((row) => row.category === category);
      if (exists) {
        return prev.filter((row) => row.category !== category);
      }
      return [...prev, makeProductDraftRow(category)];
    });
  };

  const addProductRowForCategory = (category: VendorProductCategory) => {
    setSuppliedRows((prev) => [...prev, makeProductDraftRow(category)]);
  };

  const updateProductRow = (
    uid: string,
    patch: Partial<Omit<VendorProductDraftRow, 'uid'>>,
  ) => {
    setSuppliedRows((prev) =>
      prev.map((row) => (row.uid === uid ? { ...row, ...patch } : row)),
    );
  };

  const removeProductRow = (uid: string) => {
    setSuppliedRows((prev) => prev.filter((row) => row.uid !== uid));
  };

  const openCreateVendor = () => {
    setEditingVendor(null);
    setVendorName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setSuppliedRows([makeProductDraftRow('MILK', { priceMinor: 5500 })]);
    setLocationAddress('');
    setLatitude('');
    setLongitude('');
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEditVendor = (vendor: VendorProfileDto) => {
    setEditingVendor(vendor);
    setVendorName(vendor.fullName || vendor.companyName);
    setPhone(vendor.phone);
    setEmail(vendor.email ?? '');
    setPassword('');
    setShowPassword(false);
    if (vendor.suppliedProducts && vendor.suppliedProducts.length > 0) {
      setSuppliedRows(
        vendor.suppliedProducts.map((p) =>
          makeProductDraftRow(p.category, {
            productName: p.productName,
            weightLabel: p.weightLabel,
            priceMinor: p.priceMinor,
          }),
        ),
      );
    } else if (vendor.ratePerLitreMinor > 0) {
      setSuppliedRows([
        makeProductDraftRow('MILK', {
          productName: 'Fresh Farm Milk',
          weightLabel: '1 Litre',
          priceMinor: vendor.ratePerLitreMinor,
        }),
      ]);
    } else {
      setSuppliedRows([]);
    }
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

    const cleanVendorName = vendorName.trim();
    if (cleanVendorName.length < 2) {
      showToast('Please enter the vendor name (at least 2 characters).', 'error');
      return;
    }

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

    if (suppliedRows.length === 0) {
      showToast('Please select at least one product category supplied by this vendor.', 'error');
      return;
    }

    const parsedProducts: Array<{
      category: VendorProductCategory;
      productName: string;
      weightLabel: string;
      priceMinor: number;
    }> = [];

    for (const row of suppliedRows) {
      const itemName = row.productName.trim();
      const weightLabel =
        row.weightPreset === '__CUSTOM__'
          ? row.customWeight.trim()
          : row.weightPreset.trim();
      const catLabel = VENDOR_PRODUCT_CATEGORY_LABELS[row.category] ?? row.category;

      if (!itemName) {
        showToast(`Please enter a product name under ${catLabel}.`, 'error');
        return;
      }
      if (!weightLabel) {
        showToast(`Please enter a weight or pack size for "${itemName}".`, 'error');
        return;
      }
      if (!row.priceRs.trim()) {
        showToast(`Please enter the wholesale price in ₹ for "${itemName}" (${weightLabel}).`, 'error');
        return;
      }
      let priceMinor: number;
      try {
        priceMinor = rupeesToPaise(row.priceRs.trim());
      } catch {
        showToast(`Please enter a valid price in ₹ for "${itemName}".`, 'error');
        return;
      }
      if (priceMinor < 0) {
        showToast(`Price for "${itemName}" cannot be negative.`, 'error');
        return;
      }
      parsedProducts.push({
        category: row.category,
        productName: itemName,
        weightLabel,
        priceMinor,
      });
    }

    const milkItems = parsedProducts.filter((p) => p.category === 'MILK');
    const oneLitreMilk = milkItems.find((p) =>
      /^1(\.0+)?\s*(l|ltr|litre|liter)$/i.test(p.weightLabel),
    );
    const derivedMilkRateMinor =
      milkItems.length > 0 ? (oneLitreMilk ?? milkItems[0]!).priceMinor : 0;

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

    const trimmedAddress = locationAddress.trim();

    setSavingVendor(true);
    try {
      if (editingVendor) {
        await vendorOpsApi.updateVendor(editingVendor.id, {
          fullName: cleanVendorName,
          companyName: cleanVendorName,
          phone: phone.trim(),
          email: email.trim() || null,
          ...(trimmedPass ? { password: trimmedPass } : {}),
          ratePerLitreMinor: derivedMilkRateMinor,
          locationAddress: trimmedAddress || null,
          latitude: parsedLat,
          longitude: parsedLng,
          isActive,
          suppliedProducts: parsedProducts,
        });
        showToast(`Updated vendor "${cleanVendorName}".`);
      } else {
        await vendorOpsApi.createVendor({
          fullName: cleanVendorName,
          companyName: cleanVendorName,
          phone: phone.trim(),
          email: email.trim() || undefined,
          password: trimmedPass,
          ratePerLitreMinor: derivedMilkRateMinor,
          locationAddress: trimmedAddress || undefined,
          latitude: parsedLat ?? undefined,
          longitude: parsedLng ?? undefined,
          suppliedProducts: parsedProducts,
        });
        showToast(`Added vendor "${cleanVendorName}".`);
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
      const displayName = vendor.fullName || vendor.companyName;
      showToast(
        nextActive
          ? `"${displayName}" is now Active.`
          : `"${displayName}" is now Inactive and cannot sign in to Vendor Panel.`,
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

  const handleAutoAssignPartner = async (customerId: string, customerName: string) => {
    if (autoAssigningId) return;
    setAutoAssigningId(customerId);
    try {
      const res = await customersApi.autoAssignPartner(customerId);
      if (res.assignedDeliveryBoyId) {
        showToast(
          `Assigned ${res.assignedDeliveryBoyName ?? 'delivery partner'} to ${customerName}.`,
        );
      } else {
        showToast(
          res.message ??
            'No matching delivery area or partner found yet — assign manually on Customers.',
          'error',
        );
      }
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not auto-assign delivery partner right now.',
        'error',
      );
    } finally {
      setAutoAssigningId(null);
    }
  };

  const handleSaveBatchAndDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingDispatch || !demand) return;
    setSavingDispatch(true);
    try {
      const totalImportedPouches = Math.max(0, Math.trunc(Number(importPouches) || 0));
      const totalImportedVolumeMl = Math.max(0, Math.round((Number(importLitres) || 0) * 1000));
      const savedBatch = await vendorOpsApi.upsertBatch({
        supplyDate: date,
        totalImportedPouches,
        totalImportedVolumeMl,
        vendorId: batchVendorId || undefined,
        notes: batchNotes.trim() || undefined,
      });
      const allocations = demand.deliveryBoys.map((boy) => ({
        deliveryBoyId: boy.deliveryBoyId,
        allocatedPouches: Math.max(
          0,
          Math.trunc(Number(allocPouches[boy.deliveryBoyId]) || 0),
        ),
        allocatedVolumeMl: Math.max(
          0,
          Math.round((Number(allocLitres[boy.deliveryBoyId]) || 0) * 1000),
        ),
      }));
      await vendorOpsApi.setAllocations(savedBatch.id, allocations);
      showToast(`Saved milk batch & partner dispatch for ${date}.`);
      setDispatchOpen(false);
      await loadData();
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not save milk batch & dispatch.',
        'error',
      );
    } finally {
      setSavingDispatch(false);
    }
  };

  const customChanges = demand?.customDemandChanges ?? [];
  const unassigned = demand?.unassignedDemand;
  const totalPouchBreakdown = demand?.pouchBreakdown ?? [];
  const tomorrowHasAlert =
    date !== tomorrowIst &&
    tomorrowPreview !== null &&
    ((tomorrowPreview.extraRequestCount ?? 0) > 0 ||
      (tomorrowPreview.unassignedDemand?.customerCount ?? 0) > 0 ||
      tomorrowPreview.totalVolumeMl > (demand?.totalVolumeMl ?? 0));

  const totalAssignedLitres = Object.values(allocLitres).reduce(
    (sum, val) => sum + Math.max(0, Number(val) || 0),
    0,
  );
  const totalAssignedPouches = Object.values(allocPouches).reduce(
    (sum, val) => sum + Math.max(0, Math.trunc(Number(val) || 0)),
    0,
  );
  const importedLitresNum = Math.max(0, Number(importLitres) || 0);
  const importedPouchesNum = Math.max(0, Math.trunc(Number(importPouches) || 0));
  const dispatchExceedsBatch =
    totalAssignedLitres > importedLitresNum + 0.001 ||
    totalAssignedPouches > importedPouchesNum;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-hills-text">
              Vendor Demand &amp; 0-0 Reconciliation
            </h1>
            {demand?.cutoff ? (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  demand.cutoff.isLockedForDate
                    ? 'bg-stone-200 text-stone-800'
                    : 'bg-sky-100 text-sky-900'
                }`}
              >
                {demand.cutoff.isLockedForDate ? (
                  <>
                    <Lock className="h-3 w-3" />
                    Finalized for dispatch
                  </>
                ) : (
                  <>
                    <Clock className="h-3 w-3" />
                    Open until {demand.cutoff.cutoffLabel}
                  </>
                )}
              </span>
            ) : null}
          </div>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Live customer bulk &amp; regular milk demand, partner dispatch, camera leakage checks, and 0-0 balance
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Quick date switcher"
            className="inline-flex rounded-xl border border-hills-border bg-white p-1"
          >
            <button
              type="button"
              onClick={() => setDate(todayIst)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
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
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                date === tomorrowIst
                  ? 'bg-hills-green text-white shadow-sm'
                  : 'text-hills-secondary hover:bg-hills-subtle hover:text-hills-text'
              }`}
            >
              <span>Tomorrow</span>
              {(tomorrowPreview?.extraRequestCount ?? 0) > 0 ? (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                    date === tomorrowIst
                      ? 'bg-white/20 text-white'
                      : 'bg-sky-100 text-sky-900'
                  }`}
                >
                  +{formatLitresFromMl(tomorrowPreview?.extraVolumeMl ?? 0)}
                </span>
              ) : null}
            </button>
          </div>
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
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {canCreateVendorOps ? (
            <button
              type="button"
              onClick={openCreateVendor}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-sm font-semibold text-white hover:bg-hills-green-hover"
            >
              <Plus className="h-4 w-4" />
              Add Vendor
            </button>
          ) : null}
        </div>
      </div>

      {/* Tomorrow Bulk Milk Alert Banner when currently viewing Today */}
      {tomorrowHasAlert && tomorrowPreview ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-sky-300 bg-sky-50 px-4 py-3.5">
          <div className="flex items-start gap-2.5">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
            <div>
              <p className="text-sm font-bold text-sky-950">
                Tomorrow ({tomorrowIst}) Demand: {formatLitresFromMl(tomorrowPreview.totalVolumeMl)} (
                {tomorrowPreview.totalPouches} pouches)
                {(tomorrowPreview.extraRequestCount ?? 0) > 0
                  ? ` · +${formatLitresFromMl(tomorrowPreview.extraVolumeMl ?? 0)} Extra / Bulk from ${tomorrowPreview.extraRequestCount} ${tomorrowPreview.extraRequestCount === 1 ? 'customer' : 'customers'}`
                  : ''}
              </p>
              <p className="text-xs text-sky-800">
                {(tomorrowPreview.unassignedDemand?.customerCount ?? 0) > 0
                  ? `${tomorrowPreview.unassignedDemand!.customerCount} customer (${formatLitresFromMl(tomorrowPreview.unassignedDemand!.requiredVolumeMl)}) still needs a delivery partner assigned.`
                  : 'Switch to Tomorrow to inspect customer bulk requests, packing totals, and partner dispatch.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDate(tomorrowIst)}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-sky-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-800"
          >
            Switch to Tomorrow
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {errorMsg ? <ErrorBanner message={errorMsg} onRetry={() => void loadData()} /> : null}

      {/* Live Customer Milk Demand & Packing Summary */}
      {demand ? (
        <div className="rounded-2xl border border-hills-border bg-hills-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Droplets className="h-5 w-5 text-hills-green" />
              <div>
                <h2 className="text-base font-bold text-hills-text">
                  Live Customer Milk Demand ({date})
                </h2>
                <p className="text-xs text-hills-secondary">
                  Synced directly with customer daily milk plans, custom bulk quantities, and leaves
                </p>
              </div>
            </div>
            {canCreateVendorOps ? (
              <button
                type="button"
                onClick={() => setDispatchOpen((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
              >
                <Save className="h-3.5 w-3.5 text-hills-green" />
                {dispatchOpen ? 'Hide Batch & Dispatch Form' : 'Record / Update Batch & Dispatch'}
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
              <p className="text-xs font-medium text-hills-muted">Total Milk Demand</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-hills-green">
                {formatLitresFromMl(demand.totalVolumeMl)}
              </p>
              <p className="text-xs text-hills-secondary">
                {demand.totalPouches} pouches · Regular {formatLitresFromMl(demand.baselineVolumeMl ?? 0)}
              </p>
            </div>
            <div className="rounded-xl border border-sky-200 bg-sky-50/60 p-3.5">
              <p className="text-xs font-semibold text-sky-900">Extra / Bulk Requests</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-sky-900">
                {(demand.extraVolumeMl ?? 0) > 0
                  ? `+${formatLitresFromMl(demand.extraVolumeMl ?? 0)}`
                  : '0 L'}
              </p>
              <p className="text-xs text-sky-800">
                {demand.extraRequestCount ?? 0}{' '}
                {(demand.extraRequestCount ?? 0) === 1 ? 'extra request' : 'extra requests'} ·{' '}
                {demand.pausedCount ?? 0} paused
              </p>
            </div>
            <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5">
              <p className="text-xs font-medium text-hills-muted">Active Customers</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
                {demand.activeCustomerCount ?? 0}
              </p>
              <p className="text-xs text-hills-secondary">
                {demand.deliveryBoys.filter((b) => b.activeCustomerCount > 0).length} active routes
              </p>
            </div>
            <div
              className={`rounded-xl border p-3.5 ${
                (unassigned?.customerCount ?? 0) > 0
                  ? 'border-amber-300 bg-amber-50'
                  : 'border-hills-border bg-hills-canvas/60'
              }`}
            >
              <p className="text-xs font-medium text-hills-muted">Needs Partner Assignment</p>
              <p className="mt-1 text-2xl font-bold tabular-nums text-hills-text">
                {unassigned?.customerCount ?? 0}
              </p>
              <p className="text-xs text-hills-secondary">
                {(unassigned?.customerCount ?? 0) > 0
                  ? `${formatLitresFromMl(unassigned?.requiredVolumeMl ?? 0)} unassigned`
                  : 'All stops assigned'}
              </p>
            </div>
          </div>

          {/* Dairy-wide Pouch Packing Chips */}
          {totalPouchBreakdown.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-hills-border bg-hills-canvas/40 px-3.5 py-2.5 text-xs">
              <span className="font-bold text-hills-text">Total Pouches to Pack:</span>
              {totalPouchBreakdown.map((pb) => (
                <span
                  key={pb.milkPouchId ?? pb.pouchName}
                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 font-semibold text-hills-green"
                >
                  <span>{pb.pouchName}</span>
                  <span className="font-extrabold">× {pb.quantity}</span>
                  <span className="text-hills-secondary">
                    ({formatLitresFromMl(pb.totalVolumeMl ?? pb.volumeMl * pb.quantity)})
                  </span>
                </span>
              ))}
            </div>
          ) : null}

          {/* Unassigned Customer Demand Alert with 1-Click Auto-Assign */}
          {unassigned && unassigned.customerCount > 0 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <p className="text-sm font-bold text-amber-950">
                      Unassigned Customer Milk Demand ({formatLitresFromMl(unassigned.requiredVolumeMl)} ·{' '}
                      {unassigned.requiredPouches} pouches)
                    </p>
                    <p className="text-xs text-amber-900">
                      These customers are included in the supplier&apos;s total milk demand, but still need a delivery partner assigned to appear on a morning delivery route.
                    </p>
                  </div>
                </div>
                <Link
                  href="/customers"
                  className="text-xs font-bold text-amber-950 underline hover:text-amber-800"
                >
                  Open Customers →
                </Link>
              </div>
              <DataTable<NonNullable<VendorDemandDto['unassignedDemand']>['customers'][number]>
                columns={((): TableColumn<
                  NonNullable<VendorDemandDto['unassignedDemand']>['customers'][number]
                >[] => [
                  {
                    key: 'customer',
                    header: 'Customer',
                    sortValue: (c) => c.fullName,
                    render: (c) => (
                      <div>
                        <p className="font-semibold text-hills-text">{c.fullName}</p>
                        <p className="text-xs text-hills-secondary">{c.phone}</p>
                      </div>
                    ),
                  },
                  {
                    key: 'area',
                    header: 'Area / Pincode',
                    sortValue: (c) => c.zoneName ?? c.pincode ?? null,
                    render: (c) => (
                      <span className="text-xs text-hills-secondary">
                        {[c.zoneName, c.pincode].filter(Boolean).join(' · ') || '—'}
                      </span>
                    ),
                  },
                  {
                    key: 'milk',
                    header: 'Required Milk',
                    align: 'right',
                    sortValue: (c) => c.requiredVolumeMl,
                    render: (c) => (
                      <span className="font-semibold tabular-nums text-hills-green">
                        {formatLitresFromMl(c.requiredVolumeMl)} ({c.requiredPouches} pcs)
                      </span>
                    ),
                  },
                  {
                    key: 'action',
                    header: 'Action',
                    align: 'right',
                    render: (c) => (
                      <button
                        type="button"
                        disabled={autoAssigningId === c.customerId}
                        onClick={() => void handleAutoAssignPartner(c.customerId, c.fullName)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                      >
                        <UserCheck className="h-3.5 w-3.5" />
                        {autoAssigningId === c.customerId ? 'Assigning...' : 'Auto-Assign Partner'}
                      </button>
                    ),
                  },
                ])()}
                rows={unassigned.customers}
                rowKey={(c) => c.customerId}
                clientPagination
                defaultPageSize={10}
              />
            </div>
          ) : null}

          {/* Extra / Bulk Milk & Custom Requests Table */}
          {customChanges.length > 0 ? (
            <div className="rounded-xl border border-sky-200 bg-sky-50/30 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-sky-700" />
                  <h3 className="text-sm font-bold text-hills-text">
                    Extra / Bulk Milk &amp; Custom Requests ({customChanges.length})
                  </h3>
                </div>
                {(demand.extraVolumeMl ?? 0) > 0 ? (
                  <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-bold text-sky-900">
                    +{formatLitresFromMl(demand.extraVolumeMl ?? 0)} extra requested
                  </span>
                ) : null}
              </div>
              <DataTable<CustomMilkDemandChangeDto>
                columns={((): TableColumn<CustomMilkDemandChangeDto>[] => [
                  {
                    key: 'customer',
                    header: 'Customer',
                    sortValue: (item) => item.fullName,
                    render: (item) => (
                      <div>
                        <p className="font-semibold text-hills-text">{item.fullName}</p>
                        <p className="text-[11px] text-hills-secondary">
                          {item.phone}
                          {item.pincode ? ` · ${item.pincode}` : ''}
                        </p>
                      </div>
                    ),
                  },
                  {
                    key: 'partner',
                    header: 'Area & Partner',
                    sortValue: (item) => item.deliveryBoyName ?? null,
                    render: (item) => (
                      <div>
                        {item.deliveryBoyName ? (
                          <span className="font-medium text-hills-text">
                            {item.deliveryBoyName}
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            Needs Delivery Partner
                          </span>
                        )}
                        {item.zoneName ? (
                          <p className="text-[11px] text-hills-muted">{item.zoneName}</p>
                        ) : null}
                      </div>
                    ),
                  },
                  {
                    key: 'requested',
                    header: 'Regular → Requested',
                    sortValue: (item) => item.requestedVolumeMl,
                    render: (item) => {
                      const isExtra = item.changeType === 'EXTRA';
                      const isSkipped = item.changeType === 'SKIPPED';
                      return (
                        <div className="whitespace-nowrap text-xs">
                          <span className="text-hills-secondary">
                            {formatLitresFromMl(item.baselineVolumeMl)}
                          </span>
                          <span className="mx-1 text-hills-muted">→</span>
                          <span className="font-bold text-hills-text">
                            {formatLitresFromMl(item.requestedVolumeMl)}
                          </span>
                          <span
                            className={`ml-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                              isExtra
                                ? 'bg-sky-100 text-sky-900'
                                : isSkipped
                                  ? 'bg-stone-200 text-stone-700'
                                  : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {isExtra
                              ? `+${formatLitresFromMl(item.deltaVolumeMl)} Extra`
                              : isSkipped
                                ? 'Skipped'
                                : `-${formatLitresFromMl(Math.abs(item.deltaVolumeMl))}`}
                          </span>
                        </div>
                      );
                    },
                  },
                  {
                    key: 'pouches',
                    header: 'Pouches',
                    sortValue: (item) =>
                      item.pouchBreakdown.reduce((sum, pb) => sum + pb.quantity, 0),
                    render: (item) => (
                      <div className="flex flex-wrap gap-1">
                        {item.pouchBreakdown.map((pb) => (
                          <span
                            key={`${item.customerId}-${pb.pouchName}`}
                            className="rounded-full bg-white border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-hills-green"
                          >
                            {pb.quantity}× {pb.pouchName}
                          </span>
                        ))}
                      </div>
                    ),
                  },
                  {
                    key: 'amount',
                    header: 'Est. Value',
                    align: 'right',
                    sortValue: (item) => item.estimatedAmountMinor,
                    render: (item) => (
                      <span className="font-bold tabular-nums text-hills-text">
                        {item.estimatedAmountFormatted}
                      </span>
                    ),
                  },
                ])()}
                rows={customChanges}
                rowKey={(item) => item.customerId}
                clientPagination
                defaultPageSize={10}
              />
            </div>
          ) : null}

          {/* Partner-Wise Scheduled Demand */}
          {demand.deliveryBoys.length > 0 ? (
            <DataTable<VendorDemandDto['deliveryBoys'][number]>
              columns={((): TableColumn<VendorDemandDto['deliveryBoys'][number]>[] => [
                {
                  key: 'partner',
                  header: 'Delivery Partner',
                  sortValue: (boy) => boy.fullName,
                  render: (boy) => (
                    <div>
                      <p className="font-semibold text-hills-text">
                        {boy.fullName}
                        {boy.coveringForAbsentBoy ? (
                          <span className="ml-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            Cover route
                          </span>
                        ) : null}
                        {(boy.extraRequestCount ?? 0) > 0 ? (
                          <span className="ml-1.5 rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                            +{formatLitresFromMl(boy.extraVolumeMl ?? 0)} Extra
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-hills-muted">
                        {boy.phone}
                        {boy.employeeCode ? ` · ${boy.employeeCode}` : ''}
                      </p>
                    </div>
                  ),
                },
                {
                  key: 'stops',
                  header: 'Stops',
                  align: 'right',
                  sortValue: (boy) => boy.activeCustomerCount,
                  render: (boy) => (
                    <span className="tabular-nums text-hills-secondary">
                      {boy.activeCustomerCount}
                    </span>
                  ),
                },
                {
                  key: 'demand',
                  header: 'Customer Demand',
                  sortValue: (boy) => boy.requiredVolumeMl,
                  render: (boy) => (
                    <span className="font-semibold text-hills-green tabular-nums">
                      {formatLitresFromMl(boy.requiredVolumeMl)} · {boy.requiredPouches}{' '}
                      {boy.requiredPouches === 1 ? 'pouch' : 'pouches'}
                    </span>
                  ),
                },
                {
                  key: 'pouches',
                  header: 'Pouches Needed',
                  sortValue: (boy) => boy.requiredPouches,
                  render: (boy) =>
                    boy.pouchBreakdown.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {boy.pouchBreakdown.map((pb) => (
                          <span
                            key={`${boy.deliveryBoyId}-${pb.pouchName}`}
                            className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-hills-green"
                          >
                            {pb.quantity}× {pb.pouchName}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs text-hills-muted">No scheduled stops</span>
                    ),
                },
              ])()}
              rows={demand.deliveryBoys}
              rowKey={(boy) => boy.deliveryBoyId}
              defaultSort={{ key: 'demand', order: 'desc' }}
              clientPagination
              defaultPageSize={10}
            />
          ) : null}

          {/* Optional Direct Batch & Partner Dispatch Form (Super Admin) */}
          {dispatchOpen ? (
            <form
              onSubmit={handleSaveBatchAndDispatch}
              className="rounded-xl border border-emerald-200 bg-hills-green-soft/30 p-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-hills-text">
                    Save Vendor Milk Batch &amp; Partner Dispatch ({date})
                  </h3>
                  <p className="text-xs text-hills-secondary">
                    Log the bulk milk batch and distribute to delivery partners directly from Super Admin
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setImportLitres(mlToLitresInput(demand.totalVolumeMl));
                    setImportPouches(String(demand.totalPouches));
                    const nextL: Record<string, string> = {};
                    const nextP: Record<string, string> = {};
                    for (const b of demand.deliveryBoys) {
                      nextL[b.deliveryBoyId] = mlToLitresInput(b.requiredVolumeMl);
                      nextP[b.deliveryBoyId] = String(b.requiredPouches);
                    }
                    setAllocLitres(nextL);
                    setAllocPouches(nextP);
                  }}
                  className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                >
                  Auto-fill All from Demand
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="adm-batch-vendor" className="block text-xs font-semibold text-hills-text">
                    Milk Vendor
                  </label>
                  <select
                    id="adm-batch-vendor"
                    value={batchVendorId}
                    onChange={(e) => setBatchVendorId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-xs font-medium"
                  >
                    {vendors.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.fullName || v.companyName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="adm-batch-litres" className="block text-xs font-semibold text-hills-text">
                    Imported Litres (L)
                  </label>
                  <input
                    id="adm-batch-litres"
                    type="number"
                    min={0}
                    step="0.5"
                    value={importLitres}
                    onChange={(e) => setImportLitres(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="adm-batch-pouches" className="block text-xs font-semibold text-hills-text">
                    Imported Pouches
                  </label>
                  <input
                    id="adm-batch-pouches"
                    type="number"
                    min={0}
                    value={importPouches}
                    onChange={(e) => setImportPouches(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label htmlFor="adm-batch-notes" className="block text-xs font-semibold text-hills-text">
                    Notes
                  </label>
                  <input
                    id="adm-batch-notes"
                    type="text"
                    value={batchNotes}
                    onChange={(e) => setBatchNotes(e.target.value)}
                    placeholder="Morning tanker batch"
                    className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {demand.deliveryBoys.map((boy) => (
                  <div
                    key={`alloc-${boy.deliveryBoyId}`}
                    className="rounded-xl border border-hills-border bg-white p-3 space-y-2 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-hills-text">{boy.fullName}</span>
                      <span className="text-[11px] font-semibold text-hills-green">
                        Need: {formatLitresFromMl(boy.requiredVolumeMl)} ({boy.requiredPouches} pcs)
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-hills-muted">Litres (L)</span>
                        <input
                          type="number"
                          min={0}
                          step="0.5"
                          value={allocLitres[boy.deliveryBoyId] ?? '0'}
                          onChange={(e) =>
                            setAllocLitres((prev) => ({
                              ...prev,
                              [boy.deliveryBoyId]: e.target.value,
                            }))
                          }
                          className="mt-0.5 w-full rounded-lg border border-hills-border px-2 py-1 text-xs font-semibold"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-hills-muted">Pouches</span>
                        <input
                          type="number"
                          min={0}
                          value={allocPouches[boy.deliveryBoyId] ?? '0'}
                          onChange={(e) =>
                            setAllocPouches((prev) => ({
                              ...prev,
                              [boy.deliveryBoyId]: e.target.value,
                            }))
                          }
                          className="mt-0.5 w-full rounded-lg border border-hills-border px-2 py-1 text-xs font-semibold"
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>

              {dispatchExceedsBatch ? (
                <p className="text-xs font-semibold text-hills-danger">
                  Assigned litres ({totalAssignedLitres.toFixed(1)} L) or pouches ({totalAssignedPouches}) exceed the imported batch ({importedLitresNum.toFixed(1)} L / {importedPouchesNum} pcs).
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDispatchOpen(false)}
                  className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-text"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingDispatch || dispatchExceedsBatch || vendors.length === 0}
                  className="rounded-lg bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                >
                  {savingDispatch ? 'Saving...' : 'Save Batch & Dispatch'}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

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
          <DataTable<VendorReconciliationDto['pendingClaims'][number]>
            columns={((): TableColumn<
              VendorReconciliationDto['pendingClaims'][number]
            >[] => [
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (claim) => claim.deliveryBoyName,
                render: (claim) => (
                  <span className="font-semibold text-hills-text">
                    {claim.deliveryBoyName}
                  </span>
                ),
              },
              {
                key: 'wasted',
                header: 'Wasted Pouches',
                align: 'right',
                sortValue: (claim) => claim.wastedPouches,
                render: (claim) => (
                  <span className="font-bold tabular-nums text-amber-900">
                    {claim.wastedPouches}
                  </span>
                ),
              },
              {
                key: 'captured',
                header: 'Captured At',
                sortValue: (claim) => new Date(claim.capturedAt).getTime(),
                render: (claim) => (
                  <span className="text-xs text-hills-secondary whitespace-nowrap">
                    {formatIstDateTime(claim.capturedAt)}
                  </span>
                ),
              },
              {
                key: 'notes',
                header: 'Notes',
                sortValue: (claim) => claim.notes ?? null,
                render: (claim) => (
                  <span className="text-xs text-hills-secondary">{claim.notes || '—'}</span>
                ),
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (claim) => (
                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        void handleOpenPhoto(
                          claim.id,
                          `${claim.deliveryBoyName} — ${claim.wastedPouches} pouches`,
                        )
                      }
                      className="rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      View Photo
                    </button>
                    {canEditVendorOps ? (
                      <>
                        <button
                          type="button"
                          disabled={reviewingId === claim.id}
                          onClick={() => void handleReviewLeakage(claim.id, 'APPROVE')}
                          className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={reviewingId === claim.id}
                          onClick={() => void handleReviewLeakage(claim.id, 'REJECT')}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-semibold text-hills-danger hover:bg-red-100 disabled:opacity-60"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </button>
                      </>
                    ) : null}
                  </div>
                ),
              },
            ])()}
            rows={recon.pendingClaims}
            rowKey={(claim) => claim.id}
            defaultSort={{ key: 'captured', order: 'desc' }}
            clientPagination
            defaultPageSize={10}
          />
        </div>
      ) : null}

      {/* Per-Partner 0-0 Sheet */}
      <div className="space-y-3">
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
          <DataTable<VendorReconciliationDto['boySheets'][number]>
            columns={((): TableColumn<
              VendorReconciliationDto['boySheets'][number]
            >[] => [
              {
                key: 'partner',
                header: 'Delivery Partner',
                sortValue: (row) => row.deliveryBoyName,
                render: (row) => (
                  <div>
                    <p className="font-semibold text-hills-text">{row.deliveryBoyName}</p>
                    <p className="text-xs text-hills-muted">{row.vendorName}</p>
                  </div>
                ),
              },
              {
                key: 'dispatched',
                header: 'Dispatched',
                align: 'right',
                sortValue: (row) => row.allocatedPouches,
                render: (row) => (
                  <span className="tabular-nums font-medium">{row.allocatedPouches}</span>
                ),
              },
              {
                key: 'delivered',
                header: 'Delivered',
                align: 'right',
                sortValue: (row) => row.deliveredPouches,
                render: (row) => (
                  <span className="tabular-nums text-hills-green font-medium">
                    {row.deliveredPouches}
                  </span>
                ),
              },
              {
                key: 'leakage',
                header: 'Leakage',
                align: 'right',
                sortValue: (row) => row.approvedLeakagePouches + row.pendingLeakagePouches,
                render: (row) => (
                  <span className="tabular-nums">
                    {row.approvedLeakagePouches}
                    {row.pendingLeakagePouches > 0 ? (
                      <span className="ml-1 text-xs text-amber-700">
                        (+{row.pendingLeakagePouches} pending)
                      </span>
                    ) : null}
                  </span>
                ),
              },
              {
                key: 'returned',
                header: 'Returned',
                align: 'right',
                sortValue: (row) => row.returnedPouches,
                render: (row) => <span className="tabular-nums">{row.returnedPouches}</span>,
              },
              {
                key: 'status',
                header: '0-0 Status',
                align: 'right',
                sortValue: (row) => row.variancePouches,
                render: (row) => (
                  <StatusBadge
                    label={
                      row.isBalanced
                        ? '0-0 Balanced'
                        : `${row.variancePouches > 0 ? '+' : ''}${row.variancePouches} gap`
                    }
                    tone={row.isBalanced ? 'green' : 'amber'}
                  />
                ),
              },
            ])()}
            rows={recon.boySheets}
            rowKey={(row) => row.allocationId}
            clientPagination
            defaultPageSize={10}
          />
        )}
      </div>

      {/* Registered Vendors */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-hills-text">
            Registered Vendors ({vendors.length})
          </h2>
          <span className="text-xs text-hills-muted">
            Vendor portal URL: <code className="rounded bg-hills-subtle px-1.5 py-0.5">/vendor</code>
          </span>
        </div>
        {vendors.length === 0 ? (
          <EmptyState
            title="No vendors added yet"
            description="Add your farm suppliers for milk, desi ghee, fruits, vegetables, or seasonal produce along with their supply weights and wholesale prices."
            actionLabel={canCreateVendorOps ? 'Add Vendor' : undefined}
            onAction={canCreateVendorOps ? openCreateVendor : undefined}
          />
        ) : (
          <DataTable<VendorProfileDto>
            columns={((): TableColumn<VendorProfileDto>[] => [
              {
                key: 'vendor',
                header: 'Vendor',
                sortValue: (v) => v.fullName || v.companyName,
                render: (v) => {
                  const displayName = v.fullName || v.companyName;
                  return (
                    <div>
                      <p className="font-semibold text-hills-text">{displayName}</p>
                      <p className="text-xs text-hills-secondary">
                        {v.phone} {v.email ? `· ${v.email}` : ''}
                      </p>
                    </div>
                  );
                },
              },
              {
                key: 'products',
                header: 'Supplied Products & Prices',
                sortValue: (v) => (v.suppliedProducts ?? []).length,
                render: (v) => {
                  const items = v.suppliedProducts ?? [];
                  const categoryChips = Array.from(new Set(items.map((p) => p.category)));
                  return (
                    <div className="space-y-1.5 max-w-md">
                      {categoryChips.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {categoryChips.map((cat) => (
                            <span
                              key={cat}
                              className="inline-flex items-center rounded-full border border-emerald-200 bg-hills-green-soft px-2 py-0.5 text-[10px] font-semibold text-hills-green"
                            >
                              {VENDOR_PRODUCT_CATEGORY_LABELS[cat] ?? cat}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {items.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {items.map((item) => (
                            <span
                              key={item.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2 py-0.5 text-[11px] font-medium text-hills-text"
                            >
                              <span>{item.productName}</span>
                              <span className="text-hills-muted">({item.weightLabel})</span>
                              <span className="font-semibold text-hills-green tabular-nums">
                                {item.priceFormatted}
                              </span>
                            </span>
                          ))}
                        </div>
                      ) : v.ratePerLitreMinor > 0 ? (
                        <p className="text-xs text-hills-muted">
                          Milk rate: {formatPaise(v.ratePerLitreMinor)} / litre
                        </p>
                      ) : (
                        <span className="text-xs text-hills-muted">—</span>
                      )}
                    </div>
                  );
                },
              },
              {
                key: 'location',
                header: 'Location',
                sortValue: (v) => v.locationAddress ?? null,
                render: (v) => {
                  const mapsUrl = buildGoogleMapsUrl(
                    v.latitude,
                    v.longitude,
                    v.locationAddress,
                  );
                  return (
                    <div className="space-y-1 max-w-xs">
                      {v.locationAddress ? (
                        <p className="flex items-start gap-1 text-xs text-hills-secondary">
                          <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-hills-green" />
                          <span className="break-words">{v.locationAddress}</span>
                        </p>
                      ) : (
                        <span className="text-xs text-hills-muted">—</span>
                      )}
                      {mapsUrl ? (
                        <a
                          href={mapsUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 text-xs font-medium text-hills-green hover:underline"
                        >
                          Check on Map
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : null}
                    </div>
                  );
                },
              },
              {
                key: 'status',
                header: 'Status',
                sortValue: (v) => (v.isActive ? 1 : 0),
                render: (v) => {
                  const displayName = v.fullName || v.companyName;
                  if (!canEditVendorOps) {
                    return (
                      <StatusBadge
                        label={v.isActive ? 'Active' : 'Inactive'}
                        tone={v.isActive ? 'green' : 'neutral'}
                      />
                    );
                  }
                  return (
                    <div
                      role="group"
                      aria-label={`Status for ${displayName}`}
                      onClick={(e) => e.stopPropagation()}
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
                  );
                },
              },
              {
                key: 'actions',
                header: 'Actions',
                align: 'right',
                render: (v) => {
                  const displayName = v.fullName || v.companyName;
                  if (!canEditVendorOps) {
                    return <span className="text-xs text-hills-muted">View only</span>;
                  }
                  return (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditVendor(v);
                      }}
                      aria-label={`Edit ${displayName}`}
                      title="Edit vendor"
                      className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  );
                },
              },
            ])()}
            rows={vendors}
            rowKey={(v) => v.id}
            onRowClick={canEditVendorOps ? openEditVendor : undefined}
            clientPagination
            defaultPageSize={10}
          />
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

      {/* Add / Edit Vendor Full-Screen Form */}
      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditingVendor(null);
        }}
        title={editingVendor ? 'Edit Vendor' : 'Add Vendor'}
        subtitle="Set up vendor details, select which products they supply, and enter each item's pack weight & supply price"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => {
                setDrawerOpen(false);
                setEditingVendor(null);
              }}
              className="rounded-xl border border-hills-border bg-white px-5 py-2.5 text-sm font-medium text-hills-text hover:bg-hills-subtle"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="vendor-editor-form"
              disabled={savingVendor}
              className="rounded-xl bg-hills-green px-6 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
            >
              {savingVendor
                ? 'Saving...'
                : editingVendor
                  ? 'Save Vendor Changes'
                  : 'Create Vendor Account'}
            </button>
          </div>
        }
      >
        <form
          id="vendor-editor-form"
          onSubmit={handleSaveVendor}
          autoComplete="off"
          className="space-y-6"
        >
          {/* Basic Vendor Identity & Portal Login */}
          <section className="space-y-4">
            <div>
              <h3 className="text-sm font-bold text-hills-text">Vendor Details &amp; Sign-In</h3>
              <p className="text-xs text-hills-secondary">
                Vendors sign in on the Vendor Panel (/vendor) using their phone number or email.
              </p>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="v-name" className="block text-sm font-medium text-hills-text">
                  Vendor Name *
                </label>
                <input
                  id="v-name"
                  name="vendor-display-name"
                  type="text"
                  autoComplete="off"
                  required
                  value={vendorName}
                  onChange={(e) => setVendorName(e.target.value)}
                  placeholder="e.g. Ramesh Patel / Green Valley Farm"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-phone" className="block text-sm font-medium text-hills-text">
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
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-email" className="block text-sm font-medium text-hills-text">
                  Email (optional)
                </label>
                <input
                  id="v-email"
                  name="vendor-contact-email"
                  type="email"
                  autoComplete="off"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vendor@example.com"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="v-pass" className="block text-sm font-medium text-hills-text">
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
                    className="w-full rounded-xl border border-hills-border bg-white py-2.5 pl-3.5 pr-10 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted hover:text-hills-text"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Products Supplied by This Vendor — Category Selector + Dynamic Weight & Price Builder */}
          <section className="rounded-2xl border border-emerald-200 bg-hills-green-soft/35 p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Package className="mt-0.5 h-5 w-5 shrink-0 text-hills-green" />
                <div>
                  <h3 className="text-sm font-bold text-hills-text">
                    Which Products Will This Vendor Supply? *
                  </h3>
                  <p className="text-xs text-hills-secondary">
                    Tap the product categories below — Price &amp; Weight rows will open automatically
                    for each selected product.
                  </p>
                </div>
              </div>
              <span className="rounded-full border border-emerald-200 bg-white px-2.5 py-0.5 text-xs font-semibold text-hills-green">
                {selectedCategories.length} selected · {suppliedRows.length}{' '}
                {suppliedRows.length === 1 ? 'item' : 'items'}
              </span>
            </div>

            {/* Category Toggle Buttons */}
            <div className="flex flex-wrap gap-2">
              {VENDOR_PRODUCT_CATEGORIES.map((category) => {
                const active = selectedCategories.includes(category);
                return (
                  <button
                    key={category}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleProductCategory(category)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition sm:text-sm ${
                      active
                        ? 'border-hills-green bg-hills-green text-white shadow-sm'
                        : 'border-hills-border bg-white text-hills-text hover:border-hills-green/60 hover:bg-hills-green-soft/50'
                    }`}
                  >
                    {active ? <Check className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5 text-hills-green" />}
                    <span>{VENDOR_PRODUCT_CATEGORY_LABELS[category] ?? category}</span>
                  </button>
                );
              })}
            </div>

            {/* Dynamic Weight & Price Rows Opened Per Selected Category */}
            {selectedCategories.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-300 bg-white/80 px-4 py-5 text-center text-xs text-hills-secondary">
                Select one or more product categories above (e.g., <strong>Milk</strong>,{' '}
                <strong>Desi Ghee</strong>, <strong>Vegetables</strong>, <strong>Fruits</strong>, or{' '}
                <strong>Seasonal Fruits</strong>) to set their supply weight and price.
              </div>
            ) : (
              <div className="space-y-3.5">
                {selectedCategories.map((category) => {
                  const categoryRows = suppliedRows.filter((r) => r.category === category);
                  const presets = VENDOR_WEIGHT_PRESETS[category] ?? ['1 kg'];
                  const categoryTitle = VENDOR_PRODUCT_CATEGORY_LABELS[category] ?? category;
                  return (
                    <div
                      key={category}
                      className="rounded-xl border border-hills-border bg-white p-4 space-y-3 shadow-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hills-border/70 pb-2.5">
                        <div className="flex items-center gap-2">
                          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-hills-green-soft text-xs font-bold text-hills-green">
                            {categoryRows.length}
                          </span>
                          <span className="text-sm font-bold text-hills-text">
                            {categoryTitle} — Price &amp; Weight
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => addProductRowForCategory(category)}
                          className="inline-flex items-center gap-1 rounded-lg border border-hills-green/40 bg-hills-green-soft/70 px-2.5 py-1 text-xs font-semibold text-hills-green hover:bg-hills-green hover:text-white transition"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Add Price &amp; Weight
                        </button>
                      </div>

                      <div className="space-y-3">
                        {categoryRows.map((row) => (
                          <div
                            key={row.uid}
                            className="grid grid-cols-1 gap-3 rounded-xl border border-hills-border/80 bg-hills-canvas/40 p-3 md:grid-cols-12 md:items-end"
                          >
                            <div className="md:col-span-4">
                              <label className="block text-xs font-medium text-hills-secondary">
                                Product / Variety Name *
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={120}
                                value={row.productName}
                                onChange={(e) =>
                                  updateProductRow(row.uid, { productName: e.target.value })
                                }
                                placeholder={`e.g. ${VENDOR_CATEGORY_DEFAULT_PRODUCT_NAMES[category]}`}
                                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                              />
                            </div>

                            <div className={row.weightPreset === '__CUSTOM__' ? 'md:col-span-2' : 'md:col-span-4'}>
                              <label className="block text-xs font-medium text-hills-secondary">
                                Weight / Pack Size *
                              </label>
                              <select
                                value={row.weightPreset}
                                onChange={(e) =>
                                  updateProductRow(row.uid, {
                                    weightPreset: e.target.value,
                                    ...(e.target.value !== '__CUSTOM__' ? { customWeight: '' } : {}),
                                  })
                                }
                                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                              >
                                {presets.map((preset) => (
                                  <option key={preset} value={preset}>
                                    {preset}
                                  </option>
                                ))}
                                <option value="__CUSTOM__">Custom weight...</option>
                              </select>
                            </div>

                            {row.weightPreset === '__CUSTOM__' ? (
                              <div className="md:col-span-2">
                                <label className="block text-xs font-medium text-hills-secondary">
                                  Custom Weight *
                                </label>
                                <input
                                  type="text"
                                  required
                                  maxLength={60}
                                  value={row.customWeight}
                                  onChange={(e) =>
                                    updateProductRow(row.uid, { customWeight: e.target.value })
                                  }
                                  placeholder="e.g. 750 g / 10 kg"
                                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                                />
                              </div>
                            ) : null}

                            <div className="md:col-span-3">
                              <label className="block text-xs font-medium text-hills-secondary">
                                Supply Price (₹) *
                              </label>
                              <input
                                type="number"
                                required
                                min="0"
                                step="0.01"
                                value={row.priceRs}
                                onChange={(e) =>
                                  updateProductRow(row.uid, { priceRs: e.target.value })
                                }
                                placeholder="e.g. 55"
                                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm tabular-nums"
                              />
                            </div>

                            <div className="flex justify-end md:col-span-1">
                              <button
                                type="button"
                                onClick={() => removeProductRow(row.uid)}
                                aria-label={`Remove ${row.productName}`}
                                title="Remove row"
                                className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-red-200 bg-red-50 text-hills-danger hover:bg-red-100"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Vendor Location Section */}
          <section className="rounded-2xl border border-hills-border bg-hills-canvas/50 p-4 sm:p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <MapPin className="h-4 w-4 text-hills-green" />
                <span className="text-sm font-bold text-hills-text">
                  Vendor Location
                </span>
              </div>
              <button
                type="button"
                onClick={handlePinGps}
                disabled={pinningGps}
                className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3 py-1.5 text-xs font-semibold text-hills-text hover:bg-hills-subtle disabled:opacity-60"
              >
                <MapPin className="h-3.5 w-3.5 text-hills-green" />
                {pinningGps ? 'Detecting...' : 'Pin Current GPS'}
              </button>
            </div>
            <div>
              <label htmlFor="v-location-address" className="block text-xs font-medium text-hills-secondary">
                Farm / Shop Address (optional)
              </label>
              <input
                id="v-location-address"
                type="text"
                value={locationAddress}
                onChange={(e) => setLocationAddress(e.target.value)}
                placeholder="Plot 12, SG Highway Farm Hub, Ahmedabad"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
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
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm"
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
          </section>

          {editingVendor ? (
            <label className="flex items-center gap-2.5 rounded-xl border border-hills-border bg-hills-canvas/40 px-4 py-3 text-sm font-medium text-hills-text">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="h-4 w-4 rounded border-hills-border text-hills-green focus:ring-hills-green"
              />
              Active Vendor Account (can sign in to Vendor Panel)
            </label>
          ) : null}
        </form>
      </SlideOverDrawer>
    </div>
  );
}
