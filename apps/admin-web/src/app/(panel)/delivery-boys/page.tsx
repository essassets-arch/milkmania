'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Droplets,
  Eye,
  EyeOff,
  FileText,
  IdCard,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { deliveryBoysApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import type { DeliveryBoyDto } from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

function DeliveryBoysInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();

  const searchQuery = searchParams.get('search') ?? '';
  const activeFilter = (searchParams.get('isActive') ?? '') as '' | 'true' | 'false';
  const sortBy = (searchParams.get('sortBy') ?? 'createdAt') as
    | 'createdAt'
    | 'fullName'
    | 'isActive';
  const sortOrder = (searchParams.get('sortOrder') ?? 'desc') as 'asc' | 'desc';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);
  const limit = Math.min(100, Math.max(1, Number(searchParams.get('limit') ?? '25') || 25));

  const updateParams = useCallback(
    (updates: Record<string, string | number | undefined>) => {
      const sp = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        if (v === undefined || v === '' || (k === 'page' && v === 1)) {
          sp.delete(k);
        } else {
          sp.set(k, String(v));
        }
      }
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname);
    },
    [pathname, router, searchParams],
  );

  const [rows, setRows] = useState<DeliveryBoyDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<DeliveryBoyDto | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [employeeCode, setEmployeeCode] = useState('');
  const [vehicleType, setVehicleType] = useState('');
  const [vehicleNumber, setVehicleNumber] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [aadhaarNumber, setAadhaarNumber] = useState('');
  const [panNumber, setPanNumber] = useState('');
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [panFile, setPanFile] = useState<File | null>(null);
  const [removingDoc, setRemovingDoc] = useState<'aadhaar' | 'pan' | null>(null);
  const [docPreview, setDocPreview] = useState<{
    url: string;
    title: string;
    isPdf: boolean;
  } | null>(null);
  const [salaryMode, setSalaryMode] = useState<'PER_LITRE' | 'PERCENTAGE'>('PER_LITRE');
  const [ratePerLitreRs, setRatePerLitreRs] = useState('12');
  const [commissionPct, setCommissionPct] = useState('10');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [deleteTarget, setDeleteTarget] = useState<DeliveryBoyDto | null>(null);
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);

  const loadBoys = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await deliveryBoysApi.list(
          {
            page,
            limit,
            search: searchQuery || undefined,
            isActive: activeFilter || undefined,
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
            : 'Could not load delivery partners right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [page, limit, searchQuery, activeFilter, sortBy, sortOrder],
  );

  useEffect(() => {
    const c = new AbortController();
    void loadBoys(c.signal);
    return () => c.abort();
  }, [loadBoys]);

  useEffect(() => {
    return () => {
      if (docPreview?.url) URL.revokeObjectURL(docPreview.url);
    };
  }, [docPreview]);

  const openCreate = () => {
    setEditing(null);
    setFullName('');
    setPhone('');
    setEmail('');
    setPassword('');
    setShowPassword(false);
    setEmployeeCode('');
    setVehicleType('');
    setVehicleNumber('');
    setBloodGroup('');
    setEmergencyContactName('');
    setEmergencyContactPhone('');
    setAddress('');
    setAadhaarNumber('');
    setPanNumber('');
    setAadhaarFile(null);
    setPanFile(null);
    setSalaryMode('PER_LITRE');
    setRatePerLitreRs('12');
    setCommissionPct('10');
    setIsActive(true);
    setDrawerOpen(true);
  };

  const openEdit = (boy: DeliveryBoyDto) => {
    setEditing(boy);
    setFullName(boy.fullName);
    setPhone(boy.phone);
    setEmail(boy.email ?? '');
    setPassword('');
    setShowPassword(false);
    setEmployeeCode(boy.employeeCode ?? '');
    setVehicleType(boy.vehicleType ?? '');
    setVehicleNumber(boy.vehicleNumber ?? '');
    setBloodGroup(boy.bloodGroup ?? '');
    setEmergencyContactName(boy.emergencyContactName ?? '');
    setEmergencyContactPhone(boy.emergencyContactPhone ?? '');
    setAddress(boy.address ?? '');
    setAadhaarNumber(boy.aadhaarNumber ?? '');
    setPanNumber(boy.panNumber ?? '');
    setAadhaarFile(null);
    setPanFile(null);
    setSalaryMode(boy.salaryMode ?? 'PER_LITRE');
    setRatePerLitreRs(String(((boy.ratePerLitreMinor ?? 1200) / 100).toFixed(2).replace(/\.00$/, '')));
    setCommissionPct(String(((boy.commissionBps ?? 1000) / 100).toFixed(2).replace(/\.00$/, '')));
    setIsActive(boy.isActive);
    setDrawerOpen(true);
  };

  const handleViewDocument = async (
    boy: DeliveryBoyDto,
    docType: 'aadhaar' | 'pan',
  ) => {
    try {
      const blob = await deliveryBoysApi.getDocumentBlob(boy.id, docType);
      const url = URL.createObjectURL(blob);
      const isPdf = blob.type === 'application/pdf';
      if (docPreview?.url) URL.revokeObjectURL(docPreview.url);
      setDocPreview({
        url,
        title: `${boy.fullName} — ${docType === 'aadhaar' ? 'Aadhaar Card' : 'PAN Card'}`,
        isPdf,
      });
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not open this document right now.',
        'error',
      );
    }
  };

  const handleRemoveDocument = async (docType: 'aadhaar' | 'pan') => {
    if (!editing || removingDoc) return;
    setRemovingDoc(docType);
    try {
      const updated = await deliveryBoysApi.deleteDocument(editing.id, docType);
      setEditing(updated);
      showToast(
        `Removed ${docType === 'aadhaar' ? 'Aadhaar Card' : 'PAN Card'} document.`,
      );
      await loadBoys();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not remove document.',
        'error',
      );
    } finally {
      setRemovingDoc(null);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingRef.current || saving) return;

    if (!editing && password.length < 10) {
      showToast('Please set a password with at least 10 characters.', 'error');
      return;
    }
    if (editing && password && password.length < 10) {
      showToast('New password must be at least 10 characters.', 'error');
      return;
    }

    const cleanAadhaar = aadhaarNumber.replace(/\s+/g, '').trim();
    if (cleanAadhaar && !/^\d{12}$/.test(cleanAadhaar)) {
      showToast('Aadhaar number must be exactly 12 digits.', 'error');
      return;
    }

    const cleanPan = panNumber.replace(/\s+/g, '').trim().toUpperCase();
    if (cleanPan && !/^[A-Z]{5}\d{4}[A-Z]$/.test(cleanPan)) {
      showToast('PAN number must be 10 characters (e.g. ABCDE1234F).', 'error');
      return;
    }

    const parsedRateMinor = Math.max(0, Math.round((Number(ratePerLitreRs) || 0) * 100));
    const parsedCommissionBps = Math.min(10000, Math.max(0, Math.round((Number(commissionPct) || 0) * 100)));

    savingRef.current = true;
    setSaving(true);
    try {
      let saved: DeliveryBoyDto;
      if (editing) {
        saved = await deliveryBoysApi.update(editing.id, {
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || null,
          ...(password ? { password } : {}),
          employeeCode: employeeCode.trim() || undefined,
          vehicleType: vehicleType.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          bloodGroup: bloodGroup || null,
          emergencyContactName: emergencyContactName.trim() || null,
          emergencyContactPhone: emergencyContactPhone.trim() || null,
          address: address.trim() || null,
          aadhaarNumber: cleanAadhaar || null,
          panNumber: cleanPan || null,
          salaryMode,
          ratePerLitreMinor: parsedRateMinor,
          commissionBps: parsedCommissionBps,
          isActive,
        });
      } else {
        saved = await deliveryBoysApi.create({
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim() || undefined,
          password,
          employeeCode: employeeCode.trim() || undefined,
          vehicleType: vehicleType.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          bloodGroup: bloodGroup || undefined,
          emergencyContactName: emergencyContactName.trim() || undefined,
          emergencyContactPhone: emergencyContactPhone.trim() || undefined,
          address: address.trim() || undefined,
          aadhaarNumber: cleanAadhaar || undefined,
          panNumber: cleanPan || undefined,
          salaryMode,
          ratePerLitreMinor: parsedRateMinor,
          commissionBps: parsedCommissionBps,
          isActive,
        });
      }

      const uploadErrors: string[] = [];
      if (aadhaarFile) {
        try {
          saved = await deliveryBoysApi.uploadDocument(saved.id, 'aadhaar', aadhaarFile);
        } catch (err) {
          uploadErrors.push(
            `Aadhaar upload failed: ${err instanceof ApiClientError ? err.userMessage : 'please try again'}`,
          );
        }
      }
      if (panFile) {
        try {
          saved = await deliveryBoysApi.uploadDocument(saved.id, 'pan', panFile);
        } catch (err) {
          uploadErrors.push(
            `PAN upload failed: ${err instanceof ApiClientError ? err.userMessage : 'please try again'}`,
          );
        }
      }

      if (uploadErrors.length > 0) {
        showToast(
          `Saved "${saved.fullName}", but ${uploadErrors.join('; ')}.`,
          'error',
        );
      } else {
        showToast(
          editing
            ? `Updated "${saved.fullName}".`
            : `Added delivery partner "${saved.fullName}".`,
        );
      }

      setAadhaarFile(null);
      setPanFile(null);
      setDrawerOpen(false);
      await loadBoys();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save delivery partner.',
        'error',
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || deletingRef.current || deleting) return;
    deletingRef.current = true;
    setDeleting(true);
    try {
      await deliveryBoysApi.deactivate(deleteTarget.id);
      showToast(`Deleted "${deleteTarget.fullName}".`);
      setDeleteTarget(null);
      setDrawerOpen(false);
      await loadBoys();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not delete delivery partner.',
        'error',
      );
    } finally {
      deletingRef.current = false;
      setDeleting(false);
    }
  };

  const chips: ActiveFilterChip[] = [];
  if (activeFilter) {
    chips.push({
      key: 'active',
      label: activeFilter === 'true' ? 'Active only' : 'Inactive only',
      onRemove: () => updateParams({ isActive: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<DeliveryBoyDto>[] = [
    {
      key: 'partner',
      header: 'Delivery Partner',
      sortKey: 'fullName',
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.fullName}</p>
          <p className="text-xs text-hills-secondary">
            {row.phone} {row.employeeCode ? `· ${row.employeeCode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'vehicle',
      header: 'Vehicle',
      render: (row) => (
        <div>
          <p className="text-sm text-hills-text">{row.vehicleType || '—'}</p>
          <p className="text-xs text-hills-muted">{row.vehicleNumber || '—'}</p>
        </div>
      ),
    },
    {
      key: 'kyc',
      header: 'Blood & ID Proof',
      render: (row) => (
        <div className="flex flex-wrap items-center gap-1.5">
          {row.bloodGroup ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">
              <Droplets className="h-3 w-3" />
              {row.bloodGroup}
            </span>
          ) : (
            <span className="text-xs text-hills-muted">—</span>
          )}
          {row.hasAadhaarImage ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleViewDocument(row, 'aadhaar');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-hills-border bg-white px-2 py-0.5 text-[11px] font-medium text-hills-green hover:bg-hills-subtle"
            >
              <IdCard className="h-3 w-3" />
              Aadhaar
            </button>
          ) : null}
          {row.hasPanImage ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleViewDocument(row, 'pan');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-hills-border bg-white px-2 py-0.5 text-[11px] font-medium text-hills-green hover:bg-hills-subtle"
            >
              <FileText className="h-3 w-3" />
              PAN
            </button>
          ) : null}
        </div>
      ),
    },
    {
      key: 'salary',
      header: 'Salary Rate',
      render: (row) => (
        <span className="text-xs font-medium text-hills-text">
          {row.salaryMode === 'PERCENTAGE'
            ? `${((row.commissionBps ?? 1000) / 100).toFixed(1)}% of sales`
            : `₹${((row.ratePerLitreMinor ?? 1200) / 100).toFixed(0)} / litre`}
        </span>
      ),
    },
    {
      key: 'assigned',
      header: 'Assigned Routes',
      align: 'right',
      render: (row) => (
        <span className="text-xs text-hills-secondary">
          {row._count.assignedZones} areas · {row._count.assignedCustomers} customers
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'isActive',
      render: (row) => (
        <StatusBadge
          label={row.isActive ? 'Active' : 'Inactive'}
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
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openEdit(row);
            }}
            className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
          >
            Edit
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setDeleteTarget(row);
            }}
            aria-label={`Delete ${row.fullName}`}
            className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-hills-danger hover:bg-red-100"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Delivery Partners
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Manage delivery boys, vehicle details, and active portal accounts
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
        >
          <Plus className="h-4 w-4" />
          Add Delivery Partner
        </button>
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={(val) => updateParams({ search: val || undefined, page: 1 })}
        searchPlaceholder="Search by name, phone, code, or vehicle number..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <select
          aria-label="Filter by status"
          value={activeFilter}
          onChange={(e) =>
            updateParams({ isActive: e.target.value || undefined, page: 1 })
          }
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none"
        >
          <option value="">All partners</option>
          <option value="true">Active</option>
          <option value="false">Inactive</option>
        </select>
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadBoys()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={5} cols={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No delivery partners found"
          description="Add delivery partners so you can assign delivery areas and daily milk routes."
          actionLabel="Add Delivery Partner"
          onAction={openCreate}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={openEdit}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={(key) =>
            updateParams({
              sortBy: key,
              sortOrder: sortBy === key && sortOrder === 'desc' ? 'asc' : 'desc',
              page: 1,
            })
          }
          meta={meta}
          onPageChange={(p) => updateParams({ page: p })}
          onLimitChange={(l) => updateParams({ limit: l, page: 1 })}
        />
      )}

      <SlideOverDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing ? `Edit ${editing.fullName}` : 'Add Delivery Partner'}
        subtitle="Delivery partners sign in on the Delivery Mobile App with their phone or email"
        footer={
          editing ? (
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setDeleteTarget(editing)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </button>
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
            <label htmlFor="boy-name" className="block text-sm font-medium">
              Full Name <span className="text-hills-danger">*</span>
            </label>
            <input
              id="boy-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="boy-phone" className="block text-sm font-medium">
                Phone <span className="text-hills-danger">*</span>
              </label>
              <input
                id="boy-phone"
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919000000011"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="boy-email" className="block text-sm font-medium">
                Email (optional)
              </label>
              <input
                id="boy-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="boy-password" className="block text-sm font-medium">
              {editing ? 'Reset Password (optional)' : 'Password * (min 10 chars)'}
            </label>
            <div className="relative mt-1">
              <input
                id="boy-password"
                type={showPassword ? 'text' : 'password'}
                required={!editing}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={editing ? 'Leave blank to keep current password' : 'Min 10 characters'}
                className="w-full rounded-xl border border-hills-border py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted hover:text-hills-text"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="boy-code" className="block text-xs font-medium">
                Partner Code
              </label>
              <input
                id="boy-code"
                type="text"
                value={employeeCode}
                onChange={(e) => setEmployeeCode(e.target.value)}
                placeholder="Auto if blank"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="boy-vtype" className="block text-xs font-medium">
                Vehicle Type
              </label>
              <input
                id="boy-vtype"
                type="text"
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                placeholder="Two-Wheeler"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="boy-vnum" className="block text-xs font-medium">
                Vehicle Number
              </label>
              <input
                id="boy-vnum"
                type="text"
                value={vehicleNumber}
                onChange={(e) => setVehicleNumber(e.target.value)}
                placeholder="MH-12-..."
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Personal Details & ID Proof (KYC) */}
          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-3">
            <div className="flex items-center gap-1.5">
              <IdCard className="h-4 w-4 text-hills-green" />
              <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
                Personal Details & ID Proof (Optional)
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label htmlFor="boy-blood" className="block text-xs font-medium">
                  Blood Group
                </label>
                <select
                  id="boy-blood"
                  value={bloodGroup}
                  onChange={(e) => setBloodGroup(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="">Select</option>
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="boy-em-name" className="block text-xs font-medium">
                  Emergency Contact
                </label>
                <input
                  id="boy-em-name"
                  type="text"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  placeholder="Family member name"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="boy-em-phone" className="block text-xs font-medium">
                  Emergency Phone
                </label>
                <input
                  id="boy-em-phone"
                  type="tel"
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  placeholder="+91..."
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="boy-address" className="block text-xs font-medium">
                Home Address
              </label>
              <input
                id="boy-address"
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="House / Street / Area"
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              />
            </div>

            {/* Aadhaar Card */}
            <div className="rounded-xl border border-hills-border bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="boy-aadhaar-num" className="text-xs font-semibold text-hills-text">
                  Aadhaar Card
                </label>
                {editing?.hasAadhaarImage ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleViewDocument(editing, 'aadhaar')}
                      className="rounded-md border border-hills-border px-2 py-0.5 text-xs font-medium text-hills-green hover:bg-hills-subtle"
                    >
                      View Uploaded
                    </button>
                    <button
                      type="button"
                      disabled={removingDoc === 'aadhaar'}
                      onClick={() => void handleRemoveDocument('aadhaar')}
                      className="rounded-md border border-red-200 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {removingDoc === 'aadhaar' ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                ) : null}
              </div>
              <input
                id="boy-aadhaar-num"
                type="text"
                inputMode="numeric"
                maxLength={14}
                value={aadhaarNumber}
                onChange={(e) => setAadhaarNumber(e.target.value)}
                placeholder="12-digit Aadhaar number (optional)"
                className="w-full rounded-lg border border-hills-border px-3 py-1.5 text-sm"
              />
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-secondary hover:bg-hills-subtle">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  {aadhaarFile
                    ? aadhaarFile.name
                    : editing?.hasAadhaarImage
                      ? 'Replace Aadhaar image or PDF'
                      : 'Upload Aadhaar image or PDF (JPG, PNG, WebP, PDF)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => setAadhaarFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {/* PAN Card */}
            <div className="rounded-xl border border-hills-border bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="boy-pan-num" className="text-xs font-semibold text-hills-text">
                  PAN Card
                </label>
                {editing?.hasPanImage ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleViewDocument(editing, 'pan')}
                      className="rounded-md border border-hills-border px-2 py-0.5 text-xs font-medium text-hills-green hover:bg-hills-subtle"
                    >
                      View Uploaded
                    </button>
                    <button
                      type="button"
                      disabled={removingDoc === 'pan'}
                      onClick={() => void handleRemoveDocument('pan')}
                      className="rounded-md border border-red-200 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {removingDoc === 'pan' ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                ) : null}
              </div>
              <input
                id="boy-pan-num"
                type="text"
                maxLength={10}
                value={panNumber}
                onChange={(e) => setPanNumber(e.target.value.toUpperCase())}
                placeholder="10-character PAN (e.g. ABCDE1234F)"
                className="w-full rounded-lg border border-hills-border px-3 py-1.5 text-sm uppercase"
              />
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-secondary hover:bg-hills-subtle">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  {panFile
                    ? panFile.name
                    : editing?.hasPanImage
                      ? 'Replace PAN image or PDF'
                      : 'Upload PAN image or PDF (JPG, PNG, WebP, PDF)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => setPanFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>
          </div>

          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
              Partner Salary Rule
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="boy-sal-mode" className="block text-xs font-medium">
                  Calculation Method
                </label>
                <select
                  id="boy-sal-mode"
                  value={salaryMode}
                  onChange={(e) => setSalaryMode(e.target.value as 'PER_LITRE' | 'PERCENTAGE')}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="PER_LITRE">Per Litre Delivered (e.g. ₹12/L)</option>
                  <option value="PERCENTAGE">Percentage of Delivered Value</option>
                </select>
              </div>
              {salaryMode === 'PER_LITRE' ? (
                <div>
                  <label htmlFor="boy-rate-ltr" className="block text-xs font-medium">
                    Rate per Litre (₹)
                  </label>
                  <input
                    id="boy-rate-ltr"
                    type="number"
                    min="0"
                    step="0.5"
                    value={ratePerLitreRs}
                    onChange={(e) => setRatePerLitreRs(e.target.value)}
                    placeholder="12"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="boy-comm-pct" className="block text-xs font-medium">
                    Commission (%)
                  </label>
                  <input
                    id="boy-comm-pct"
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={commissionPct}
                    onChange={(e) => setCommissionPct(e.target.value)}
                    placeholder="10"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
              )}
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-hills-border text-hills-green"
            />
            Active partner account
          </label>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {saving ? 'Saving...' : editing ? 'Save Changes' : 'Add Delivery Partner'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleDelete()}
        isSubmitting={deleting}
        title={`Delete "${deleteTarget?.fullName ?? ''}"?`}
        description="This will remove the delivery partner from the active list and revoke their Delivery App access."
        confirmLabel="Delete"
        tone="danger"
      />

      {/* Authenticated KYC Document Preview Modal */}
      {docPreview ? (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center bg-hills-text/60 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl rounded-2xl bg-white p-4 shadow-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-hills-text">{docPreview.title}</p>
              <div className="flex items-center gap-2">
                <a
                  href={docPreview.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border border-hills-border px-2.5 py-1 text-xs font-medium text-hills-green hover:bg-hills-subtle"
                >
                  Open Full Size
                </a>
                <button
                  type="button"
                  onClick={() => {
                    URL.revokeObjectURL(docPreview.url);
                    setDocPreview(null);
                  }}
                  className="rounded-lg border border-hills-border px-2.5 py-1 text-xs font-medium hover:bg-hills-subtle"
                >
                  Close
                </button>
              </div>
            </div>
            {docPreview.isPdf ? (
              <iframe
                src={docPreview.url}
                title={docPreview.title}
                className="h-[70vh] w-full rounded-xl border border-hills-border bg-hills-canvas"
              />
            ) : (
              <img
                src={docPreview.url}
                alt={docPreview.title}
                className="max-h-[70vh] w-full rounded-xl bg-hills-canvas object-contain"
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default function DeliveryBoysPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={5} cols={5} />}>
      <DeliveryBoysInner />
    </Suspense>
  );
}
