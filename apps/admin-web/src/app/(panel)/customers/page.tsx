'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Calendar,
  Check,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  MapPin,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { CustomerApprovalStatus } from '@milkmania/shared';
import {
  customersApi,
  deliveryBoysApi,
  milkPouchesApi,
  zonesApi,
} from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { APPROVAL_STATUS_LABELS, formatSubmissionSource } from '@/lib/copy';
import { downloadCsv } from '@/lib/csv';
import {
  formatBalanceLabel,
  formatInrFromMinor,
  formatIstDateTime,
  formatLitresFromMl,
  getTodayIst,
} from '@/lib/format';
import type {
  CustomerCalendarMonthDto,
  CustomerDto,
  DeliveryBoyDto,
  DeliveryZoneDto,
  MilkPouchDto,
} from '@/lib/types';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge, approvalTone } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const STATUS_TABS: Array<{
  key: string;
  approvalStatus?: CustomerApprovalStatus;
  isActive?: 'true' | 'false';
  label: string;
}> = [
  { key: 'ALL', label: 'All' },
  { key: 'ACTIVE', approvalStatus: 'APPROVED', isActive: 'true', label: 'Active' },
  { key: 'INACTIVE', approvalStatus: 'APPROVED', isActive: 'false', label: 'Inactive' },
  { key: 'PENDING', approvalStatus: 'PENDING_APPROVAL', label: 'Waiting for approval' },
  { key: 'REJECTED', approvalStatus: 'REJECTED', label: 'Not approved' },
];

function getCustomerStatusMeta(
  c: Pick<CustomerDto, 'approvalStatus' | 'approvalStatusLabel' | 'isActive'>,
): {
  label: string;
  tone: ReturnType<typeof approvalTone>;
} {
  if (c.approvalStatus === 'APPROVED') {
    return c.isActive
      ? { label: 'Active', tone: 'green' }
      : { label: 'Inactive', tone: 'neutral' };
  }
  return {
    label: APPROVAL_STATUS_LABELS[c.approvalStatus] ?? c.approvalStatusLabel,
    tone: approvalTone(c.approvalStatus),
  };
}

function CustomersInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateCustomer = canWrite('admin_customers');
  const canEditCustomer = canEdit('admin_customers');
  const canDeleteCustomer = canDelete('admin_customers');

  const statusFilter = (searchParams.get('approvalStatus') ?? '') as
    | ''
    | CustomerApprovalStatus;
  const activeFilter = (searchParams.get('isActive') ?? '') as '' | 'true' | 'false';
  const searchQuery = searchParams.get('search') ?? '';
  const zoneFilter = searchParams.get('zoneId') ?? '';
  const boyFilter = searchParams.get('deliveryBoyId') ?? '';
  const sortBy = (searchParams.get('sortBy') ?? 'createdAt') as
    | 'createdAt'
    | 'fullName'
    | 'approvalStatus'
    | 'balanceMinor';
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

  const [rows, setRows] = useState<CustomerDto[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [zones, setZones] = useState<DeliveryZoneDto[]>([]);
  const [boys, setBoys] = useState<DeliveryBoyDto[]>([]);
  const [pouches, setPouches] = useState<MilkPouchDto[]>([]);
  const [planQty, setPlanQty] = useState<Record<string, number>>({});
  const [savingPlan, setSavingPlan] = useState(false);
  const [autoAssigning, setAutoAssigning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Selected customer drawer state
  const [selected, setSelected] = useState<CustomerDto | null>(null);
  const [approveZoneId, setApproveZoneId] = useState('');
  const [approveBoyId, setApproveBoyId] = useState('');
  const [editMode, setEditMode] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editPincode, setEditPincode] = useState('');
  const [editPinHint, setEditPinHint] = useState<{
    tone: 'green' | 'amber';
    text: string;
  } | null>(null);
  const [editZoneId, setEditZoneId] = useState('');
  const [editBoyId, setEditBoyId] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [togglingCustomerId, setTogglingCustomerId] = useState<string | null>(null);
  const [actionBusy, setActionBusy] = useState(false);
  const actionBusyRef = useRef(false);

  // Monthly calendar preview inside drawer
  const todayParts = useMemo(() => {
    const [y, m] = getTodayIst().split('-');
    return { year: Number(y), month: Number(m) };
  }, []);
  const [calYear, setCalYear] = useState(todayParts.year);
  const [calMonth, setCalMonth] = useState(todayParts.month);
  const [calendarData, setCalendarData] = useState<CustomerCalendarMonthDto | null>(
    null,
  );
  const [calendarLoading, setCalendarLoading] = useState(false);

  // Reject / Delete dialogs
  const [rejectOpen, setRejectOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  // Create customer drawer
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newAddress, setNewAddress] = useState('');
  const [newPincode, setNewPincode] = useState('');
  const [newPinChecking, setNewPinChecking] = useState(false);
  const [newPinHint, setNewPinHint] = useState<{
    tone: 'green' | 'amber';
    text: string;
  } | null>(null);
  const [newLat, setNewLat] = useState('');
  const [newLng, setNewLng] = useState('');
  const [newZoneId, setNewZoneId] = useState('');
  const [newBoyId, setNewBoyId] = useState('');
  const [creating, setCreating] = useState(false);
  const creatingRef = useRef(false);

  const loadLookups = useCallback(async (signal?: AbortSignal) => {
    try {
      const [zRes, bRes, pRes] = await Promise.all([
        zonesApi.list({ isActive: 'true', limit: 100 }, signal),
        deliveryBoysApi.list({ isActive: 'true', limit: 100 }, signal),
        milkPouchesApi.list({ activeOnly: 'true', limit: 100 }, signal),
      ]);
      setZones(zRes.items);
      setBoys(bRes.items);
      setPouches(pRes.items);
    } catch {
      // Non-fatal lookup failure
    }
  }, []);

  const loadCustomers = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await customersApi.list(
          {
            page,
            limit,
            search: searchQuery || undefined,
            approvalStatus: statusFilter || undefined,
            isActive: activeFilter || undefined,
            zoneId: zoneFilter || undefined,
            deliveryBoyId: boyFilter || undefined,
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
            : 'Could not load customers right now.',
        );
      } finally {
        setLoading(false);
      }
    },
    [
      page,
      limit,
      searchQuery,
      statusFilter,
      activeFilter,
      zoneFilter,
      boyFilter,
      sortBy,
      sortOrder,
    ],
  );

  useEffect(() => {
    const c1 = new AbortController();
    void loadLookups(c1.signal);
    return () => c1.abort();
  }, [loadLookups]);

  useEffect(() => {
    const c2 = new AbortController();
    void loadCustomers(c2.signal);
    return () => c2.abort();
  }, [loadCustomers]);

  const loadCalendar = useCallback(
    async (customerId: string, year: number, month: number) => {
      setCalendarLoading(true);
      try {
        const res = await customersApi.getCalendar(customerId, year, month);
        setCalendarData(res);
        const map: Record<string, number> = {};
        for (const item of res.defaultPlan ?? []) {
          map[item.milkPouchId] = item.quantity;
        }
        setPlanQty(map);
      } catch {
        setCalendarData(null);
      } finally {
        setCalendarLoading(false);
      }
    },
    [],
  );

  const handleSaveMilkPlan = async () => {
    if (!selected || savingPlan) return;
    setSavingPlan(true);
    try {
      const items = Object.entries(planQty)
        .filter(([, q]) => q > 0)
        .map(([milkPouchId, quantity]) => ({ milkPouchId, quantity }));
      await customersApi.updateMilkPlan(selected.id, items);
      showToast(`Saved daily milk plan for ${selected.fullName}.`);
      await loadCalendar(selected.id, calYear, calMonth);
    } catch (err) {
      showToast(
        err instanceof ApiClientError ? err.userMessage : 'Could not update milk plan.',
        'error',
      );
    } finally {
      setSavingPlan(false);
    }
  };

  const handleAutoAssignPartner = async () => {
    if (!selected || autoAssigning) return;
    setAutoAssigning(true);
    try {
      const res = await customersApi.autoAssignPartner(selected.id);
      const refreshed = await customersApi.getById(selected.id);
      setSelected(refreshed);
      setEditZoneId(refreshed.zoneId ?? '');
      setEditBoyId(refreshed.assignedDeliveryBoyId ?? '');
      const partnerLabel =
        res.assignedDeliveryBoyName ?? refreshed.assignedDeliveryBoy?.fullName;
      const areaLabel = res.zoneName ?? refreshed.zone?.name;
      showToast(
        partnerLabel
          ? `Assigned partner ${partnerLabel}${areaLabel ? ` (${areaLabel})` : ''}.`
          : 'Auto-assigned delivery partner.',
      );
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not auto-assign a delivery partner right now.',
        'error',
      );
    } finally {
      setAutoAssigning(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      `OrganicHILLS-Customers-${getTodayIst()}.csv`,
      [
        'Full Name',
        'Phone',
        'Email',
        'Address',
        'Pincode',
        'Delivery Area',
        'Delivery Partner',
        'Status',
        'Balance (INR)',
      ],
      rows.map((r) => [
        r.fullName,
        r.phone,
        r.email ?? '',
        r.addressLine,
        r.pincode ?? '',
        r.zone?.name ?? '',
        r.assignedDeliveryBoy?.fullName ?? '',
        getCustomerStatusMeta(r).label,
        (r.balanceMinor / 100).toFixed(2),
      ]),
    );
    showToast(`Exported ${rows.length} customer row(s) to CSV.`);
  };

  const openDetail = (c: CustomerDto) => {
    setSelected(c);
    setApproveZoneId(c.zoneId ?? '');
    setApproveBoyId(c.assignedDeliveryBoyId ?? '');
    setEditMode(false);
    setEditName(c.fullName);
    setEditPhone(c.phone);
    setEditAddress(c.addressLine);
    setEditPincode(c.pincode ?? '');
    setEditPinHint(null);
    setEditZoneId(c.zoneId ?? '');
    setEditBoyId(c.assignedDeliveryBoyId ?? '');
    setEditActive(c.isActive);
    setCalYear(todayParts.year);
    setCalMonth(todayParts.month);
    void loadCalendar(c.id, todayParts.year, todayParts.month);
  };

  const handlePincodeLookup = async (
    raw: string,
    mode: 'new' | 'edit',
  ) => {
    const clean = raw.replace(/\D/g, '').slice(0, 6);
    if (mode === 'new') {
      setNewPincode(clean);
      setNewPinHint(null);
    } else {
      setEditPincode(clean);
      setEditPinHint(null);
    }
    if (clean.length !== 6) return;

    if (mode === 'new') setNewPinChecking(true);
    try {
      const res = await zonesApi.checkPincode(clean);
      if (res.serviceable && res.zoneId) {
        if (mode === 'new') {
          setNewZoneId(res.zoneId);
          if (res.assignedDeliveryBoyId) setNewBoyId(res.assignedDeliveryBoyId);
          setNewPinHint({
            tone: 'green',
            text: `Serviceable · Auto-matched area: ${res.zoneName ?? 'Linked Area'}${
              res.assignedDeliveryBoyName ? ` (${res.assignedDeliveryBoyName})` : ''
            }`,
          });
        } else {
          setEditZoneId(res.zoneId);
          if (res.assignedDeliveryBoyId) setEditBoyId(res.assignedDeliveryBoyId);
          setEditPinHint({
            tone: 'green',
            text: `Serviceable · Matched area: ${res.zoneName ?? 'Linked Area'}`,
          });
        }
      } else if (res.serviceable) {
        const hint = {
          tone: 'green' as const,
          text: `Serviceable pincode${res.areaName || res.city ? ` (${res.areaName ?? res.city})` : ''} · Select delivery area below`,
        };
        if (mode === 'new') setNewPinHint(hint);
        else setEditPinHint(hint);
      } else {
        const hint = {
          tone: 'amber' as const,
          text: 'Pincode is not attached to a delivery area yet. You can still assign an area manually.',
        };
        if (mode === 'new') setNewPinHint(hint);
        else setEditPinHint(hint);
      }
    } catch {
      // Non-fatal
    } finally {
      if (mode === 'new') setNewPinChecking(false);
    }
  };

  const handleApprove = async () => {
    if (!selected || actionBusyRef.current || actionBusy) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      const updated = await customersApi.approve(selected.id, {
        zoneId: approveZoneId || undefined,
        assignedDeliveryBoyId: approveBoyId || undefined,
      });
      showToast(`Approved "${updated.fullName}".`);
      setSelected(updated);
      await loadCustomers();
      void loadCalendar(updated.id, calYear, calMonth);
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not approve customer.',
        'error',
      );
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
    }
  };

  const handleReject = async (reason: string) => {
    if (!selected || actionBusyRef.current || actionBusy) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      const updated = await customersApi.reject(selected.id, reason);
      showToast(`Marked "${updated.fullName}" as not approved.`);
      setRejectOpen(false);
      setSelected(updated);
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update approval status.',
        'error',
      );
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
    }
  };

  const handleSetCustomerStatus = async (
    customer: CustomerDto,
    nextActive: boolean,
  ) => {
    if (
      customer.approvalStatus !== 'APPROVED' ||
      customer.isActive === nextActive ||
      togglingCustomerId
    ) {
      return;
    }
    setTogglingCustomerId(customer.id);
    try {
      const updated = await customersApi.update(customer.id, {
        isActive: nextActive,
      });
      setRows((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      if (selected?.id === updated.id) {
        setSelected(updated);
        setEditActive(updated.isActive);
      }
      showToast(
        nextActive
          ? `"${updated.fullName}" is now Active — deliveries and portal sign-in enabled.`
          : `"${updated.fullName}" is now Inactive — deliveries and portal sign-in paused.`,
      );
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not update customer active status.',
        'error',
      );
    } finally {
      setTogglingCustomerId(null);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || actionBusyRef.current || actionBusy) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      const updated = await customersApi.update(selected.id, {
        fullName: editName.trim(),
        phone: editPhone.trim(),
        addressLine: editAddress.trim(),
        pincode: editPincode.trim() || null,
        zoneId: editZoneId || null,
        assignedDeliveryBoyId: editBoyId || null,
        isActive: editActive,
      });
      showToast(`Saved changes for "${updated.fullName}".`);
      setEditMode(false);
      setSelected(updated);
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save customer changes.',
        'error',
      );
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!selected || actionBusyRef.current || actionBusy) return;
    actionBusyRef.current = true;
    setActionBusy(true);
    try {
      await customersApi.remove(selected.id);
      showToast(`Deactivated customer "${selected.fullName}".`);
      setDeleteOpen(false);
      setSelected(null);
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not deactivate customer.',
        'error',
      );
    } finally {
      actionBusyRef.current = false;
      setActionBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRef.current || creating) return;
    const latNum = newLat.trim() ? Number.parseFloat(newLat) : null;
    const lngNum = newLng.trim() ? Number.parseFloat(newLng) : null;
    if ((latNum !== null) !== (lngNum !== null)) {
      showToast('Please enter both latitude and longitude, or leave both empty.', 'error');
      return;
    }

    creatingRef.current = true;
    setCreating(true);
    try {
      const created = await customersApi.create({
        fullName: newName.trim(),
        phone: newPhone.trim(),
        email: newEmail.trim() || undefined,
        password: newPassword || undefined,
        addressLine: newAddress.trim(),
        pincode: newPincode.trim() || undefined,
        latitude: latNum,
        longitude: lngNum,
        zoneId: newZoneId || undefined,
        assignedDeliveryBoyId: newBoyId || undefined,
      });
      showToast(`Added active customer "${created.fullName}".`);
      setCreateOpen(false);
      setNewName('');
      setNewPhone('');
      setNewEmail('');
      setNewPassword('');
      setNewAddress('');
      setNewPincode('');
      setNewPinHint(null);
      setNewLat('');
      setNewLng('');
      setNewZoneId('');
      setNewBoyId('');
      await loadCustomers();
    } catch (err) {
      showToast(
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not add this customer.',
        'error',
      );
    } finally {
      creatingRef.current = false;
      setCreating(false);
    }
  };

  const chips: ActiveFilterChip[] = [];
  if (statusFilter || activeFilter) {
    const chipLabel =
      statusFilter === 'APPROVED' && activeFilter === 'false'
        ? 'Status: Inactive'
        : statusFilter === 'APPROVED' && activeFilter === 'true'
          ? 'Status: Active'
          : activeFilter === 'false'
            ? 'Status: Inactive'
            : activeFilter === 'true'
              ? 'Status: Active'
              : `Status: ${APPROVAL_STATUS_LABELS[statusFilter as CustomerApprovalStatus]}`;
    chips.push({
      key: 'status',
      label: chipLabel,
      onRemove: () =>
        updateParams({ approvalStatus: undefined, isActive: undefined, page: 1 }),
    });
  }
  if (zoneFilter) {
    const zName = zones.find((z) => z.id === zoneFilter)?.name ?? 'Selected area';
    chips.push({
      key: 'zone',
      label: `Area: ${zName}`,
      onRemove: () => updateParams({ zoneId: undefined, page: 1 }),
    });
  }
  if (boyFilter) {
    const bName = boys.find((b) => b.id === boyFilter)?.fullName ?? 'Selected partner';
    chips.push({
      key: 'boy',
      label: `Partner: ${bName}`,
      onRemove: () => updateParams({ deliveryBoyId: undefined, page: 1 }),
    });
  }

  const columns: TableColumn<CustomerDto>[] = [
    {
      key: 'customer',
      header: 'Customer',
      sortKey: 'fullName',
      render: (row) => (
        <div>
          <p className="font-semibold text-hills-text">{row.fullName}</p>
          <p className="text-xs text-hills-secondary">{row.phone}</p>
        </div>
      ),
    },
    {
      key: 'area',
      header: 'Area & Partner',
      sortValue: (row) => row.zone?.name ?? row.assignedDeliveryBoy?.fullName ?? null,
      render: (row) => (
        <div>
          <p className="text-sm text-hills-text">
            {row.zone?.name ?? 'No area assigned'}
          </p>
          <p className="text-xs text-hills-muted">
            {row.assignedDeliveryBoy?.fullName ?? 'No partner assigned'}
            {row.pincode ? ` · ${row.pincode}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'approvalStatus',
      render: (row) => {
        const badge = getCustomerStatusMeta(row);
        return (
          <div className="space-y-1">
            <StatusBadge label={badge.label} tone={badge.tone} />
            <p className="text-[11px] text-hills-muted">
              {formatSubmissionSource(row.submissionSource)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'balance',
      header: 'Balance',
      align: 'right',
      sortKey: 'balanceMinor',
      render: (row) => {
        const bal = formatBalanceLabel(row.balanceMinor);
        return (
          <span
            className={`text-sm font-semibold ${
              bal.tone === 'due'
                ? 'text-hills-danger'
                : bal.tone === 'credit'
                  ? 'text-hills-green'
                  : 'text-hills-secondary'
            }`}
          >
            {bal.label}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div
          className="inline-flex flex-wrap items-center justify-end gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {canEditCustomer && row.approvalStatus === 'APPROVED' ? (
            <div
              role="group"
              aria-label={`Account status for ${row.fullName}`}
              className="inline-flex rounded-lg border border-hills-border bg-white p-0.5"
            >
              <button
                type="button"
                disabled={togglingCustomerId === row.id}
                aria-pressed={row.isActive}
                onClick={() => void handleSetCustomerStatus(row, true)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                  row.isActive
                    ? 'bg-hills-green text-white shadow-sm'
                    : 'text-hills-secondary hover:bg-hills-green-soft hover:text-hills-green'
                }`}
              >
                Active
              </button>
              <button
                type="button"
                disabled={togglingCustomerId === row.id}
                aria-pressed={!row.isActive}
                onClick={() => void handleSetCustomerStatus(row, false)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                  !row.isActive
                    ? 'bg-stone-600 text-white shadow-sm'
                    : 'text-hills-secondary hover:bg-amber-50 hover:text-amber-900'
                }`}
              >
                Inactive
              </button>
            </div>
          ) : null}
          <button
            type="button"
            onClick={() => openDetail(row)}
            className="rounded-lg border border-hills-border bg-white px-3 py-1.5 text-xs font-medium text-hills-text hover:bg-hills-subtle"
          >
            View
          </button>
        </div>
      ),
    },
  ];

  const handleSort = (key: string) => {
    const nextOrder =
      sortBy === key && sortOrder === 'desc' ? 'asc' : 'desc';
    updateParams({ sortBy: key, sortOrder: nextOrder, page: 1 });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-hills-text">
            Customers
          </h1>
          <p className="mt-0.5 text-sm text-hills-secondary">
            Review new customer submissions, assign delivery areas & partners, and check monthly milk calendars
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl border border-hills-border bg-white px-3.5 py-2.5 text-sm font-medium text-hills-text hover:bg-hills-subtle disabled:opacity-50"
          >
            <Download className="h-4 w-4 text-hills-green" />
            Export CSV
          </button>
          {canCreateCustomer ? (
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
            >
              <Plus className="h-4 w-4" />
              Add Customer
            </button>
          ) : null}
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const isSelected =
            (tab.approvalStatus ?? '') === statusFilter &&
            (tab.isActive ?? '') === activeFilter;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() =>
                updateParams({
                  approvalStatus: tab.approvalStatus,
                  isActive: tab.isActive,
                  page: 1,
                })
              }
              className={`rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                isSelected
                  ? 'border-hills-green bg-hills-green text-white'
                  : 'border-hills-border bg-white text-hills-secondary hover:bg-hills-subtle'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <SearchFilterBar
        searchValue={searchQuery}
        onSearchChange={(val) => updateParams({ search: val || undefined, page: 1 })}
        searchPlaceholder="Search by customer name, phone, pincode, or address..."
        chips={chips}
        onClearAll={() => router.replace(pathname)}
      >
        <select
          aria-label="Filter by delivery area"
          value={zoneFilter}
          onChange={(e) => updateParams({ zoneId: e.target.value || undefined, page: 1 })}
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none"
        >
          <option value="">All areas</option>
          {zones.map((z) => (
            <option key={z.id} value={z.id}>
              {z.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by delivery partner"
          value={boyFilter}
          onChange={(e) =>
            updateParams({ deliveryBoyId: e.target.value || undefined, page: 1 })
          }
          className="rounded-lg border border-hills-border bg-white px-3 py-2 text-sm text-hills-text focus:border-hills-green focus:outline-none"
        >
          <option value="">All partners</option>
          {boys.map((b) => (
            <option key={b.id} value={b.id}>
              {b.fullName}
            </option>
          ))}
        </select>
      </SearchFilterBar>

      {errorMsg ? (
        <ErrorBanner message={errorMsg} onRetry={() => void loadCustomers()} />
      ) : null}

      {loading && rows.length === 0 ? (
        <TableSkeleton rows={6} cols={5} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={
            chips.length > 0 || searchQuery
              ? 'No customers match your filters'
              : 'No customers yet'
          }
          description={
            chips.length > 0 || searchQuery
              ? 'Try clearing or changing your search filters.'
              : 'Add a customer directly or review customer submissions from delivery partners.'
          }
          actionLabel={
            chips.length > 0 || searchQuery
              ? 'Clear filters'
              : canCreateCustomer
                ? 'Add Customer'
                : undefined
          }
          onAction={
            chips.length > 0 || searchQuery
              ? () => router.replace(pathname)
              : canCreateCustomer
                ? () => setCreateOpen(true)
                : undefined
          }
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={openDetail}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
          meta={meta}
          onPageChange={(nextPage) => updateParams({ page: nextPage })}
          onLimitChange={(nextLimit) => updateParams({ limit: nextLimit, page: 1 })}
        />
      )}

      {/* Detail & Approval Drawer */}
      <SlideOverDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.fullName ?? 'Customer details'}
        subtitle={selected ? `${selected.phone} · ${formatSubmissionSource(selected.submissionSource)}` : undefined}
        widthClass="max-w-2xl"
        footer={
          selected ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              {canDeleteCustomer ? (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove Account
                </button>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {canEditCustomer && !editMode ? (
                  <button
                    type="button"
                    onClick={() => setEditMode(true)}
                    className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-semibold text-hills-text hover:bg-hills-subtle"
                  >
                    Edit Details
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setSelected(null)}
                  className="rounded-lg border border-hills-border bg-white px-3.5 py-2 text-xs font-medium text-hills-secondary hover:bg-hills-subtle"
                >
                  Close
                </button>
              </div>
            </div>
          ) : null
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hills-border bg-hills-canvas/70 p-3.5">
              <div className="flex flex-wrap items-center gap-2.5">
                {(() => {
                  const badge = getCustomerStatusMeta(selected);
                  return <StatusBadge label={badge.label} tone={badge.tone} />;
                })()}
                {canEditCustomer && selected.approvalStatus === 'APPROVED' ? (
                  <div
                    role="group"
                    aria-label={`Account status for ${selected.fullName}`}
                    className="inline-flex rounded-lg border border-hills-border bg-white p-0.5"
                  >
                    <button
                      type="button"
                      disabled={togglingCustomerId === selected.id}
                      aria-pressed={selected.isActive}
                      onClick={() => void handleSetCustomerStatus(selected, true)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                        selected.isActive
                          ? 'bg-hills-green text-white shadow-sm'
                          : 'text-hills-secondary hover:bg-hills-green-soft hover:text-hills-green'
                      }`}
                    >
                      Active
                    </button>
                    <button
                      type="button"
                      disabled={togglingCustomerId === selected.id}
                      aria-pressed={!selected.isActive}
                      onClick={() => void handleSetCustomerStatus(selected, false)}
                      className={`rounded-md px-2.5 py-1 text-xs font-semibold transition disabled:opacity-60 ${
                        !selected.isActive
                          ? 'bg-stone-600 text-white shadow-sm'
                          : 'text-hills-secondary hover:bg-amber-50 hover:text-amber-900'
                      }`}
                    >
                      Inactive
                    </button>
                  </div>
                ) : null}
              </div>
              <span className="text-sm font-semibold tabular-nums text-hills-text">
                {formatBalanceLabel(selected.balanceMinor).label}
              </span>
            </div>

            {selected.rejectionReason ? (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-900">
                <strong>Not approved reason:</strong> {selected.rejectionReason}
              </div>
            ) : null}

            {/* Approval Workflow Box */}
            {canEditCustomer && selected.approvalStatus === 'PENDING_APPROVAL' ? (
              <div className="rounded-2xl border border-amber-300 bg-amber-50/70 p-4 space-y-3">
                <p className="text-sm font-semibold text-hills-text">
                  Review & Approve Customer
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="approve-zone"
                      className="block text-xs font-medium text-hills-secondary"
                    >
                      Delivery Area
                    </label>
                    <select
                      id="approve-zone"
                      value={approveZoneId}
                      onChange={(e) => {
                        const zId = e.target.value;
                        setApproveZoneId(zId);
                        const z = zones.find((item) => item.id === zId);
                        if (z?.assignedDeliveryBoyId) {
                          setApproveBoyId(z.assignedDeliveryBoyId);
                        }
                      }}
                      className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-sm"
                    >
                      <option value="">Auto-detect from pin (if any)</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="approve-boy"
                      className="block text-xs font-medium text-hills-secondary"
                    >
                      Delivery Partner
                    </label>
                    <select
                      id="approve-boy"
                      value={approveBoyId}
                      onChange={(e) => setApproveBoyId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hills-border bg-white px-2.5 py-2 text-sm"
                    >
                      <option value="">Use area&apos;s partner</option>
                      {boys.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => void handleApprove()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
                  >
                    <UserCheck className="h-4 w-4" />
                    {actionBusy ? 'Approving...' : 'Approve Customer'}
                  </button>
                  <button
                    type="button"
                    disabled={actionBusy}
                    onClick={() => setRejectOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-white px-4 py-2 text-xs font-semibold text-hills-danger hover:bg-red-50 disabled:opacity-60"
                  >
                    <UserX className="h-4 w-4" />
                    Not Approve
                  </button>
                </div>
              </div>
            ) : null}

            {/* Edit Form or Read-Only Details */}
            {editMode ? (
              <form
                onSubmit={handleSaveEdit}
                className="space-y-3 rounded-2xl border border-hills-border bg-white p-4"
              >
                <p className="text-sm font-semibold text-hills-text">
                  Edit Customer Details
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-c-name" className="block text-xs font-medium">
                      Full Name
                    </label>
                    <input
                      id="edit-c-name"
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-c-phone" className="block text-xs font-medium">
                      Phone
                    </label>
                    <input
                      id="edit-c-phone"
                      type="text"
                      required
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label htmlFor="edit-c-addr" className="block text-xs font-medium">
                    Address
                  </label>
                  <input
                    id="edit-c-addr"
                    type="text"
                    required
                    value={editAddress}
                    onChange={(e) => setEditAddress(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="edit-c-pin" className="block text-xs font-medium">
                    Pincode (6 digits — auto-matches delivery area)
                  </label>
                  <input
                    id="edit-c-pin"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={editPincode}
                    onChange={(e) => void handlePincodeLookup(e.target.value, 'edit')}
                    placeholder="e.g. 380009"
                    className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm tabular-nums"
                  />
                  {editPinHint ? (
                    <p
                      className={`mt-1 text-xs font-medium ${
                        editPinHint.tone === 'green'
                          ? 'text-hills-green'
                          : 'text-amber-700'
                      }`}
                    >
                      {editPinHint.text}
                    </p>
                  ) : null}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="edit-c-zone" className="block text-xs font-medium">
                      Delivery Area
                    </label>
                    <select
                      id="edit-c-zone"
                      value={editZoneId}
                      onChange={(e) => setEditZoneId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm"
                    >
                      <option value="">None</option>
                      {zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="edit-c-boy" className="block text-xs font-medium">
                      Delivery Partner
                    </label>
                    <select
                      id="edit-c-boy"
                      value={editBoyId}
                      onChange={(e) => setEditBoyId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-hills-border px-3 py-2 text-sm"
                    >
                      <option value="">None</option>
                      {boys.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <label className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={editActive}
                    onChange={(e) => setEditActive(e.target.checked)}
                    className="h-4 w-4 rounded border-hills-border text-hills-green"
                  />
                  Account active
                </label>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setEditMode(false)}
                    className="rounded-lg border border-hills-border px-3 py-1.5 text-xs font-medium"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="inline-flex items-center gap-1 rounded-lg bg-hills-green px-4 py-1.5 text-xs font-semibold text-white"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {actionBusy ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="grid grid-cols-1 gap-3 rounded-2xl border border-hills-border bg-white p-4 text-sm sm:grid-cols-2">
                <div>
                  <p className="text-xs text-hills-muted">Delivery Address</p>
                  <p
                    className={`mt-0.5 font-medium ${
                      selected.addressLine?.trim()
                        ? 'text-hills-text'
                        : 'italic text-hills-muted'
                    }`}
                  >
                    {selected.addressLine?.trim() || 'Address not added yet'}
                  </p>
                  {selected.landmark ? (
                    <p className="text-xs text-hills-secondary">
                      Landmark: {selected.landmark}
                    </p>
                  ) : null}
                  {selected.pincode ? (
                    <p className="mt-0.5 text-xs font-medium text-hills-green tabular-nums">
                      Pincode: {selected.pincode}
                    </p>
                  ) : null}
                </div>
                <div>
                  <p className="text-xs text-hills-muted">Assigned Area &amp; Partner</p>
                  <p className="mt-0.5 font-medium text-hills-text">
                    {selected.zone?.name ?? 'No area assigned'}
                  </p>
                  <p className="text-xs text-hills-secondary">
                    Partner: {selected.assignedDeliveryBoy?.fullName ?? 'Unassigned'}
                  </p>
                  {canEditCustomer && selected.approvalStatus === 'APPROVED' ? (
                    <button
                      type="button"
                      disabled={autoAssigning}
                      onClick={() => void handleAutoAssignPartner()}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg border border-hills-green/40 bg-hills-green-soft px-2.5 py-1 text-[11px] font-semibold text-hills-green hover:bg-emerald-100 disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {autoAssigning ? 'Assigning...' : 'Smart Auto-Assign Partner'}
                    </button>
                  ) : null}
                </div>
                {selected.latitude !== null && selected.longitude !== null ? (
                  <div className="flex items-center gap-1.5 text-xs text-hills-secondary">
                    <MapPin className="h-3.5 w-3.5 text-hills-green" />
                    <a
                      href={`https://www.google.com/maps?q=${selected.latitude},${selected.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-hills-green hover:underline tabular-nums"
                    >
                      Pin: {selected.latitude.toFixed(5)}, {selected.longitude.toFixed(5)}
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                ) : null}
                <div className="text-xs text-hills-muted">
                  Joined: {formatIstDateTime(selected.createdAt)}
                </div>
              </div>
            )}

            {/* Everyday Milk Plan Editor */}
            {canEditCustomer && selected.approvalStatus === 'APPROVED' && pouches.length > 0 ? (
              <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-hills-text">
                      Edit Everyday Milk Plan
                    </h3>
                    <p className="text-xs text-hills-muted">
                      Set default daily milk pouches on behalf of {selected.fullName}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={savingPlan}
                    onClick={() => void handleSaveMilkPlan()}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-3 py-1.5 text-xs font-semibold text-white hover:bg-hills-green-hover disabled:opacity-50"
                  >
                    <Save className="h-3.5 w-3.5" />
                    {savingPlan ? 'Saving...' : 'Save Plan'}
                  </button>
                </div>
                <div className="space-y-2">
                  {pouches.map((pouch) => {
                    const q = planQty[pouch.id] ?? 0;
                    return (
                      <div
                        key={pouch.id}
                        className="flex items-center justify-between rounded-xl border border-hills-border bg-hills-canvas/50 px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-hills-text">{pouch.name}</p>
                          <p className="text-[11px] text-hills-muted">
                            {formatLitresFromMl(pouch.volumeMl)} · {pouch.priceFormatted}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setPlanQty((prev) => ({
                                ...prev,
                                [pouch.id]: Math.max(0, (prev[pouch.id] ?? 0) - 1),
                              }))
                            }
                            className="rounded-lg border border-hills-border bg-white px-2.5 py-1 font-bold hover:bg-hills-subtle"
                          >
                            −
                          </button>
                          <span className="min-w-[20px] text-center font-bold tabular-nums">
                            {q}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setPlanQty((prev) => ({
                                ...prev,
                                [pouch.id]: Math.min(50, (prev[pouch.id] ?? 0) + 1),
                              }))
                            }
                            className="rounded-lg bg-hills-green px-2.5 py-1 font-bold text-white"
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {/* Monthly Milk Calendar Preview */}
            <div className="rounded-2xl border border-hills-border bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-hills-green" />
                  <h3 className="text-sm font-semibold text-hills-text">
                    Monthly Milk Calendar ({calYear}-{String(calMonth).padStart(2, '0')})
                  </h3>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const prevM = calMonth === 1 ? 12 : calMonth - 1;
                      const prevY = calMonth === 1 ? calYear - 1 : calYear;
                      setCalYear(prevY);
                      setCalMonth(prevM);
                      void loadCalendar(selected.id, prevY, prevM);
                    }}
                    className="rounded-lg border border-hills-border px-2 py-1 text-xs hover:bg-hills-subtle"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextM = calMonth === 12 ? 1 : calMonth + 1;
                      const nextY = calMonth === 12 ? calYear + 1 : calYear;
                      setCalYear(nextY);
                      setCalMonth(nextM);
                      void loadCalendar(selected.id, nextY, nextM);
                    }}
                    className="rounded-lg border border-hills-border px-2 py-1 text-xs hover:bg-hills-subtle"
                  >
                    Next
                  </button>
                </div>
              </div>

              {calendarLoading ? (
                <p className="text-xs text-hills-muted">Loading calendar...</p>
              ) : calendarData ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    <div className="rounded-lg bg-hills-canvas p-2">
                      <span className="text-hills-muted">Delivery days</span>
                      <p className="font-semibold tabular-nums text-hills-text">
                        {calendarData.summary.activeDeliveryDays} days
                      </p>
                    </div>
                    <div className="rounded-lg bg-amber-50 p-2">
                      <span className="text-amber-800">Leave days skipped</span>
                      <p className="font-semibold tabular-nums text-amber-900">
                        {calendarData.summary.leaveDaysCount} days
                      </p>
                    </div>
                    <div className="rounded-lg bg-hills-green-soft p-2">
                      <span className="text-hills-green">Month total</span>
                      <p className="font-semibold tabular-nums text-hills-text">
                        {formatLitresFromMl(calendarData.summary.totalLitresMl)} ·{' '}
                        {formatInrFromMinor(calendarData.summary.totalEstimatedAmountMinor)}
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5 pt-1 text-center text-[11px]">
                    {calendarData.days.map((day) => {
                      const dayNum = day.date.slice(8, 10);
                      const bg = day.onLeave
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : day.source === 'OVERRIDE'
                          ? 'border-blue-300 bg-blue-50 text-blue-900'
                          : day.isDeliverable
                            ? 'border-emerald-200 bg-hills-green-soft/60 text-hills-text'
                            : 'border-hills-border bg-hills-subtle/50 text-hills-muted';
                      return (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.onLeave ? 'Away on leave' : formatLitresFromMl(day.totalLitresMl)}`}
                          className={`rounded-lg border p-1.5 ${bg}`}
                        >
                          <div className="font-semibold">{dayNum}</div>
                          <div className="truncate text-[10px]">
                            {day.onLeave ? 'Away' : formatLitresFromMl(day.totalLitresMl)}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              ) : (
                <p className="text-xs text-hills-muted">
                  Could not load monthly calendar preview.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </SlideOverDrawer>

      {/* Add Customer Drawer */}
      <SlideOverDrawer
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add Customer"
        subtitle="Customers added by Super Admin become active immediately"
      >
        <form onSubmit={handleCreate} autoComplete="off" className="space-y-4">
          <div>
            <label htmlFor="new-c-name" className="block text-sm font-medium">
              Full Name <span className="text-hills-danger">*</span>
            </label>
            <input
              id="new-c-name"
              name="customer-full-name"
              type="text"
              autoComplete="off"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-c-phone" className="block text-sm font-medium">
                Phone <span className="text-hills-danger">*</span>
              </label>
              <input
                id="new-c-phone"
                name="customer-mobile-number"
                type="tel"
                autoComplete="off"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+919876543210"
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label htmlFor="new-c-email" className="block text-sm font-medium">
                Email (optional)
              </label>
              <input
                id="new-c-email"
                name="customer-contact-email"
                type="email"
                autoComplete="off"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="new-c-pass" className="block text-sm font-medium">
              Initial Password (optional, min 10 chars)
            </label>
            <div className="relative mt-1">
              <input
                id="new-c-pass"
                name="customer-initial-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leave blank to generate automatically"
                className="w-full rounded-xl border border-hills-border py-2 pl-3 pr-10 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((v) => !v)}
                aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showNewPassword}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-hills-muted hover:text-hills-text"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
          <div>
            <label htmlFor="new-c-addr" className="block text-sm font-medium">
              Delivery Address <span className="text-hills-danger">*</span>
            </label>
            <textarea
              id="new-c-addr"
              rows={2}
              required
              value={newAddress}
              onChange={(e) => setNewAddress(e.target.value)}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="new-c-pin" className="block text-sm font-medium">
              Pincode (optional — auto-selects Delivery Area &amp; Partner)
            </label>
            <input
              id="new-c-pin"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={newPincode}
              onChange={(e) => void handlePincodeLookup(e.target.value, 'new')}
              placeholder="Enter 6-digit pincode (e.g. 380009)"
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
            />
            {newPinChecking ? (
              <p className="mt-1 text-xs text-hills-secondary">
                Checking pincode coverage...
              </p>
            ) : newPinHint ? (
              <p
                className={`mt-1 text-xs font-medium ${
                  newPinHint.tone === 'green'
                    ? 'text-hills-green'
                    : 'text-amber-700'
                }`}
              >
                {newPinHint.text}
              </p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="new-c-lat" className="block text-xs font-medium">
                Latitude (optional)
              </label>
              <input
                id="new-c-lat"
                type="number"
                step="any"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="new-c-lng" className="block text-xs font-medium">
                Longitude (optional)
              </label>
              <input
                id="new-c-lng"
                type="number"
                step="any"
                value={newLng}
                onChange={(e) => setNewLng(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="new-c-zone" className="block text-xs font-medium">
                Delivery Area
              </label>
              <select
                id="new-c-zone"
                value={newZoneId}
                onChange={(e) => setNewZoneId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              >
                <option value="">Auto-match from coordinates</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="new-c-boy" className="block text-xs font-medium">
                Delivery Partner
              </label>
              <select
                id="new-c-boy"
                value={newBoyId}
                onChange={(e) => setNewBoyId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
              >
                <option value="">Use area&apos;s partner</option>
                {boys.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.fullName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="submit"
            disabled={creating}
            className="w-full rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white hover:bg-hills-green-hover disabled:opacity-60"
          >
            {creating ? 'Adding customer...' : 'Save Customer'}
          </button>
        </form>
      </SlideOverDrawer>

      <ConfirmDialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        onConfirm={(reason) => void handleReject(reason)}
        isSubmitting={actionBusy}
        title={`Mark "${selected?.fullName ?? ''}" as not approved?`}
        description="Please share a short reason so the team knows why this request was not approved."
        confirmLabel="Mark Not Approved"
        tone="danger"
        requireReason
        reasonLabel="Reason"
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void handleDelete()}
        isSubmitting={actionBusy}
        title={`Deactivate "${selected?.fullName ?? ''}"?`}
        description="This customer will no longer receive scheduled milk deliveries or sign in."
        confirmLabel="Deactivate Customer"
        tone="danger"
      />
    </div>
  );
}

export default function CustomersPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} cols={5} />}>
      <CustomersInner />
    </Suspense>
  );
}
