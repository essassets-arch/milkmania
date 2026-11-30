import type {
  AddonOrderStatus,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  GeoJsonPolygon,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
} from '@milkmania/shared';
import {
  apiFetchBlob,
  apiRequest,
  buildQueryString,
  generateIdempotencyKey,
  setCsrfToken,
} from './api-client';
import { istDateBoundsToIso } from './format';
import type {
  AddonOrderDto,
  AddonProductDto,
  AuditLogDto,
  AuthUser,
  CustomerCalendarMonthDto,
  CustomerDto,
  DeliveryBoyDto,
  DeliveryZoneDto,
  FinanceAccountDto,
  FinanceBillingResponseDto,
  FinanceSummaryDto,
  LedgerEntryDto,
  MilkPouchDto,
  P2pPaymentDto,
  PaginatedResponse,
  PromoBannerDto,
  SupplyReconciliationDto,
  SupplyRecordDto,
  TestPointResultDto,
} from './types';

export const authApi = {
  async login(identifier: string, password: string): Promise<{ user: AuthUser; csrfToken: string }> {
    const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/auth/login', {
      method: 'POST',
      body: { identifier, password, clientType: 'web' },
      skipCsrf: true,
      skipAutoRefresh: true,
    });
    setCsrfToken(res.csrfToken);
    return res;
  },
  async me(): Promise<{ user: AuthUser }> {
    return apiRequest<{ user: AuthUser }>('/auth/me');
  },
  async logout(): Promise<void> {
    try {
      await apiRequest<{ ok: boolean }>('/auth/logout', {
        method: 'POST',
        body: {},
        skipAutoRefresh: true,
      });
    } finally {
      setCsrfToken(null);
    }
  },
};

export const deliveryBoysApi = {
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
    email?: string;
    password: string;
    employeeCode?: string;
    vehicleType?: string;
    vehicleNumber?: string;
    licenseNumber?: string;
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
      notes: string;
      isActive: boolean;
    }>,
  ) {
    return apiRequest<DeliveryBoyDto>(`/delivery-boys/${id}`, {
      method: 'PATCH',
      body,
    });
  },
  deactivate(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/delivery-boys/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const zonesApi = {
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
    name: string;
    color?: string;
    geoJsonPolygon: GeoJsonPolygon;
    assignedDeliveryBoyId?: string | null;
    isActive?: boolean;
    priority?: number;
  }) {
    return apiRequest<DeliveryZoneDto>('/zones', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      name: string;
      color: string;
      geoJsonPolygon: GeoJsonPolygon;
      assignedDeliveryBoyId: string | null;
      isActive: boolean;
      priority: number;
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
};

export const customersApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      approvalStatus?: CustomerApprovalStatus | '';
      submissionSource?: CustomerSubmissionSource | '';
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
  create(body: {
    fullName: string;
    phone: string;
    email?: string | null;
    password?: string;
    addressLine: string;
    landmark?: string | null;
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
    body: {
      zoneId?: string | null;
      assignedDeliveryBoyId?: string | null;
      notes?: string | null;
    },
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

export const milkPouchesApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      activeOnly?: 'true' | 'false' | '';
      sortBy?: 'sortOrder' | 'name' | 'volumeMl' | 'priceMinor' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<MilkPouchDto>>(
      `/milk-pouches${buildQueryString(params)}`,
      { signal },
    );
  },
  create(body: {
    name: string;
    volumeMl: number;
    priceMinor: number;
    description?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  }) {
    return apiRequest<MilkPouchDto>('/milk-pouches', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      name: string;
      volumeMl: number;
      priceMinor: number;
      description: string | null;
      isActive: boolean;
      sortOrder: number;
    }>,
  ) {
    return apiRequest<MilkPouchDto>(`/milk-pouches/${id}`, {
      method: 'PATCH',
      body,
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/milk-pouches/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const supplyApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: 'supplyDate' | 'volumeMl' | 'costMinor' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<SupplyRecordDto>>(
      `/supply${buildQueryString(params)}`,
      { signal },
    );
  },
  getReconciliation(date: string, signal?: AbortSignal) {
    return apiRequest<SupplyReconciliationDto>(
      `/supply/reconciliation${buildQueryString({ date })}`,
      { signal },
    );
  },
  create(body: {
    supplyDate: string;
    supplierName: string;
    volumeMl: number;
    fatPercent?: number | null;
    costMinor: number;
    notes?: string | null;
  }) {
    return apiRequest<SupplyRecordDto>('/supply', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      supplyDate: string;
      supplierName: string;
      volumeMl: number;
      fatPercent: number | null;
      costMinor: number;
      notes: string | null;
    }>,
  ) {
    return apiRequest<SupplyRecordDto>(`/supply/${id}`, { method: 'PATCH', body });
  },
  remove(id: string) {
    return apiRequest<{ id: string; deleted: boolean; message: string }>(
      `/supply/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const addonsApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      activeOnly?: 'true' | 'false' | '';
      sortBy?: 'sortOrder' | 'name' | 'priceMinor' | 'stockQty' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<AddonProductDto>>(
      `/addons${buildQueryString(params)}`,
      { signal },
    );
  },
  create(body: {
    name: string;
    unitLabel: string;
    description?: string | null;
    priceMinor: number;
    stockQty?: number;
    imageUrl?: string | null;
    isActive?: boolean;
    sortOrder?: number;
  }) {
    return apiRequest<AddonProductDto>('/addons', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      name: string;
      unitLabel: string;
      description: string | null;
      priceMinor: number;
      stockQty: number;
      imageUrl: string | null;
      isActive: boolean;
      sortOrder: number;
    }>,
  ) {
    return apiRequest<AddonProductDto>(`/addons/${id}`, { method: 'PATCH', body });
  },
  remove(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/addons/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const promoBannersApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      activeOnly?: 'true' | 'false' | '';
      sortBy?: 'displayOrder' | 'title' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<PromoBannerDto>>(
      `/promo-banners${buildQueryString(params)}`,
      { signal },
    );
  },
  create(body: {
    title: string;
    subtitle?: string | null;
    imageUrl?: string | null;
    targetProductId?: string | null;
    isActive?: boolean;
    displayOrder?: number;
  }) {
    return apiRequest<PromoBannerDto>('/promo-banners', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      title: string;
      subtitle: string | null;
      imageUrl: string | null;
      targetProductId: string | null;
      isActive: boolean;
      displayOrder: number;
    }>,
  ) {
    return apiRequest<PromoBannerDto>(`/promo-banners/${id}`, {
      method: 'PATCH',
      body,
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; isActive: boolean; message: string }>(
      `/promo-banners/${id}`,
      { method: 'DELETE' },
    );
  },
};

export const ordersApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: AddonOrderStatus | '';
      customerId?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'totalAmountMinor' | 'status';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<AddonOrderDto>>(
      `/orders${buildQueryString(params)}`,
      { signal },
    );
  },
  updateStatus(
    id: string,
    body: { status: AddonOrderStatus; reason?: string | null },
  ) {
    return apiRequest<AddonOrderDto>(`/orders/${id}/status`, {
      method: 'PATCH',
      body,
    });
  },
};

export const p2pApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      status?: P2pPaymentStatus | '';
      customerId?: string;
      isOverridden?: 'true' | 'false' | '';
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'amountMinor' | 'status';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<P2pPaymentDto>>(
      `/p2p-payments${buildQueryString(params)}`,
      { signal },
    );
  },
  getScreenshotBlob(id: string, signal?: AbortSignal) {
    return apiFetchBlob(`/p2p-payments/${id}/screenshot`, signal);
  },
  override(
    id: string,
    body: { decision: 'APPROVED' | 'REJECTED'; reason: string },
    idempotencyKey?: string,
  ) {
    return apiRequest<P2pPaymentDto & { ledgerEntryId: string }>(
      `/p2p-payments/${id}/override`,
      {
        method: 'POST',
        body,
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey('adm_ovr'),
      },
    );
  },
};

export const financeApi = {
  getSummary(
    params: { fromDate?: string; toDate?: string } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<FinanceSummaryDto>(
      `/finance/summary${buildQueryString({
        fromDate: params.fromDate,
        toDate: params.toDate,
      })}`,
      { signal },
    );
  },
  getBilling(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      fromDate?: string;
      toDate?: string;
      year?: number;
      month?: number;
      customerId?: string;
      sortBy?:
        | 'fullName'
        | 'milkAmountMinor'
        | 'addonAmountMinor'
        | 'totalBilledMinor'
        | 'currentBalanceMinor';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<FinanceBillingResponseDto>(
      `/finance/billing${buildQueryString(params)}`,
      { signal },
    );
  },
  getAccounts(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      balanceFilter?: 'ALL' | 'DUE' | 'CREDIT' | 'SETTLED';
      approvalStatus?: CustomerApprovalStatus | '';
      sortBy?: 'balanceMinor' | 'fullName' | 'createdAt';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<FinanceAccountDto>>(
      `/finance/accounts${buildQueryString(params)}`,
      { signal },
    );
  },
  getLedger(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      customerId?: string;
      entryType?: LedgerEntryType | '';
      direction?: LedgerDirection | '';
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'amountMinor';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PaginatedResponse<LedgerEntryDto>>(
      `/finance/ledger${buildQueryString(params)}`,
      { signal },
    );
  },
};

export const auditApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      action?: string;
      entityType?: string;
      fromDate?: string;
      toDate?: string;
      sortBy?: 'createdAt' | 'action' | 'entityType';
      sortOrder?: 'asc' | 'desc';
    } = {},
    signal?: AbortSignal,
  ) {
    const isoBounds = istDateBoundsToIso(params.fromDate, params.toDate);
    return apiRequest<PaginatedResponse<AuditLogDto>>(
      `/audit-logs${buildQueryString({
        ...params,
        fromDate: isoBounds.fromDate,
        toDate: isoBounds.toDate,
      })}`,
      { signal },
    );
  },
};
