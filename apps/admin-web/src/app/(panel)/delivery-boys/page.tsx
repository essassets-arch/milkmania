'use client';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  Banknote,
  Droplets,
  Eye,
  EyeOff,
  FileText,
  IdCard,
  Plus,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatInrFromMinor } from '@milkmania/shared';
import { deliveryBoysApi, salaryApi } from '@/lib/admin-api';
import { ApiClientError } from '@/lib/api-client';
import { pluralize } from '@/lib/copy';
import type { DeliveryBoyDto, PartnerCashEntryDto } from '@/lib/types';
import { PartnerCashDrawer } from '@/components/salary/PartnerCashDrawer';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { DataTable, type TableColumn } from '@/components/ui/DataTable';
import { SearchFilterBar, type ActiveFilterChip } from '@/components/ui/SearchFilterBar';
import { SlideOverDrawer } from '@/components/ui/SlideOverDrawer';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { useToast } from '@/components/ui/ToastProvider';
import { useAuthority } from '@/lib/use-authority';
import { EmptyState, ErrorBanner, TableSkeleton } from '@/components/ui/UiStates';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const ALLOWED_PROOF_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_PROOF_BYTES = 5 * 1024 * 1024;
const EMAIL_REGEX = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
const MOBILE_10_REGEX = /^[6-9]\d{9}$/;
const AADHAAR_REGEX = /^[2-9]\d{11}$/;
const PAN_REGEX = /^[A-Z]{5}\d{4}[A-Z]$/;

function toTenDigitMobile(raw: string | null | undefined): string {
  if (!raw) return '';
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
  return digits.slice(0, 10);
}

function DeliveryBoysInner() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const { canWrite, canEdit, canDelete } = useAuthority();
  const canCreateBoy = canWrite('admin_delivery_boys');
  const canEditBoy = canEdit('admin_delivery_boys');
  const canDeleteBoy = canDelete('admin_delivery_boys');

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
  const [partnerCashNotes, setPartnerCashNotes] = useState<PartnerCashEntryDto[]>([]);
  const [partnerOutstandingMinor, setPartnerOutstandingMinor] = useState(0);
  const [partnerCashLoading, setPartnerCashLoading] = useState(false);
  const [cashDrawerOpen, setCashDrawerOpen] = useState(false);
  const [cashDrawerPartner, setCashDrawerPartner] = useState<{
    id: string;
    fullName: string;
    phone: string;
    outstandingAdvanceMinor?: number;
  } | null>(null);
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
  const [nonCriminalCertNumber, setNonCriminalCertNumber] = useState('');
  const [aadhaarFile, setAadhaarFile] = useState<File | null>(null);
  const [aadhaarPreviewUrl, setAadhaarPreviewUrl] = useState<string | null>(null);
  const [panFile, setPanFile] = useState<File | null>(null);
  const [panPreviewUrl, setPanPreviewUrl] = useState<string | null>(null);
  const [nonCriminalFile, setNonCriminalFile] = useState<File | null>(null);
  const [nonCriminalPreviewUrl, setNonCriminalPreviewUrl] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const formErrorRef = useRef<HTMLDivElement | null>(null);
  const [removingDoc, setRemovingDoc] = useState<'aadhaar' | 'pan' | 'non-criminal' | null>(null);
  const [docPreview, setDocPreview] = useState<{
    url: string;
    title: string;
    isPdf: boolean;
  } | null>(null);
  const [salaryMode, setSalaryMode] = useState<'PER_LITRE' | 'PERCENTAGE'>('PER_LITRE');
  const [ratePerLitreRs, setRatePerLitreRs] = useState('12');
  const [commissionPct, setCommissionPct] = useState('10');
  const [payPlanType, setPayPlanType] = useState<'PER_DELIVERY' | 'SALARIED'>('PER_DELIVERY');
  const [baseSalaryRs, setBaseSalaryRs] = useState('0');
  const [cashLimitRs, setCashLimitRs] = useState('5000');
  const [accountStatus, setAccountStatus] = useState<'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED'>('ACTIVE');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [notes, setNotes] = useState('');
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

  useEffect(() => {
    return () => {
      if (aadhaarPreviewUrl) URL.revokeObjectURL(aadhaarPreviewUrl);
    };
  }, [aadhaarPreviewUrl]);

  useEffect(() => {
    return () => {
      if (panPreviewUrl) URL.revokeObjectURL(panPreviewUrl);
    };
  }, [panPreviewUrl]);

  useEffect(() => {
    return () => {
      if (nonCriminalPreviewUrl) URL.revokeObjectURL(nonCriminalPreviewUrl);
    };
  }, [nonCriminalPreviewUrl]);

  const handleSelectProofFile = (
    docType: 'aadhaar' | 'pan' | 'non-criminal',
    file: File | null,
  ) => {
    const errKey =
      docType === 'aadhaar'
        ? 'aadhaarFile'
        : docType === 'pan'
          ? 'panFile'
          : 'nonCriminalFile';
    if (!file) {
      if (docType === 'aadhaar') {
        if (aadhaarPreviewUrl) URL.revokeObjectURL(aadhaarPreviewUrl);
        setAadhaarFile(null);
        setAadhaarPreviewUrl(null);
      } else if (docType === 'pan') {
        if (panPreviewUrl) URL.revokeObjectURL(panPreviewUrl);
        setPanFile(null);
        setPanPreviewUrl(null);
      } else {
        if (nonCriminalPreviewUrl) URL.revokeObjectURL(nonCriminalPreviewUrl);
        setNonCriminalFile(null);
        setNonCriminalPreviewUrl(null);
      }
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[errKey];
        return next;
      });
      return;
    }

    if (!ALLOWED_PROOF_MIMES.has(file.type)) {
      setFieldErrors((prev) => ({
        ...prev,
        [errKey]: 'Only JPG, PNG, WebP images or PDF files are allowed.',
      }));
      showToast('Please upload a valid JPG, PNG, WebP image or PDF document.', 'error');
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setFieldErrors((prev) => ({
        ...prev,
        [errKey]: 'File is too large. Maximum allowed size is 5 MB.',
      }));
      showToast('ID proof file must be 5 MB or smaller.', 'error');
      return;
    }

    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next[errKey];
      return next;
    });

    const preview = file.type.startsWith('image/') ? URL.createObjectURL(file) : null;
    if (docType === 'aadhaar') {
      if (aadhaarPreviewUrl) URL.revokeObjectURL(aadhaarPreviewUrl);
      setAadhaarFile(file);
      setAadhaarPreviewUrl(preview);
    } else if (docType === 'pan') {
      if (panPreviewUrl) URL.revokeObjectURL(panPreviewUrl);
      setPanFile(file);
      setPanPreviewUrl(preview);
    } else {
      if (nonCriminalPreviewUrl) URL.revokeObjectURL(nonCriminalPreviewUrl);
      setNonCriminalFile(file);
      setNonCriminalPreviewUrl(preview);
    }
  };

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
    setNonCriminalCertNumber('');
    if (aadhaarPreviewUrl) URL.revokeObjectURL(aadhaarPreviewUrl);
    if (panPreviewUrl) URL.revokeObjectURL(panPreviewUrl);
    if (nonCriminalPreviewUrl) URL.revokeObjectURL(nonCriminalPreviewUrl);
    setAadhaarFile(null);
    setAadhaarPreviewUrl(null);
    setPanFile(null);
    setPanPreviewUrl(null);
    setNonCriminalFile(null);
    setNonCriminalPreviewUrl(null);
    setFieldErrors({});
    setFormError(null);
    setSalaryMode('PER_LITRE');
    setRatePerLitreRs('12');
    setCommissionPct('10');
    setPayPlanType('PER_DELIVERY');
    setBaseSalaryRs('0');
    setCashLimitRs('5000');
    setAccountStatus('ACTIVE');
    setLicenseNumber('');
    setNotes('');
    setIsActive(true);
    setDrawerOpen(true);
  };

  const loadPartnerCash = useCallback(async (boyId: string) => {
    setPartnerCashLoading(true);
    try {
      const res = await salaryApi.listCashEntries({ deliveryBoyId: boyId, limit: 5 });
      setPartnerCashNotes(res.items);
      const bal = res.partnerBalances.find((b) => b.deliveryBoyId === boyId);
      setPartnerOutstandingMinor(bal?.outstandingAdvanceMinor ?? 0);
    } catch {
      setPartnerCashNotes([]);
      setPartnerOutstandingMinor(0);
    } finally {
      setPartnerCashLoading(false);
    }
  }, []);

  const openCashForBoy = async (boy: DeliveryBoyDto) => {
    let outstanding = 0;
    try {
      const res = await salaryApi.listCashEntries({ deliveryBoyId: boy.id, limit: 1 });
      outstanding =
        res.partnerBalances.find((b) => b.deliveryBoyId === boy.id)
          ?.outstandingAdvanceMinor ?? 0;
    } catch {
      // Fallback to 0 if fetch fails
    }
    setCashDrawerPartner({
      id: boy.id,
      fullName: boy.fullName,
      phone: boy.phone,
      outstandingAdvanceMinor: outstanding,
    });
    setCashDrawerOpen(true);
  };

  const openEdit = (boy: DeliveryBoyDto) => {
    setEditing(boy);
    void loadPartnerCash(boy.id);
    setFullName(boy.fullName);
    setPhone(toTenDigitMobile(boy.phone));
    setEmail(boy.email ?? '');
    setPassword('');
    setShowPassword(false);
    setEmployeeCode(boy.employeeCode ?? '');
    setVehicleType(boy.vehicleType ?? '');
    setVehicleNumber(boy.vehicleNumber ?? '');
    setBloodGroup(boy.bloodGroup ?? '');
    setEmergencyContactName(boy.emergencyContactName ?? '');
    setEmergencyContactPhone(toTenDigitMobile(boy.emergencyContactPhone));
    setAddress(boy.address ?? '');
    setAadhaarNumber(boy.aadhaarNumber ?? '');
    setPanNumber(boy.panNumber ?? '');
    setNonCriminalCertNumber(boy.nonCriminalCertNumber ?? '');
    if (aadhaarPreviewUrl) URL.revokeObjectURL(aadhaarPreviewUrl);
    if (panPreviewUrl) URL.revokeObjectURL(panPreviewUrl);
    if (nonCriminalPreviewUrl) URL.revokeObjectURL(nonCriminalPreviewUrl);
    setAadhaarFile(null);
    setAadhaarPreviewUrl(null);
    setPanFile(null);
    setPanPreviewUrl(null);
    setNonCriminalFile(null);
    setNonCriminalPreviewUrl(null);
    setFieldErrors({});
    setFormError(null);
    setSalaryMode(boy.salaryMode ?? 'PER_LITRE');
    setRatePerLitreRs(String(((boy.ratePerLitreMinor ?? 1200) / 100).toFixed(2).replace(/\.00$/, '')));
    setCommissionPct(String(((boy.commissionBps ?? 1000) / 100).toFixed(2).replace(/\.00$/, '')));
    setPayPlanType(boy.payPlanType ?? 'PER_DELIVERY');
    setBaseSalaryRs(String(((boy.baseSalaryMinor ?? 0) / 100).toFixed(2).replace(/\.00$/, '')));
    setCashLimitRs(String(((boy.cashLimitMinor ?? 500000) / 100).toFixed(2).replace(/\.00$/, '')));
    setAccountStatus(boy.accountStatus ?? (boy.isActive ? 'ACTIVE' : 'INACTIVE'));
    setLicenseNumber(boy.licenseNumber ?? '');
    setNotes(boy.notes ?? '');
    setIsActive(boy.isActive);
    setDrawerOpen(true);
  };

  const handleViewDocument = async (
    boy: DeliveryBoyDto,
    docType: 'aadhaar' | 'pan' | 'non-criminal',
  ) => {
    try {
      const blob = await deliveryBoysApi.getDocumentBlob(boy.id, docType);
      const url = URL.createObjectURL(blob);
      const isPdf = blob.type === 'application/pdf';
      if (docPreview?.url) URL.revokeObjectURL(docPreview.url);
      const docLabel =
        docType === 'aadhaar'
          ? 'Aadhaar Card'
          : docType === 'pan'
            ? 'PAN Card'
            : 'Non-Criminal Certificate';
      setDocPreview({
        url,
        title: `${boy.fullName} — ${docLabel}`,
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

  const handleRemoveDocument = async (docType: 'aadhaar' | 'pan' | 'non-criminal') => {
    if (!editing || removingDoc) return;
    setRemovingDoc(docType);
    try {
      const updated = await deliveryBoysApi.deleteDocument(editing.id, docType);
      setEditing(updated);
      const docLabel =
        docType === 'aadhaar'
          ? 'Aadhaar Card'
          : docType === 'pan'
            ? 'PAN Card'
            : 'Non-Criminal Certificate';
      showToast(`Removed ${docLabel} document.`);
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

    const errors: Record<string, string> = {};
    const cleanPhone = toTenDigitMobile(phone);
    const cleanEmPhone = toTenDigitMobile(emergencyContactPhone);
    const cleanEmail = email.trim();
    const cleanAadhaar = aadhaarNumber.replace(/\D/g, '').trim();
    const cleanPan = panNumber.replace(/[^A-Za-z0-9]/g, '').trim().toUpperCase();

    if (fullName.trim().length < 2) {
      errors.fullName = 'Please enter a full name (at least 2 characters).';
    }
    if (!MOBILE_10_REGEX.test(cleanPhone)) {
      errors.phone = 'Enter a valid 10-digit Indian mobile number (starts with 6-9).';
    }
    if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
      errors.email = 'Enter a valid email address (e.g. partner@example.com).';
    }
    if (!editing && password.length < 10) {
      errors.password = 'Password must be at least 10 characters.';
    }
    if (editing && password && password.length < 10) {
      errors.password = 'New password must be at least 10 characters.';
    }
    if (cleanEmPhone && !MOBILE_10_REGEX.test(cleanEmPhone)) {
      errors.emergencyContactPhone = 'Emergency phone must be a valid 10-digit mobile number.';
    }
    if (cleanAadhaar && !AADHAAR_REGEX.test(cleanAadhaar)) {
      errors.aadhaarNumber = 'Enter a valid 12-digit Aadhaar number (cannot start with 0 or 1).';
    }
    if (cleanPan && !PAN_REGEX.test(cleanPan)) {
      errors.panNumber = 'Enter a valid 10-character PAN (e.g. ABCDE1234F).';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      const firstErr = Object.values(errors)[0] ?? 'Please check the highlighted fields.';
      setFormError(firstErr);
      showToast(firstErr, 'error');
      return;
    }
    setFieldErrors({});
    setFormError(null);

    const parsedRateMinor = Math.max(0, Math.round((Number(ratePerLitreRs) || 0) * 100));
    const parsedCommissionBps = Math.min(10000, Math.max(0, Math.round((Number(commissionPct) || 0) * 100)));
    const parsedBaseSalaryMinor = Math.max(0, Math.round((Number(baseSalaryRs) || 0) * 100));
    const parsedCashLimitMinor = Math.max(0, Math.round((Number(cashLimitRs) || 0) * 100));

    savingRef.current = true;
    setSaving(true);
    try {
      let saved: DeliveryBoyDto;
      if (editing) {
        saved = await deliveryBoysApi.update(editing.id, {
          fullName: fullName.trim(),
          phone: `+91${cleanPhone}`,
          email: cleanEmail || null,
          ...(password ? { password } : {}),
          employeeCode: employeeCode.trim() || undefined,
          vehicleType: vehicleType.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          licenseNumber: licenseNumber.trim() || undefined,
          bloodGroup: bloodGroup || null,
          emergencyContactName: emergencyContactName.trim() || null,
          emergencyContactPhone: cleanEmPhone ? `+91${cleanEmPhone}` : null,
          address: address.trim() || null,
          aadhaarNumber: cleanAadhaar || null,
          panNumber: cleanPan || null,
          nonCriminalCertNumber: nonCriminalCertNumber.trim() || null,
          salaryMode,
          ratePerLitreMinor: parsedRateMinor,
          commissionBps: parsedCommissionBps,
          payPlanType,
          baseSalaryMinor: parsedBaseSalaryMinor,
          cashLimitMinor: parsedCashLimitMinor,
          accountStatus,
          notes: notes.trim() || undefined,
          isActive,
        });
      } else {
        saved = await deliveryBoysApi.create({
          fullName: fullName.trim(),
          phone: `+91${cleanPhone}`,
          email: cleanEmail || undefined,
          password,
          employeeCode: employeeCode.trim() || undefined,
          vehicleType: vehicleType.trim() || undefined,
          vehicleNumber: vehicleNumber.trim() || undefined,
          licenseNumber: licenseNumber.trim() || undefined,
          bloodGroup: bloodGroup || undefined,
          emergencyContactName: emergencyContactName.trim() || undefined,
          emergencyContactPhone: cleanEmPhone ? `+91${cleanEmPhone}` : undefined,
          address: address.trim() || undefined,
          aadhaarNumber: cleanAadhaar || undefined,
          panNumber: cleanPan || undefined,
          nonCriminalCertNumber: nonCriminalCertNumber.trim() || undefined,
          salaryMode,
          ratePerLitreMinor: parsedRateMinor,
          commissionBps: parsedCommissionBps,
          payPlanType,
          baseSalaryMinor: parsedBaseSalaryMinor,
          cashLimitMinor: parsedCashLimitMinor,
          accountStatus,
          notes: notes.trim() || undefined,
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
      if (nonCriminalFile) {
        try {
          saved = await deliveryBoysApi.uploadDocument(saved.id, 'non-criminal', nonCriminalFile);
        } catch (err) {
          uploadErrors.push(
            `Non-Criminal Certificate upload failed: ${err instanceof ApiClientError ? err.userMessage : 'please try again'}`,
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
      setNonCriminalFile(null);
      setDrawerOpen(false);
      await loadBoys();
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.userMessage
          : 'Could not save delivery partner.';
      setFormError(msg);
      if (err instanceof ApiClientError && Array.isArray(err.details)) {
        const nextFieldErrors: Record<string, string> = {};
        for (const item of err.details) {
          if (
            item &&
            typeof item === 'object' &&
            typeof (item as { field?: unknown }).field === 'string' &&
            typeof (item as { message?: unknown }).message === 'string'
          ) {
            const f = (item as { field: string }).field;
            const m = (item as { message: string }).message;
            nextFieldErrors[f] = m;
          }
        }
        if (Object.keys(nextFieldErrors).length > 0) {
          setFieldErrors((prev) => ({ ...prev, ...nextFieldErrors }));
        }
      }
      showToast(msg, 'error');
      requestAnimationFrame(() => {
        formErrorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      });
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
      sortValue: (row) => [row.vehicleType, row.vehicleNumber].filter(Boolean).join(' '),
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
      sortValue: (row) =>
        (row.hasAadhaarImage ? 1 : 0) +
        (row.hasPanImage ? 1 : 0) +
        (row.hasNonCriminalCertImage ? 1 : 0),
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
          {row.hasNonCriminalCertImage ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleViewDocument(row, 'non-criminal');
              }}
              className="inline-flex items-center gap-1 rounded-md border border-hills-border bg-white px-2 py-0.5 text-[11px] font-medium text-hills-green hover:bg-hills-subtle"
            >
              <ShieldCheck className="h-3 w-3" />
              Non-Criminal
            </button>
          ) : null}
        </div>
      ),
    },
    {
      key: 'salary',
      header: 'Salary Rate',
      sortValue: (row) =>
        row.salaryMode === 'PERCENTAGE'
          ? (row.commissionBps ?? 1000)
          : (row.ratePerLitreMinor ?? 1200),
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
      sortValue: (row) => row._count.assignedCustomers * 1000 + row._count.assignedZones,
      render: (row) => (
        <span className="text-xs text-hills-secondary">
          {pluralize(row._count.assignedZones, 'area')} ·{' '}
          {pluralize(row._count.assignedCustomers, 'customer')}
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
              void openCashForBoy(row);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-hills-border bg-white px-2.5 py-1.5 text-xs font-medium text-hills-brown hover:bg-hills-subtle"
          >
            <Banknote className="h-3.5 w-3.5" />
            Cash
          </button>
          {canEditBoy ? (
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
          ) : null}
          {canDeleteBoy ? (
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
          ) : null}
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
        {canCreateBoy ? (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-hills-green px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-hills-green-hover"
          >
            <Plus className="h-4 w-4" />
            Add Delivery Partner
          </button>
        ) : null}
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
          actionLabel={canCreateBoy ? 'Add Delivery Partner' : undefined}
          onAction={canCreateBoy ? openCreate : undefined}
        />
      ) : (
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(r) => r.id}
          onRowClick={canEditBoy ? openEdit : undefined}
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
          editing && canDeleteBoy ? (
            <div className="flex items-center justify-start">
              <button
                type="button"
                onClick={() => setDeleteTarget(editing)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-hills-danger hover:bg-red-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Partner
              </button>
            </div>
          ) : undefined
        }
      >
        <form onSubmit={handleSave} autoComplete="off" noValidate className="space-y-4">
          {formError ? (
            <div
              ref={formErrorRef}
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-hills-danger"
            >
              {formError}
            </div>
          ) : null}
          <div>
            <label htmlFor="boy-name" className="block text-sm font-medium">
              Full Name <span className="text-hills-danger">*</span>
            </label>
            <input
              id="boy-name"
              name="partner-full-name"
              type="text"
              autoComplete="off"
              required
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                if (fieldErrors.fullName) setFieldErrors((p) => ({ ...p, fullName: '' }));
              }}
              className="mt-1 w-full rounded-xl border border-hills-border px-3 py-2 text-sm"
            />
            {fieldErrors.fullName ? (
              <p className="mt-1 text-xs text-hills-danger">{fieldErrors.fullName}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="boy-phone" className="block text-sm font-medium">
                  Phone (10 digits) <span className="text-hills-danger">*</span>
                </label>
                <span className="text-[11px] text-hills-muted">{phone.length}/10</span>
              </div>
              <div
                className={`mt-1 flex items-center overflow-hidden rounded-xl border bg-white focus-within:border-hills-green ${
                  fieldErrors.phone ? 'border-red-400' : 'border-hills-border'
                }`}
              >
                <span className="border-r border-hills-border bg-hills-canvas/60 px-2.5 py-2 text-sm font-medium text-hills-secondary">
                  +91
                </span>
                <input
                  id="boy-phone"
                  name="partner-mobile-10"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={10}
                  required
                  value={phone}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                    setPhone(digits);
                    if (fieldErrors.phone) setFieldErrors((p) => ({ ...p, phone: '' }));
                    if (formError) setFormError(null);
                  }}
                  placeholder="9876543210"
                  className="w-full px-3 py-2 text-sm focus:outline-none"
                />
              </div>
              {fieldErrors.phone ? (
                <p className="mt-1 text-xs text-hills-danger">{fieldErrors.phone}</p>
              ) : null}
            </div>
            <div>
              <label htmlFor="boy-email" className="block text-sm font-medium">
                Email (optional)
              </label>
              <input
                id="boy-email"
                name="partner-contact-email"
                type="email"
                autoComplete="off"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (fieldErrors.email) setFieldErrors((p) => ({ ...p, email: '' }));
                  if (formError) setFormError(null);
                }}
                placeholder="partner@example.com"
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                  fieldErrors.email ? 'border-red-400' : 'border-hills-border'
                }`}
              />
              {fieldErrors.email ? (
                <p className="mt-1 text-xs text-hills-danger">{fieldErrors.email}</p>
              ) : null}
            </div>
          </div>

          <div>
            <label htmlFor="boy-password" className="block text-sm font-medium">
              {editing ? 'Reset Password (optional)' : 'Password * (min 10 chars)'}
            </label>
            <div className="relative mt-1">
              <input
                id="boy-password"
                name="partner-portal-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                required={!editing}
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  if (fieldErrors.password) setFieldErrors((p) => ({ ...p, password: '' }));
                }}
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
            {fieldErrors.password ? (
              <p className="mt-1 text-xs text-hills-danger">{fieldErrors.password}</p>
            ) : null}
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
                onChange={(e) => {
                  setEmployeeCode(e.target.value);
                  if (fieldErrors.employeeCode) {
                    setFieldErrors((p) => ({ ...p, employeeCode: '' }));
                  }
                  if (formError) setFormError(null);
                }}
                placeholder="Auto if blank"
                className={`mt-1 w-full rounded-xl border px-3 py-2 text-sm ${
                  fieldErrors.employeeCode ? 'border-red-400' : 'border-hills-border'
                }`}
              />
              {fieldErrors.employeeCode ? (
                <p className="mt-1 text-xs text-hills-danger">{fieldErrors.employeeCode}</p>
              ) : null}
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
                <div className="flex items-center justify-between">
                  <label htmlFor="boy-em-phone" className="block text-xs font-medium">
                    Emergency Phone
                  </label>
                  {emergencyContactPhone ? (
                    <span className="text-[11px] text-hills-muted">
                      {emergencyContactPhone.length}/10
                    </span>
                  ) : null}
                </div>
                <div
                  className={`mt-1 flex items-center overflow-hidden rounded-xl border bg-white focus-within:border-hills-green ${
                    fieldErrors.emergencyContactPhone ? 'border-red-400' : 'border-hills-border'
                  }`}
                >
                  <span className="border-r border-hills-border bg-hills-canvas/60 px-2 py-2 text-xs font-medium text-hills-secondary">
                    +91
                  </span>
                  <input
                    id="boy-em-phone"
                    name="partner-emergency-mobile"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={10}
                    value={emergencyContactPhone}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setEmergencyContactPhone(digits);
                      if (fieldErrors.emergencyContactPhone) {
                        setFieldErrors((p) => ({ ...p, emergencyContactPhone: '' }));
                      }
                    }}
                    placeholder="10 digits"
                    className="w-full px-2.5 py-2 text-sm focus:outline-none"
                  />
                </div>
                {fieldErrors.emergencyContactPhone ? (
                  <p className="mt-1 text-xs text-hills-danger">
                    {fieldErrors.emergencyContactPhone}
                  </p>
                ) : null}
              </div>
            </div>

            <div>
              <label htmlFor="boy-address" className="block text-xs font-medium">
                Home Address
              </label>
              <input
                id="boy-address"
                type="text"
                autoComplete="off"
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
                  Aadhaar Card {aadhaarNumber ? `(${aadhaarNumber.length}/12)` : ''}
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
                autoComplete="off"
                maxLength={12}
                value={aadhaarNumber}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '').slice(0, 12);
                  setAadhaarNumber(digits);
                  if (fieldErrors.aadhaarNumber) {
                    setFieldErrors((p) => ({ ...p, aadhaarNumber: '' }));
                  }
                }}
                placeholder="12-digit Aadhaar number (e.g. 234567890123)"
                className="w-full rounded-lg border border-hills-border px-3 py-1.5 text-sm"
              />
              {fieldErrors.aadhaarNumber ? (
                <p className="text-xs text-hills-danger">{fieldErrors.aadhaarNumber}</p>
              ) : null}
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-secondary hover:bg-hills-subtle">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  {aadhaarFile
                    ? `${aadhaarFile.name} (${(aadhaarFile.size / 1024).toFixed(0)} KB)`
                    : editing?.hasAadhaarImage
                      ? 'Replace Aadhaar image or PDF (max 5 MB)'
                      : 'Upload Aadhaar image or PDF (JPG, PNG, WebP, PDF · max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectProofFile('aadhaar', e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
              </label>
              {fieldErrors.aadhaarFile ? (
                <p className="text-xs text-hills-danger">{fieldErrors.aadhaarFile}</p>
              ) : null}
              {aadhaarFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-hills-border bg-hills-canvas/30 p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {aadhaarPreviewUrl ? (
                      <img
                        src={aadhaarPreviewUrl}
                        alt="Aadhaar preview"
                        className="h-12 w-16 shrink-0 rounded object-cover border border-hills-border"
                      />
                    ) : (
                      <FileText className="h-6 w-6 shrink-0 text-hills-green" />
                    )}
                    <p className="truncate text-xs font-medium text-hills-text">
                      Ready to upload: {aadhaarFile.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectProofFile('aadhaar', null)}
                    aria-label="Clear selected Aadhaar file"
                    className="rounded p-1 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </div>

            {/* PAN Card */}
            <div className="rounded-xl border border-hills-border bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="boy-pan-num" className="text-xs font-semibold text-hills-text">
                  PAN Card {panNumber ? `(${panNumber.length}/10)` : ''}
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
                autoComplete="off"
                maxLength={10}
                value={panNumber}
                onChange={(e) => {
                  const val = e.target.value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 10);
                  setPanNumber(val);
                  if (fieldErrors.panNumber) {
                    setFieldErrors((p) => ({ ...p, panNumber: '' }));
                  }
                }}
                placeholder="10-character PAN (e.g. ABCDE1234F)"
                className="w-full rounded-lg border border-hills-border px-3 py-1.5 text-sm uppercase"
              />
              {fieldErrors.panNumber ? (
                <p className="text-xs text-hills-danger">{fieldErrors.panNumber}</p>
              ) : null}
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-secondary hover:bg-hills-subtle">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  {panFile
                    ? `${panFile.name} (${(panFile.size / 1024).toFixed(0)} KB)`
                    : editing?.hasPanImage
                      ? 'Replace PAN image or PDF (max 5 MB)'
                      : 'Upload PAN image or PDF (JPG, PNG, WebP, PDF · max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectProofFile('pan', e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
              </label>
              {fieldErrors.panFile ? (
                <p className="text-xs text-hills-danger">{fieldErrors.panFile}</p>
              ) : null}
              {panFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-hills-border bg-hills-canvas/30 p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {panPreviewUrl ? (
                      <img
                        src={panPreviewUrl}
                        alt="PAN preview"
                        className="h-12 w-16 shrink-0 rounded object-cover border border-hills-border"
                      />
                    ) : (
                      <FileText className="h-6 w-6 shrink-0 text-hills-green" />
                    )}
                    <p className="truncate text-xs font-medium text-hills-text">
                      Ready to upload: {panFile.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectProofFile('pan', null)}
                    aria-label="Clear selected PAN file"
                    className="rounded p-1 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </div>

            {/* Non-Criminal Certificate */}
            <div className="rounded-xl border border-hills-border bg-white p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="boy-non-criminal-num"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-hills-text"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-hills-green" />
                  <span>Non-Criminal Certificate (Police Verification)</span>
                </label>
                {editing?.hasNonCriminalCertImage ? (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleViewDocument(editing, 'non-criminal')}
                      className="rounded-md border border-hills-border px-2 py-0.5 text-xs font-medium text-hills-green hover:bg-hills-subtle"
                    >
                      View Uploaded
                    </button>
                    <button
                      type="button"
                      disabled={removingDoc === 'non-criminal'}
                      onClick={() => void handleRemoveDocument('non-criminal')}
                      className="rounded-md border border-red-200 px-2 py-0.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {removingDoc === 'non-criminal' ? 'Removing...' : 'Remove'}
                    </button>
                  </div>
                ) : null}
              </div>
              <input
                id="boy-non-criminal-num"
                type="text"
                autoComplete="off"
                maxLength={80}
                value={nonCriminalCertNumber}
                onChange={(e) => setNonCriminalCertNumber(e.target.value)}
                placeholder="Certificate / Police Verification Reference No. (optional)"
                className="w-full rounded-lg border border-hills-border px-3 py-1.5 text-sm"
              />
              <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-dashed border-hills-border bg-hills-canvas/40 px-3 py-2 text-xs text-hills-secondary hover:bg-hills-subtle">
                <span className="inline-flex items-center gap-1.5 truncate">
                  <Upload className="h-3.5 w-3.5 shrink-0 text-hills-green" />
                  {nonCriminalFile
                    ? `${nonCriminalFile.name} (${(nonCriminalFile.size / 1024).toFixed(0)} KB)`
                    : editing?.hasNonCriminalCertImage
                      ? 'Replace Non-Criminal Certificate image or PDF (max 5 MB)'
                      : 'Upload Non-Criminal Certificate image or PDF (JPG, PNG, WebP, PDF · max 5 MB)'}
                </span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    handleSelectProofFile('non-criminal', e.target.files?.[0] ?? null);
                    e.target.value = '';
                  }}
                />
              </label>
              {fieldErrors.nonCriminalFile ? (
                <p className="text-xs text-hills-danger">{fieldErrors.nonCriminalFile}</p>
              ) : null}
              {nonCriminalFile ? (
                <div className="flex items-center justify-between gap-2 rounded-lg border border-hills-border bg-hills-canvas/30 p-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {nonCriminalPreviewUrl ? (
                      <img
                        src={nonCriminalPreviewUrl}
                        alt="Non-Criminal Certificate preview"
                        className="h-12 w-16 shrink-0 rounded object-cover border border-hills-border"
                      />
                    ) : (
                      <FileText className="h-6 w-6 shrink-0 text-hills-green" />
                    )}
                    <p className="truncate text-xs font-medium text-hills-text">
                      Ready to upload: {nonCriminalFile.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSelectProofFile('non-criminal', null)}
                    aria-label="Clear selected Non-Criminal Certificate file"
                    className="rounded p-1 text-hills-muted hover:bg-hills-subtle hover:text-hills-text"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ) : null}
            </div>
          </div>

          <div className="rounded-xl border border-hills-border bg-hills-canvas/60 p-3.5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-hills-secondary">
              Partner Salary, Cash Limit &amp; Employment Details
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="boy-pay-plan" className="block text-xs font-medium">
                  Pay Plan
                </label>
                <select
                  id="boy-pay-plan"
                  value={payPlanType}
                  onChange={(e) => setPayPlanType(e.target.value as 'PER_DELIVERY' | 'SALARIED')}
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="PER_DELIVERY">Per Delivery (Litre / %)</option>
                  <option value="SALARIED">Fixed Monthly Salary</option>
                </select>
              </div>
              {payPlanType === 'SALARIED' ? (
                <div>
                  <label htmlFor="boy-base-sal" className="block text-xs font-medium">
                    Monthly Base Salary (₹)
                  </label>
                  <input
                    id="boy-base-sal"
                    type="number"
                    min="0"
                    step="100"
                    value={baseSalaryRs}
                    onChange={(e) => setBaseSalaryRs(e.target.value)}
                    placeholder="15000"
                    className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                  />
                </div>
              ) : (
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
              )}
              {payPlanType !== 'SALARIED' && salaryMode === 'PER_LITRE' ? (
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
              ) : payPlanType !== 'SALARIED' ? (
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
              ) : null}
              <div>
                <label htmlFor="boy-cod-limit" className="block text-xs font-medium">
                  COD Cash-in-Hand Limit (₹)
                </label>
                <input
                  id="boy-cod-limit"
                  type="number"
                  min="0"
                  step="100"
                  value={cashLimitRs}
                  onChange={(e) => setCashLimitRs(e.target.value)}
                  placeholder="5000"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="boy-acct-status" className="block text-xs font-medium">
                  Account Status
                </label>
                <select
                  id="boy-acct-status"
                  value={accountStatus}
                  onChange={(e) =>
                    setAccountStatus(
                      e.target.value as 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED',
                    )
                  }
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
                >
                  <option value="ACTIVE">Active</option>
                  <option value="ON_LEAVE">On Leave</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </div>
              <div>
                <label htmlFor="boy-license" className="block text-xs font-medium">
                  Driving License No. (optional)
                </label>
                <input
                  id="boy-license"
                  type="text"
                  autoComplete="off"
                  value={licenseNumber}
                  onChange={(e) => setLicenseNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. GJ01-2020-0012345"
                  className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm uppercase"
                />
              </div>
            </div>
            <div>
              <label htmlFor="boy-notes" className="block text-xs font-medium">
                Admin Notes (optional)
              </label>
              <input
                id="boy-notes"
                type="text"
                autoComplete="off"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Shift timing, route familiarity, special notes..."
                className="mt-1 w-full rounded-xl border border-hills-border bg-white px-3 py-2 text-sm"
              />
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

        {/* Cash Payouts, Advances & Notes Summary inside Partner Profile */}
        {editing ? (
          <div className="mt-6 rounded-2xl border border-hills-border bg-hills-canvas/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Banknote className="h-4 w-4 text-hills-brown" />
                <div>
                  <p className="text-sm font-bold text-hills-text">
                    Cash Payouts &amp; Advances
                  </p>
                  <p className="text-xs text-hills-secondary">
                    Outstanding advance:{' '}
                    <strong
                      className={
                        partnerOutstandingMinor > 0 ? 'text-amber-800' : 'text-hills-green'
                      }
                    >
                      {formatInrFromMinor(partnerOutstandingMinor)}
                    </strong>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setCashDrawerPartner({
                    id: editing.id,
                    fullName: editing.fullName,
                    phone: editing.phone,
                    outstandingAdvanceMinor: partnerOutstandingMinor,
                  });
                  setCashDrawerOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-hills-brown px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                <Plus className="h-3.5 w-3.5" />
                Give Cash / Note
              </button>
            </div>

            {partnerCashLoading ? (
              <p className="text-xs text-hills-muted">Loading cash notes...</p>
            ) : partnerCashNotes.length === 0 ? (
              <p className="text-xs text-hills-muted">
                No cash handouts or advance notes recorded for {editing.fullName} yet.
              </p>
            ) : (
              <div className="space-y-2">
                {partnerCashNotes.map((entry) => {
                  const isReduction =
                    entry.entryType === 'REPAYMENT' ||
                    entry.entryType === 'SALARY_DEDUCTION';
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-hills-border bg-white p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-hills-text">
                          {entry.entryDate} · {entry.entryTypeLabel} ({entry.paymentModeLabel})
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            isReduction ? 'text-hills-green' : 'text-hills-text'
                          }`}
                        >
                          {isReduction ? '−' : '+'}
                          {entry.amountFormatted}
                        </span>
                      </div>
                      <p className="text-hills-secondary whitespace-pre-wrap">{entry.notes}</p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="pt-1 text-right">
              <Link
                href="/salaries"
                className="text-xs font-semibold text-hills-green hover:underline"
              >
                View full cash ledger &amp; payroll on Salaries →
              </Link>
            </div>
          </div>
        ) : null}
      </SlideOverDrawer>

      <PartnerCashDrawer
        open={cashDrawerOpen}
        onClose={() => setCashDrawerOpen(false)}
        partners={
          cashDrawerPartner
            ? [cashDrawerPartner]
            : rows.map((r) => ({ id: r.id, fullName: r.fullName, phone: r.phone }))
        }
        defaultPartnerId={cashDrawerPartner?.id}
        onSaved={async () => {
          if (editing) {
            await loadPartnerCash(editing.id);
          }
        }}
      />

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
