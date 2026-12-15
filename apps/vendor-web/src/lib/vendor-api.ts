import type {
  AuthorityPanel,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  EffectiveAuthorityMap,
  GeoJsonPolygon,
  UserRole,
} from '@milkmania/shared';
import { apiFetchBlob, apiRequest, buildQueryString, setCsrfToken } from './api-client';
import type { PaginationMeta } from '@/components/ui/DataTable';

export interface PaginatedResponse<T> {
  items: T[];
  meta: PaginationMeta;
}

export interface VendorAuthUser {
  id: string;
  role: UserRole;
  fullName: string;
  email: string | null;
  phone: string;
  vendorProfile: {
    id: string;
    companyName: string;
    contactPhone: string;
    ratePerLitreMinor: number;
    isActive: boolean;
  } | null;
  authorityPanel?: AuthorityPanel | null;
  effectiveAuthority?: EffectiveAuthorityMap | null;
}

export interface DemandPouchItem {
  milkPouchId?: string;
  pouchName: string;
  volumeMl: number;
  quantity: number;
  totalVolumeMl?: number;
}

export interface CustomMilkDemandChange {
  date?: string;
  customerId: string;
  fullName: string;
  phone: string;
  addressLine: string;
  pincode: string | null;
  zoneName: string | null;
  deliveryBoyId: string | null;
  deliveryBoyName: string | null;
  changeType: 'EXTRA' | 'REDUCED' | 'SKIPPED';
  baselinePouches: number;
  baselineVolumeMl: number;
  requestedPouches: number;
  requestedVolumeMl: number;
  deltaPouches: number;
  deltaVolumeMl: number;
  estimatedAmountMinor: number;
  estimatedAmountFormatted: string;
  pouchBreakdown: DemandPouchItem[];
}

export interface UnassignedDemandCustomer {
  customerId: string;
  fullName: string;
  phone: string;
  addressLine: string;
  pincode: string | null;
  zoneName: string | null;
  requiredPouches: number;
  requiredVolumeMl: number;
  baselinePouches: number;
  baselineVolumeMl: number;
  deltaPouches: number;
  deltaVolumeMl: number;
  source: string;
  pouchBreakdown: DemandPouchItem[];
}

export interface DemandBoyRow {
  deliveryBoyId: string;
  fullName: string;
  phone: string;
  employeeCode: string | null;
  activeCustomerCount: number;
  requiredPouches: number;
  requiredVolumeMl: number;
  requiredLitres?: number;
  baselinePouches?: number;
  baselineVolumeMl?: number;
  deltaPouches?: number;
  deltaVolumeMl?: number;
  extraRequestCount?: number;
  extraVolumeMl?: number;
  pouchBreakdown?: DemandPouchItem[];
  coveringForAbsentBoy: boolean;
}

export interface DemandDailyBreakdownRow {
  date: string;
  activeCustomerCount: number;
  pausedCount: number;
  totalPouches: number;
  totalVolumeMl: number;
  totalLitres: number;
  extraRequestCount: number;
  extraVolumeMl: number;
}

export interface VendorDemandResponse {
  date: string;
  fromDate?: string;
  toDate?: string;
  dayCount?: number;
  cutoff?: {
    cutoffHourIst: number;
    cutoffMinuteIst: number;
    cutoffEnabled: boolean;
    cutoffLabel: string;
    isLockedForDate: boolean;
  };
  activeCustomerCount?: number;
  pausedCount?: number;
  totalPouches: number;
  totalVolumeMl: number;
  totalLitres: number;
  baselinePouches?: number;
  baselineVolumeMl?: number;
  baselineLitres?: number;
  deltaPouches?: number;
  deltaVolumeMl?: number;
  deltaLitres?: number;
  extraRequestCount?: number;
  extraVolumeMl?: number;
  extraLitres?: number;
  pouchBreakdown?: DemandPouchItem[];
  unassignedDemand?: {
    customerCount: number;
    requiredPouches: number;
    requiredVolumeMl: number;
    requiredLitres: number;
    pouchBreakdown: DemandPouchItem[];
    customers: UnassignedDemandCustomer[];
  };
  customDemandChanges?: CustomMilkDemandChange[];
  deliveryBoys: DemandBoyRow[];
  dailyBreakdown?: DemandDailyBreakdownRow[];
}

export interface LeakageClaimItem {
  id: string;
  wastedPouches: number;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  capturedAt: string;
  notes: string | null;
  reviewNote: string | null;
  reviewedByName: string | null;
  reviewedAt: string | null;
  photoUrl: string;
}

export interface BoySheetRow {
  allocationId: string;
  batchId: string;
  supplyDate?: string;
  vendorName: string;
  deliveryBoyId: string;
  deliveryBoyName: string;
  employeeCode: string | null;
  allocatedPouches: number;
  allocatedVolumeMl?: number;
  allocatedLitres?: number;
  deliveredPouches: number;
  approvedLeakagePouches: number;
  pendingLeakagePouches: number;
  returnedPouches: number;
  accountedPouches: number;
  variancePouches: number;
  isBalanced: boolean;
  claims: LeakageClaimItem[];
}

export interface VendorReconciliationResponse {
  date: string;
  fromDate?: string;
  toDate?: string;
  batches: Array<{
    id: string;
    vendorId: string;
    vendorName: string;
    supplyDate: string;
    totalImportedPouches: number;
    totalImportedVolumeMl: number;
    notes: string | null;
  }>;
  totals: {
    totalImportedPouches: number;
    totalImportedVolumeMl?: number;
    totalImportedLitres?: number;
    allocatedVolumeMl?: number;
    allocatedLitres?: number;
    unallocatedPouches: number;
    unallocatedVolumeMl?: number;
    unallocatedLitres?: number;
    allocatedPouches: number;
    deliveredPouches: number;
    approvedLeakagePouches: number;
    pendingLeakagePouches: number;
    returnedPouches: number;
    accountedPouches: number;
    variancePouches: number;
    isBalanced: boolean;
  };
  boySheets: BoySheetRow[];
  pendingClaims: Array<{
    id: string;
    allocationId: string | null;
    deliveryBoyId: string;
    deliveryBoyName: string;
    supplyDate: string;
    wastedPouches: number;
    capturedAt: string;
    notes: string | null;
    status: string;
    photoUrl: string;
  }>;
}

export type VendorAlertCategory =
  | 'LEAKAGE'
  | 'BULK_MILK'
  | 'UNASSIGNED_DEMAND'
  | 'ZERO_ZERO_GAP'
  | 'PAUSED_TOMORROW'
  | 'LOW_STOCK'
  | 'PENDING_CUSTOMER';

export interface VendorAlertItem {
  id: string;
  category: VendorAlertCategory;
  categoryLabel: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  severityLabel: string;
  title: string;
  description: string;
  targetDate: string;
  entityId: string;
  customerId?: string | null;
  customerName?: string | null;
  deliveryBoyName?: string | null;
  phone?: string | null;
  actionType:
    | 'REVIEW_LEAKAGE'
    | 'AUTO_ASSIGN_PARTNER'
    | 'OPEN_DISPATCH'
    | 'OPEN_RECONCILIATION'
    | 'APPROVE_CUSTOMER'
    | 'CONTACT_CUSTOMER'
    | 'VIEW_STOCK';
  actionLabel: string;
  actionHref: string;
  createdAt: string;
}

export interface VendorAlertsResponse {
  generatedAt: string;
  todayYmd: string;
  tomorrowYmd: string;
  summary: {
    total: number;
    critical: number;
    warning: number;
    info: number;
    byCategory: Record<VendorAlertCategory, number>;
  };
  alerts: VendorAlertItem[];
}

export interface VendorProfileDto {
  id: string;
  userId: string;
  fullName: string;
  companyName: string;
  phone: string;
  email: string | null;
  ratePerLitreMinor: number;
  locationAddress?: string | null;
  isActive: boolean;
}

export interface DeliveryBoyDto {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  employeeCode: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  licenseNumber: string | null;
  bloodGroup: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  address: string | null;
  aadhaarNumber: string | null;
  panNumber: string | null;
  nonCriminalCertNumber: string | null;
  hasAadhaarImage: boolean;
  hasPanImage: boolean;
  hasNonCriminalCertImage: boolean;
  salaryMode?: 'PER_LITRE' | 'PERCENTAGE';
  ratePerLitreMinor?: number;
  commissionBps?: number;
  payPlanType?: 'PER_DELIVERY' | 'SALARIED';
  baseSalaryMinor?: number;
  cashLimitMinor?: number;
  accountStatus?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED';
  notes: string | null;
  isActive: boolean;
  _count: {
    assignedZones: number;
    assignedCustomers: number;
  };
  createdAt: string;
}

export interface ZonePincodeItem {
  id: string;
  pincode: string;
  city: string | null;
  areaName: string | null;
  isActive: boolean;
}

export interface DetectedPincodeDto {
  pincode: string;
  city: string | null;
  areaName: string | null;
}

export interface PlaceSearchResultDto {
  label: string;
  lat: number;
  lng: number;
  boundingBox?: [number, number, number, number];
}

export interface DeliveryZoneDto {
  id: string;
  city: string | null;
  name: string;
  color: string;
  geoJsonPolygon: GeoJsonPolygon;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  assignedVendorId: string | null;
  assignedDeliveryBoyId: string | null;
  isActive: boolean;
  priority: number;
  assignedVendor?: {
    id: string;
    fullName: string;
    companyName: string;
    phone: string;
    locationAddress: string | null;
    isActive: boolean;
  } | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  pincodes?: ZonePincodeItem[];
  _count: {
    customers: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface TestPointResultDto {
  matched: boolean;
  zone: {
    zoneId: string;
    zoneName: string;
    color: string;
    priority: number;
    assignedDeliveryBoyId: string | null;
    assignedDeliveryBoy: {
      id: string;
      employeeCode: string | null;
      fullName: string;
      phone: string;
    } | null;
  } | null;
}

export interface CustomerDto {
  id: string;
  userId: string;
  fullName: string;
  phone: string;
  email: string | null;
  addressLine: string;
  landmark: string | null;
  pincode?: string | null;
  latitude: number | null;
  longitude: number | null;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  submissionSource: CustomerSubmissionSource;
  rejectionReason: string | null;
  zoneId: string | null;
  assignedDeliveryBoyId: string | null;
  balanceMinor: number;
  notes: string | null;
  isActive: boolean;
  zone: {
    id: string;
    name: string;
    color: string;
    isActive: boolean;
  } | null;
  assignedDeliveryBoy: {
    id: string;
    employeeCode: string | null;
    fullName: string;
    phone: string;
    isActive: boolean;
  } | null;
  createdAt: string;
  updatedAt: string;
}

export interface MilkPouchDto {
  id: string;
  name: string;
  volumeMl: number;
  priceMinor: number;
  priceFormatted: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface CustomerCalendarMonthDto {
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  defaultPlan: Array<{
    milkPouchId: string;
    name: string;
    volumeMl: number;
    unitPriceMinor: number;
    quantity: number;
  }>;
  summary: {
    activeDeliveryDays: number;
    leaveDaysCount: number;
    overrideDaysCount?: number;
    totalLitresMl: number;
    totalEstimatedAmountMinor: number;
  };
  days: Array<{
    date: string;
    isDeliverable: boolean;
    onLeave: boolean;
    leaveReason: string | null;
    totalPouches: number;
    totalLitresMl: number;
    estimatedAmountMinor: number;
    source: string;
  }>;
}

export const vendorAuthApi = {
  async login(identifier: string, password: string) {
    const res = await apiRequest<{ user: VendorAuthUser; csrfToken?: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: { identifier, password, clientType: 'web' },
        skipCsrf: true,
        skipAutoRefresh: true,
      },
    );
    if (res.csrfToken) setCsrfToken(res.csrfToken);
    return res;
  },
  me() {
    return apiRequest<{ user: VendorAuthUser }>('/auth/me');
  },
  async logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST', body: {}, skipAutoRefresh: true });
    } finally {
      setCsrfToken(null);
    }
  },
};

export const vendorOpsApi = {
  listVendors(signal?: AbortSignal) {
    return apiRequest<{ items: VendorProfileDto[] }>('/vendor/vendors', { signal });
  },
  getAlerts(signal?: AbortSignal) {
    return apiRequest<VendorAlertsResponse>('/vendor/alerts', { signal });
  },
  getDemand(params?: string | { date?: string; fromDate?: string; toDate?: string }) {
    const qs =
      typeof params === 'string'
        ? buildQueryString({ date: params })
        : buildQueryString(params ?? {});
    return apiRequest<VendorDemandResponse>(`/vendor/demand${qs}`);
  },
  upsertBatch(body: {
    supplyDate: string;
    totalImportedPouches: number;
    totalImportedVolumeMl?: number;
    notes?: string;
  }) {
    return apiRequest<{
      id: string;
      supplyDate: string;
      totalImportedPouches: number;
      totalImportedVolumeMl: number;
    }>('/vendor/batches', { method: 'POST', body });
  },
  setAllocations(
    batchId: string,
    allocations: Array<{
      deliveryBoyId: string;
      allocatedPouches: number;
      allocatedVolumeMl?: number;
      notes?: string;
    }>,
  ) {
    return apiRequest(`/vendor/batches/${batchId}/allocations`, {
      method: 'POST',
      body: { allocations },
    });
  },
  updateReturns(allocationId: string, returnedPouches: number, notes?: string) {
    return apiRequest(`/vendor/allocations/${allocationId}/returns`, {
      method: 'PATCH',
      body: { returnedPouches, notes },
    });
  },
  getReconciliation(
    params?: string | { date?: string; fromDate?: string; toDate?: string },
  ) {
    const qs =
      typeof params === 'string'
        ? buildQueryString({ date: params })
        : buildQueryString(params ?? {});
    return apiRequest<VendorReconciliationResponse>(`/vendor/reconciliation${qs}`);
  },
  reviewLeakage(claimId: string, decision: 'APPROVE' | 'REJECT', reviewNote?: string) {
    return apiRequest(`/vendor/leakage/${claimId}/review`, {
      method: 'POST',
      body: { decision, reviewNote },
    });
  },
  fetchLeakagePhoto(claimId: string) {
    return apiFetchBlob(`/vendor/leakage/${claimId}/photo`);
  },
  getOwnerOverview(q?: string) {
    return apiRequest<{
      todayYmd: string;
      tomorrowYmd: string;
      cutoffHourIst: number;
      cutoffMinuteIst: number;
      kpis: {
        approvedCustomers: number;
        activeMilkSubscriptions: number;
        recentSalesFormatted: string;
        totalWalletBalanceFormatted: string;
        lowStockCount: number;
        openTicketsCount: number;
        todayDeliveredCount: number;
        todayTotalScheduled: number;
      };
      tomorrowDemand?: {
        date: string;
        totalLitres: number;
        totalPouches: number;
        totalVolumeMl: number;
        baselineLitres: number;
        deltaLitres: number;
        extraRequestCount: number;
        extraLitres: number;
        unassignedCustomerCount: number;
        unassignedLitres: number;
        pouchBreakdown: DemandPouchItem[];
      } | null;
      extraMilkRequestsTomorrow?: Array<{
        customerId: string;
        customerName: string;
        phone: string;
        zoneName: string | null;
        deliveryBoyName: string | null;
        changeType: 'EXTRA' | 'REDUCED' | 'SKIPPED';
        baselineVolumeMl: number;
        requestedVolumeMl: number;
        deltaVolumeMl: number;
        requestedPouches: number;
        estimatedAmountFormatted: string;
        pouchBreakdown: DemandPouchItem[];
      }>;
      lowStockProducts: Array<{ id: string; name: string; stockQty: number; unitLabel: string }>;
      productMargins: Array<{
        id: string;
        name: string;
        sku: string | null;
        costPriceFormatted: string;
        priceFormatted: string;
        marginFormatted: string;
        marginPct: number;
        stockQty: number;
      }>;
      heldCustomersTomorrow: Array<{
        leaveId: string;
        customerId: string;
        customerName: string;
        phone: string;
        reason: string;
      }>;
      recentOrders: Array<{
        id: string;
        orderNumber: string;
        customerName: string;
        customerPhone: string;
        status: string;
        paymentMethod: string;
        totalAmountFormatted: string;
        itemCount: number;
        createdAt: string;
      }>;
    }>(`/vendor/owner-overview${buildQueryString({ q })}`);
  },
  getOwnerHistory(fromDate?: string, toDate?: string) {
    return apiRequest<{
      fromDate: string;
      toDate: string;
      totals: {
        importedPouches: number;
        deliveredPouches: number;
        deliveredLitres: number;
        approvedLeakagePouches: number;
        storeOrdersCount: number;
        storeSalesMinor: number;
        storeSalesFormatted: string;
        milkRevenueMinor: number;
        milkRevenueFormatted: string;
      };
      dailyRows: Array<{
        date: string;
        importedPouches: number;
        deliveredPouches: number;
        deliveredLitres: number;
        approvedLeakagePouches: number;
        storeOrdersCount: number;
        storeSalesMinor: number;
        storeSalesFormatted: string;
        milkRevenueMinor: number;
        milkRevenueFormatted: string;
      }>;
      orders: Array<{
        id: string;
        orderNumber: string;
        customerName: string;
        customerPhone: string;
        status: string;
        paymentMethod: string;
        totalAmountFormatted: string;
        itemCount: number;
        createdAt: string;
      }>;
    }>(`/vendor/owner-history${buildQueryString({ fromDate, toDate })}`);
  },
};

export const vendorZonesApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      isActive?: 'true' | 'false' | '';
      assignedDeliveryBoyId?: string;
      sortBy?: 'createdAt' | 'name' | 'priority' | 'isActive';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<DeliveryZoneDto>>(
      `/zones${buildQueryString(params)}`,
      { signal },
    );
  },
  create(body: {
    city?: string | null;
    name: string;
    color?: string;
    geoJsonPolygon: GeoJsonPolygon;
    assignedVendorId?: string | null;
    assignedDeliveryBoyId?: string | null;
    isActive?: boolean;
    priority?: number;
    pincodes?: Array<{
      pincode: string;
      city?: string | null;
      areaName?: string | null;
    }>;
  }) {
    return apiRequest<DeliveryZoneDto>('/zones', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      city: string | null;
      name: string;
      color: string;
      geoJsonPolygon: GeoJsonPolygon;
      assignedVendorId: string | null;
      assignedDeliveryBoyId: string | null;
      isActive: boolean;
      priority: number;
      pincodes: Array<{
        pincode: string;
        city?: string | null;
        areaName?: string | null;
      }>;
    }>,
  ) {
    return apiRequest<DeliveryZoneDto>(`/zones/${id}`, { method: 'PATCH', body });
  },
  remove(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/zones/${id}`,
      { method: 'DELETE' },
    );
  },
  testPoint(latitude: number, longitude: number) {
    return apiRequest<TestPointResultDto>('/zones/test-point', {
      method: 'POST',
      body: { latitude, longitude },
    });
  },
  detectPincodes(geoJsonPolygon: GeoJsonPolygon) {
    return apiRequest<{ detected: DetectedPincodeDto[] }>('/zones/detect-pincodes', {
      method: 'POST',
      body: { geoJsonPolygon },
    });
  },
  searchPlaces(q: string, signal?: AbortSignal) {
    return apiRequest<{ items: PlaceSearchResultDto[] }>(
      `/zones/search-place${buildQueryString({ q })}`,
      { signal },
    );
  },
  checkPincode(pincode: string) {
    return apiRequest<{
      pincode: string;
      serviceable: boolean;
      city: string | null;
      areaName: string | null;
      zoneId: string | null;
      zoneName: string | null;
      assignedDeliveryBoyId: string | null;
      assignedDeliveryBoyName: string | null;
      deliveryPartnerAssigned: boolean;
    }>(`/public/pincode-check?pincode=${encodeURIComponent(pincode)}`);
  },
};

export const vendorCustomersApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      approvalStatus?: CustomerApprovalStatus | '';
      isActive?: 'true' | 'false' | '';
      zoneId?: string;
      deliveryBoyId?: string;
      sortBy?: 'createdAt' | 'fullName' | 'approvalStatus' | 'balanceMinor';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<CustomerDto>>(
      `/customers${buildQueryString(params)}`,
      { signal },
    );
  },
  getById(id: string, signal?: AbortSignal) {
    return apiRequest<CustomerDto>(`/customers/${id}`, { signal });
  },
  getCalendar(id: string, year: number, month: number, signal?: AbortSignal) {
    return apiRequest<CustomerCalendarMonthDto>(
      `/customers/${id}/calendar${buildQueryString({ year, month })}`,
      { signal },
    );
  },
  updateMilkPlan(
    customerId: string,
    items: Array<{ milkPouchId: string; quantity: number }>,
  ) {
    return apiRequest(`/calendar/customers/${customerId}/plan`, {
      method: 'PUT',
      body: { items },
    });
  },
  autoAssignPartner(customerId: string) {
    return apiRequest<{
      customerId: string;
      zoneId?: string | null;
      zoneName?: string | null;
      assignedDeliveryBoyId: string | null;
      assignedDeliveryBoyName?: string | null;
      message?: string;
    }>(`/deliveries/auto-assign/${customerId}`, {
      method: 'POST',
      body: { apply: true },
    });
  },
  create(body: {
    fullName: string;
    phone: string;
    email?: string | null;
    password?: string;
    addressLine: string;
    landmark?: string | null;
    pincode?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    zoneId?: string | null;
    assignedDeliveryBoyId?: string | null;
    notes?: string | null;
  }) {
    return apiRequest<CustomerDto>('/customers', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      fullName: string;
      phone: string;
      email: string | null;
      addressLine: string;
      landmark: string | null;
      pincode: string | null;
      latitude: number | null;
      longitude: number | null;
      zoneId: string | null;
      assignedDeliveryBoyId: string | null;
      notes: string | null;
      isActive: boolean;
    }>,
  ) {
    return apiRequest<CustomerDto>(`/customers/${id}`, { method: 'PATCH', body });
  },
  remove(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/customers/${id}`,
      { method: 'DELETE' },
    );
  },
  approve(
    id: string,
    body: { zoneId?: string | null; assignedDeliveryBoyId?: string | null },
  ) {
    return apiRequest<CustomerDto>(`/customers/${id}/approve`, {
      method: 'POST',
      body,
    });
  },
  reject(id: string, reason: string) {
    return apiRequest<CustomerDto>(`/customers/${id}/reject`, {
      method: 'POST',
      body: { reason },
    });
  },
};

export const vendorDeliveryBoysApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      isActive?: 'true' | 'false' | '';
      sortBy?: 'createdAt' | 'fullName' | 'isActive';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<DeliveryBoyDto>>(
      `/delivery-boys${buildQueryString(params)}`,
      { signal },
    );
  },
  create(body: {
    fullName: string;
    phone: string;
    email?: string | null;
    password: string;
    employeeCode?: string;
    vehicleType?: string;
    vehicleNumber?: string;
    licenseNumber?: string;
    bloodGroup?: string;
    emergencyContactName?: string;
    emergencyContactPhone?: string;
    address?: string;
    aadhaarNumber?: string;
    panNumber?: string;
    nonCriminalCertNumber?: string;
    salaryMode?: 'PER_LITRE' | 'PERCENTAGE';
    ratePerLitreMinor?: number;
    commissionBps?: number;
    payPlanType?: 'PER_DELIVERY' | 'SALARIED';
    baseSalaryMinor?: number;
    cashLimitMinor?: number;
    accountStatus?: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED';
    notes?: string;
    isActive?: boolean;
  }) {
    return apiRequest<DeliveryBoyDto>('/delivery-boys', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      fullName: string;
      phone: string;
      email: string | null;
      password: string;
      employeeCode: string;
      vehicleType: string;
      vehicleNumber: string;
      licenseNumber: string;
      bloodGroup: string | null;
      emergencyContactName: string | null;
      emergencyContactPhone: string | null;
      address: string | null;
      aadhaarNumber: string | null;
      panNumber: string | null;
      nonCriminalCertNumber: string | null;
      salaryMode: 'PER_LITRE' | 'PERCENTAGE';
      ratePerLitreMinor: number;
      commissionBps: number;
      payPlanType: 'PER_DELIVERY' | 'SALARIED';
      baseSalaryMinor: number;
      cashLimitMinor: number;
      accountStatus: 'ACTIVE' | 'INACTIVE' | 'ON_LEAVE' | 'SUSPENDED';
      notes: string;
      isActive: boolean;
    }>,
  ) {
    return apiRequest<DeliveryBoyDto>(`/delivery-boys/${id}`, {
      method: 'PATCH',
      body,
    });
  },
  uploadDocument(id: string, docType: 'aadhaar' | 'pan' | 'non-criminal', file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<DeliveryBoyDto>(`/delivery-boys/${id}/documents/${docType}`, {
      method: 'POST',
      body: formData,
    });
  },
  getDocumentBlob(
    id: string,
    docType: 'aadhaar' | 'pan' | 'non-criminal',
    signal?: AbortSignal,
  ) {
    return apiFetchBlob(`/delivery-boys/${id}/documents/${docType}`, signal);
  },
  deleteDocument(id: string, docType: 'aadhaar' | 'pan' | 'non-criminal') {
    return apiRequest<DeliveryBoyDto>(`/delivery-boys/${id}/documents/${docType}`, {
      method: 'DELETE',
    });
  },
  deactivate(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/delivery-boys/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const vendorMilkPouchesApi = {
  list(params: { activeOnly?: 'true' | 'false'; limit?: number } = {}, signal?: AbortSignal) {
    return apiRequest<PaginatedResponse<MilkPouchDto>>(
      `/milk-pouches${buildQueryString(params)}`,
      { signal },
    );
  },
};
