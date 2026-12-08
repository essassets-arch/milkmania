import type { UserRole } from '@milkmania/shared';
import { apiFetchBlob, apiRequest, buildQueryString, setCsrfToken } from './api-client';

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
}

export interface DemandPouchItem {
  milkPouchId?: string;
  pouchName: string;
  volumeMl: number;
  quantity: number;
  totalVolumeMl?: number;
}

export interface CustomMilkDemandChange {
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

export interface VendorDemandResponse {
  date: string;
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
    allocationId: string;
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
  getDemand(date?: string) {
    return apiRequest<VendorDemandResponse>(
      `/vendor/demand${buildQueryString({ date })}`,
    );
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
  getReconciliation(date?: string) {
    return apiRequest<VendorReconciliationResponse>(
      `/vendor/reconciliation${buildQueryString({ date })}`,
    );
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
