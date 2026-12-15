import type {
  AuthorityPanel,
  CustomerApprovalStatus,
  EffectiveAuthorityMap,
  UserRole,
} from '@milkmania/shared';
import {
  apiRequest,
  attemptSessionRefresh,
  buildQueryString,
  hasDeliverySessionHint,
  setCsrfToken,
  setDeliverySessionHint,
} from './api-client';

export interface DeliveryBoyProfile {
  id: string;
  employeeCode: string | null;
  vehicleType: string | null;
  vehicleNumber: string | null;
  isActive: boolean;
}

export interface DeliveryAuthUser {
  id: string;
  role: UserRole;
  fullName: string;
  email: string | null;
  phone: string;
  isActive: boolean;
  deliveryBoyProfile: DeliveryBoyProfile | null;
  authorityPanel?: AuthorityPanel | null;
  effectiveAuthority?: EffectiveAuthorityMap | null;
}

export interface RouteItem {
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  priceMinor: number;
  quantity: number;
  totalVolumeMl: number;
  lineAmountMinor: number;
}

export interface DeliveryStop {
  customerId: string;
  userId: string;
  fullName: string;
  addressLine: string;
  landmark: string | null;
  pincode?: string | null;
  latitude: number | null;
  longitude: number | null;
  zone: { id: string; name: string; color: string } | null;
  societyGroup?: { id: string; name: string; sortOrder: number } | null;
  routeSequenceOrder?: number;
  isSubstituteStop?: boolean;
  originalDeliveryBoyName?: string | null;
  deliveryStatus?: 'SCHEDULED' | 'DELIVERED' | 'SKIPPED_LEAVE' | 'MISSED';
  deliveredAt?: string | null;
  source: 'DEFAULT_PLAN' | 'OVERRIDE';
  items: RouteItem[];
  totalPouches: number;
  totalLitresMl: number;
  baselinePouches?: number;
  baselineLitresMl?: number;
  deltaPouches?: number;
  deltaLitresMl?: number;
}

export interface AssignedRouteZone {
  id: string;
  name: string;
  color: string;
  isCoverZone?: boolean;
  pincodes: Array<{
    pincode: string;
    areaName: string | null;
    city: string | null;
  }>;
  customerCount: number;
}

export interface UnscheduledRouteCustomer {
  customerId: string;
  fullName: string;
  addressLine: string;
  landmark: string | null;
  pincode: string | null;
  latitude: number | null;
  longitude: number | null;
  zone: { id: string; name: string; color: string } | null;
  reason: 'ON_LEAVE' | 'ZERO_OVERRIDE' | 'NO_MILK_PLAN';
  reasonLabel: string;
}

export interface RouteExtraOrder {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  deliveryAddress: string;
  status: string;
  statusLabel: string;
  paymentMethodLabel: string;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  itemsSummary: string;
  createdAt: string;
}

export interface PartnerOtherOrderItem {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  zoneName: string | null;
  pincode: string | null;
  deliveryAddress: string;
  deliveryNote: string | null;
  latitude: number | null;
  longitude: number | null;
  status: 'PLACED' | 'CONFIRMED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  statusLabel: string;
  paymentMethod: string;
  paymentMethodLabel: string;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  codPayableMinor: number;
  codPayableFormatted: string;
  items: Array<{
    productName: string;
    unitLabel: string;
    quantity: number;
    lineTotalMinor: number;
  }>;
  itemsSummary: string;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerOtherOrdersResponse {
  summary: {
    total: number;
    activeCount: number;
    placedCount: number;
    confirmedCount: number;
    outForDeliveryCount: number;
    deliveredCount: number;
    cancelledCount: number;
    activeCodMinor: number;
    activeCodFormatted: string;
  };
  items: PartnerOtherOrderItem[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface DeliveryRouteResponse {
  date: string;
  deliveryBoyId: string;
  substitutedOut?: boolean;
  coveringBoyCount?: number;
  assignedZones?: AssignedRouteZone[];
  assignedCustomersCount?: number;
  deliveredCustomersCount?: number;
  allocation?: {
    id: string;
    allocatedPouches: number;
    returnedPouches: number;
    leakageClaims: Array<{
      id: string;
      wastedPouches: number;
      status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
      capturedAt: string;
      notes: string | null;
    }>;
  } | null;
  leakageClaims?: Array<{
    id: string;
    allocationId?: string | null;
    wastedPouches: number;
    status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
    capturedAt: string;
    notes: string | null;
    reviewNote?: string | null;
  }>;
  deliveries: DeliveryStop[];
  unscheduledCustomers?: UnscheduledRouteCustomer[];
  extraOrders?: RouteExtraOrder[];
  totalsByPouch: Array<{
    milkPouchId: string;
    name: string;
    volumeMl: number;
    totalQuantity: number;
    totalVolumeMl: number;
  }>;
  totalPouches: number;
  totalLitresMl: number;
  activeCustomerCount: number;
  skippedOnLeaveCount: number;
}

export interface MyEarningsResponse {
  periodMonth: string;
  startDate: string;
  endDate: string;
  earnings: {
    salaryMode: 'PER_LITRE' | 'PERCENTAGE';
    payPlanType?: 'PER_DELIVERY' | 'SALARIED';
    baseSalaryMinor?: number;
    ratePerLitreMinor: number;
    commissionBps: number;
    totalLitres: number;
    deliveredPouches: number;
    grossSalaryMinor: number;
    statementStatus: 'DRAFT' | 'APPROVED' | 'PAID' | null;
  } | null;
}

export interface MyCodCollectionItem {
  id: string;
  customerId: string;
  customerName: string;
  sourceType: string;
  collectionDate: string;
  amountMinor: number;
  notes: string | null;
  collectedAt: string;
  handoverId: string | null;
}

export interface MyCodHandoverItem {
  id: string;
  amountMinor: number;
  declaredMinor: number;
  verifiedMinor: number;
  varianceMinor: number;
  confirmedByName: string;
  confirmedAt: string;
  notes: string | null;
}

export interface MyCodCashResponse {
  summary: {
    deliveryBoyId: string;
    totalCollectedMinor: number;
    totalHandedOverMinor: number;
    cashInHandMinor: number;
  };
  recentCollections?: MyCodCollectionItem[];
  recentHandovers?: MyCodHandoverItem[];
}

export interface MyCashEntryItem {
  id: string;
  entryType:
    | 'ADVANCE'
    | 'CHANGE_FLOAT'
    | 'EXPENSE_ALLOWANCE'
    | 'BONUS_HANDOUT'
    | 'REPAYMENT'
    | 'SALARY_DEDUCTION';
  entryTypeLabel: string;
  paymentMode: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'SALARY_DEDUCTION';
  paymentModeLabel: string;
  amountMinor: number;
  amountFormatted: string;
  isRecoverable: boolean;
  entryDate: string;
  referenceNo: string | null;
  notes: string;
  recordedByName: string;
}

export interface MyCashEntriesResponse {
  summary: {
    totalGivenMinor: number;
    totalGivenFormatted: string;
    recoverableGivenMinor: number;
    repaidMinor: number;
    salaryRecoveredMinor: number;
    expenseMinor: number;
    bonusMinor: number;
    outstandingAdvanceMinor: number;
    outstandingAdvanceFormatted: string;
  };
  items: MyCashEntryItem[];
}

export interface SubmittedCustomer {
  id: string;
  fullName: string;
  addressLine: string;
  landmark: string | null;
  pincode?: string | null;
  approvalStatus: CustomerApprovalStatus;
  approvalStatusLabel: string;
  rejectionReason: string | null;
  zone: { id: string; name: string } | null;
  createdAt: string;
}

export const deliveryAuthApi = {
  async login(identifier: string, password: string) {
    const res = await apiRequest<{ user: DeliveryAuthUser; csrfToken?: string }>(
      '/auth/login',
      {
        method: 'POST',
        body: { identifier, password, clientType: 'web' },
        skipCsrf: true,
        skipAutoRefresh: true,
      },
    );
    if (res.csrfToken) setCsrfToken(res.csrfToken);
    setDeliverySessionHint(true);
    return res;
  },
  async me(): Promise<{ user: DeliveryAuthUser | null }> {
    const res = await apiRequest<{ user: DeliveryAuthUser | null }>('/auth/session', {
      skipAutoRefresh: true,
    });
    if (res.user) {
      setDeliverySessionHint(true);
      return res;
    }
    if (hasDeliverySessionHint()) {
      const refreshed = await attemptSessionRefresh();
      if (refreshed) {
        return { user: refreshed };
      }
      setDeliverySessionHint(false);
    }
    return { user: null };
  },
  async logout() {
    try {
      await apiRequest<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
        body: {},
        skipAutoRefresh: true,
      });
    } finally {
      setCsrfToken(null);
      setDeliverySessionHint(false);
    }
  },
};

export const deliveryApi = {
  getRouteByDate(date: string) {
    return apiRequest<DeliveryRouteResponse>(
      `/deliveries/route${buildQueryString({ date })}`,
    );
  },
  listOtherOrders(params?: {
    status?:
      | 'ALL'
      | 'ACTIVE'
      | 'PLACED'
      | 'CONFIRMED'
      | 'OUT_FOR_DELIVERY'
      | 'DELIVERED'
      | 'CANCELLED';
    search?: string;
    page?: number;
    limit?: number;
  }) {
    return apiRequest<PartnerOtherOrdersResponse>(
      `/deliveries/other-orders${buildQueryString(params ?? {})}`,
    );
  },
  updateOtherOrderStatus(
    orderId: string,
    status: 'OUT_FOR_DELIVERY' | 'DELIVERED',
  ) {
    return apiRequest<{
      id: string;
      orderNumber: string;
      status: string;
      statusLabel: string;
    }>(`/deliveries/other-orders/${orderId}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },
  markDelivered(payload: {
    customerId: string;
    date: string;
    codCollectedMinor?: number;
    deliveryLatitude?: number;
    deliveryLongitude?: number;
    notes?: string;
  }) {
    return apiRequest<{
      ok: boolean;
      deliveryStatus: string;
      distanceMeters?: number | null;
      tooFarWarning?: boolean;
    }>('/deliveries/mark-delivered', {
      method: 'POST',
      body: payload,
    });
  },
  submitLeakageClaim(params: {
    date: string;
    wastedPouches: number;
    photo: File;
    notes?: string;
  }) {
    const form = new FormData();
    form.append('date', params.date);
    form.append('wastedPouches', String(params.wastedPouches));
    form.append('capturedAt', new Date().toISOString());
    if (params.notes?.trim()) {
      form.append('notes', params.notes.trim());
    }
    form.append('photo', params.photo);
    return apiRequest<{ id: string; status: string }>('/deliveries/leakage-claims', {
      method: 'POST',
      body: form,
    });
  },
  submitCustomer(input: {
    fullName: string;
    phone: string;
    email?: string;
    addressLine: string;
    landmark?: string;
    latitude?: number | null;
    longitude?: number | null;
    notes?: string;
  }) {
    return apiRequest<SubmittedCustomer>('/customers/submit', {
      method: 'POST',
      body: input,
    });
  },
  listMySubmissions(params?: {
    page?: number;
    limit?: number;
    search?: string;
    approvalStatus?: CustomerApprovalStatus | '';
    sortBy?: 'createdAt' | 'fullName' | 'approvalStatus';
    sortOrder?: 'asc' | 'desc';
  }) {
    return apiRequest<{
      items: SubmittedCustomer[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/customers/my-submissions${buildQueryString(params ?? {})}`);
  },
  getMyEarnings(month?: string) {
    return apiRequest<MyEarningsResponse>(`/salary/my${buildQueryString({ month })}`);
  },
  getMyCashEntries() {
    return apiRequest<MyCashEntriesResponse>('/salary/cash-entries/my');
  },
  getMyCodCash() {
    return apiRequest<MyCodCashResponse>('/cod-cash/my');
  },
};
