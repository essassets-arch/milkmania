import type {
  AddonOrderStatus,
  AuthorityPanel,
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
  AuthorityOverviewDto,
  AuthorityPanelMatrixDto,
  AuthorityPersonDetailDto,
  AuthoritySectionRowDto,
  AuthorityUpdateItemInput,
  AuthUser,
  CodCashBalancesResponseDto,
  CouponDto,
  CustomerCalendarMonthDto,
  CustomerDto,
  DeliveryBoyDto,
  DeliveryZoneDto,
  FinanceAccountDto,
  FinanceBillingResponseDto,
  FinanceSummaryDto,
  LeaveSubstitutionDto,
  LedgerEntryDto,
  MilkPouchDto,
  OperationalRulesDto,
  P2pPaymentDto,
  PaginatedResponse,
  PartnerCashEntriesResponseDto,
  PartnerCashEntryDto,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  PlaceSearchResultDto,
  ProductDemandResponseDto,
  PromoBannerDto,
  RefundRecordDto,
  SalarySummaryResponseDto,
  SupplyReconciliationDto,
  SupplyRecordDto,
  TestPointResultDto,
  VendorDemandDto,
  VendorProfileDto,
  VendorReconciliationDto,
  VendorSuppliedProductInput,
} from './types';

export const authApi = {
  async login(
    identifier: string,
    password: string,
    totpCode?: string,
  ): Promise<{ user: AuthUser; csrfToken: string }> {
    const res = await apiRequest<{ user: AuthUser; csrfToken: string }>('/auth/login', {
      method: 'POST',
      body: {
        identifier,
        password,
        clientType: 'web',
        ...(totpCode ? { totpCode } : {}),
      },
      skipCsrf: true,
      skipAutoRefresh: true,
    });
    setCsrfToken(res.csrfToken);
    return res;
  },
  async setupMfa(): Promise<{
    secret: string;
    otpauthUrl: string;
    backupCodes: string[];
  }> {
    return apiRequest('/auth/mfa/setup', { method: 'POST', body: {} });
  },
  async verifyMfaSetup(code: string): Promise<{ ok: boolean; totpEnabled: boolean }> {
    return apiRequest('/auth/mfa/verify-setup', { method: 'POST', body: { code } });
  },
  async disableMfa(
    currentPassword: string,
    code: string,
  ): Promise<{ ok: boolean; totpEnabled: boolean }> {
    return apiRequest('/auth/mfa/disable', {
      method: 'POST',
      body: { currentPassword, code },
    });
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
  changePassword(body: { currentPassword: string; newPassword: string }) {
    return apiRequest<{ ok: boolean; message: string }>('/auth/change-password', {
      method: 'POST',
      body,
    });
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
    return apiRequest<{ detected: Array<{ pincode: string; city: string | null; areaName: string | null }> }>(
      '/zones/detect-pincodes',
      {
        method: 'POST',
        body: { geoJsonPolygon },
      },
    );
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
      deliveryFeeMinor: number | null;
      zoneId: string | null;
      zoneName: string | null;
      assignedDeliveryBoyId: string | null;
      assignedDeliveryBoyName: string | null;
      deliveryPartnerAssigned: boolean;
    }>(`/public/pincode-check?pincode=${encodeURIComponent(pincode)}`);
  },
};

export const customersApi = {
  list(
    params: {
      page?: number;
      limit?: number;
      search?: string;
      approvalStatus?: CustomerApprovalStatus | '';
      isActive?: 'true' | 'false' | '';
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
      score?: number;
      message?: string;
    }>(`/deliveries/auto-assign/${customerId}`, {
      method: 'POST',
      body: {},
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
    imageUrl?: string | null;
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
      effectiveFromDate: string;
      description: string | null;
      imageUrl: string | null;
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
    category?: 'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL';
    unitLabel: string;
    description?: string | null;
    priceMinor: number;
    mrpMinor?: number;
    costPriceMinor?: number;
    sku?: string | null;
    barcode?: string | null;
    nutritionInfo?: string | null;
    shelfLifeDays?: number | null;
    isSubscriptionEligible?: boolean;
    homeSection?: string;
    stockQty?: number;
    allowCod?: boolean;
    allowPartialCod?: boolean;
    partialCodBps?: number;
    minOrderQty?: number;
    minOrderAmountMinor?: number;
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
      category: 'MILK' | 'DAIRY' | 'VEGETABLES' | 'FRUITS' | 'SEASONAL';
      unitLabel: string;
      description: string | null;
      priceMinor: number;
      mrpMinor: number;
      costPriceMinor: number;
      sku: string | null;
      barcode: string | null;
      nutritionInfo: string | null;
      shelfLifeDays: number | null;
      isSubscriptionEligible: boolean;
      homeSection: string;
      stockQty: number;
      allowCod: boolean;
      allowPartialCod: boolean;
      partialCodBps: number;
      minOrderQty: number;
      minOrderAmountMinor: number;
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

export const catalogMediaApi = {
  uploadImage(file: File) {
    const formData = new FormData();
    formData.append('file', file);
    return apiRequest<{
      fileKey: string;
      imageUrl: string;
      mimeType: string;
      sizeBytes: number;
    }>('/public/media/upload', {
      method: 'POST',
      body: formData,
    });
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
      productId?: string;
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
  productDemand(
    params: {
      status?: AddonOrderStatus | '';
      productId?: string;
      fromDate?: string;
      toDate?: string;
      search?: string;
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<ProductDemandResponseDto>(
      `/orders/product-demand${buildQueryString(params)}`,
      { signal },
    );
  },
  createOnBehalf(body: {
    customerId: string;
    items: Array<{ addonProductId: string; quantity: number }>;
    deliveryAddress?: string;
    deliveryNote?: string | null;
    paymentMethod?: 'CASHFREE_ONLINE' | 'COD' | 'PARTIAL_COD';
    couponCode?: string | null;
  }) {
    return apiRequest<AddonOrderDto>('/orders/admin', {
      method: 'POST',
      body,
      idempotencyKey: generateIdempotencyKey('adm_ord'),
    });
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

export const invoicesApi = {
  downloadOrderPdf(orderId: string, signal?: AbortSignal) {
    return apiFetchBlob(`/invoices/order/${orderId}/pdf`, signal);
  },
  downloadMonthlyStatementPdf(month: string, customerId: string, signal?: AbortSignal) {
    return apiFetchBlob(
      `/invoices/monthly/${encodeURIComponent(month)}/pdf?customerId=${encodeURIComponent(customerId)}`,
      signal,
    );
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
  getById(id: string, signal?: AbortSignal) {
    return apiRequest<P2pPaymentDto>(`/p2p-payments/${id}`, { signal });
  },
  getScreenshotBlob(id: string, signal?: AbortSignal) {
    return apiFetchBlob(`/p2p-payments/${id}/screenshot`, signal);
  },
  approve(id: string, reason?: string, idempotencyKey?: string) {
    return apiRequest<P2pPaymentDto & { ledgerEntryId: string }>(
      `/p2p-payments/${id}/approve`,
      {
        method: 'POST',
        body: reason ? { reason } : {},
        idempotencyKey: idempotencyKey ?? generateIdempotencyKey('adm_app'),
      },
    );
  },
  reject(id: string, reason: string) {
    return apiRequest<P2pPaymentDto>(`/p2p-payments/${id}/reject`, {
      method: 'POST',
      body: { reason },
    });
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
  createAdjustment(
    body: {
      customerId: string;
      mode: 'CREDIT' | 'DEBIT' | 'SET_EXACT_BALANCE';
      amountMinor: number;
      reason: string;
      referenceDate?: string;
    },
    idempotencyKey?: string,
  ) {
    return apiRequest<{
      ledgerEntryId: string;
      customerId: string;
      previousBalanceMinor: number;
      newBalanceMinor: number;
      newBalanceFormatted: string;
      deltaMinor: number;
      deltaFormatted: string;
      direction: 'CREDIT' | 'DEBIT';
      message: string;
    }>('/finance/adjustments', {
      method: 'POST',
      body,
      idempotencyKey: idempotencyKey ?? generateIdempotencyKey('adm_adj'),
    });
  },
  listRefunds(signal?: AbortSignal) {
    return apiRequest<{ items: RefundRecordDto[] }>('/finance/refunds', { signal });
  },
  createRefund(body: {
    customerId: string;
    orderId?: string;
    ticketId?: string;
    amountMinor: number;
    destination: 'WALLET' | 'ORIGINAL_SOURCE';
    reason: string;
  }) {
    return apiRequest<RefundRecordDto & { replayed?: boolean }>('/finance/refunds', {
      method: 'POST',
      body,
      idempotencyKey: generateIdempotencyKey('adm_ref'),
    });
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

export const settingsApi = {
  getOperationalRules(signal?: AbortSignal) {
    return apiRequest<OperationalRulesDto>('/settings/operational-rules', { signal });
  },
  updateOperationalRules(body: {
    cutoffHourIst?: number;
    cutoffMinuteIst?: number;
    cutoffEnabled?: boolean;
    businessName?: string;
    gstNumber?: string | null;
    fssaiNumber?: string | null;
    maintenanceMode?: boolean;
    defaultGstBps?: number;
    defaultDeliveryFeeMinor?: number;
    freeDeliveryThresholdMinor?: number;
    globalCodCashLimitMinor?: number;
  }) {
    return apiRequest<OperationalRulesDto>('/settings/operational-rules', {
      method: 'PATCH',
      body,
    });
  },
};

export const vendorOpsApi = {
  listVendors(signal?: AbortSignal) {
    return apiRequest<{ items: VendorProfileDto[] }>('/vendor/vendors', { signal });
  },
  createVendor(body: {
    fullName: string;
    companyName?: string;
    phone: string;
    email?: string;
    password: string;
    ratePerLitreMinor?: number;
    locationAddress?: string;
    latitude?: number;
    longitude?: number;
    notes?: string;
    suppliedProducts?: VendorSuppliedProductInput[];
  }) {
    return apiRequest<VendorProfileDto>('/vendor/vendors', { method: 'POST', body });
  },
  updateVendor(
    id: string,
    body: {
      fullName?: string;
      companyName?: string;
      phone?: string;
      email?: string | null;
      password?: string;
      ratePerLitreMinor?: number;
      locationAddress?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      isActive?: boolean;
      notes?: string | null;
      suppliedProducts?: VendorSuppliedProductInput[];
    },
  ) {
    return apiRequest<VendorProfileDto>(`/vendor/vendors/${id}`, { method: 'PATCH', body });
  },
  deleteVendor(id: string) {
    return apiRequest<{ deleted: true; id: string }>(`/vendor/vendors/${id}`, {
      method: 'DELETE',
    });
  },
  getDemand(date?: string, signal?: AbortSignal) {
    return apiRequest<VendorDemandDto>(
      `/vendor/demand${buildQueryString({ date })}`,
      { signal },
    );
  },
  upsertBatch(body: {
    supplyDate: string;
    totalImportedPouches: number;
    totalImportedVolumeMl?: number;
    vendorId?: string;
    notes?: string;
  }) {
    return apiRequest<{
      id: string;
      vendorId: string;
      supplyDate: string;
      totalImportedPouches: number;
      totalImportedVolumeMl: number;
      notes: string | null;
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
  getReconciliation(date?: string, signal?: AbortSignal) {
    return apiRequest<VendorReconciliationDto>(
      `/vendor/reconciliation${buildQueryString({ date })}`,
      { signal },
    );
  },
  reviewLeakage(claimId: string, decision: 'APPROVE' | 'REJECT', reviewNote?: string) {
    return apiRequest(`/vendor/leakage/${claimId}/review`, {
      method: 'POST',
      body: { decision, reviewNote },
    });
  },
  getLeakagePhotoBlob(claimId: string, signal?: AbortSignal) {
    return apiFetchBlob(`/vendor/leakage/${claimId}/photo`, signal);
  },
};

export const salaryApi = {
  listSubstitutions(signal?: AbortSignal) {
    return apiRequest<{ items: LeaveSubstitutionDto[] }>('/salary/substitutions', { signal });
  },
  createSubstitution(body: {
    absentDeliveryBoyId: string;
    substituteDeliveryBoyId: string;
    zoneId?: string;
    startDate: string;
    endDate: string;
    reason?: string;
  }) {
    return apiRequest('/salary/substitutions', { method: 'POST', body });
  },
  cancelSubstitution(id: string) {
    return apiRequest(`/salary/substitutions/${id}`, { method: 'DELETE' });
  },
  getSummary(month?: string, signal?: AbortSignal) {
    return apiRequest<SalarySummaryResponseDto>(
      `/salary/summary${buildQueryString({ month })}`,
      { signal },
    );
  },
  generateStatements(month?: string) {
    return apiRequest('/salary/generate', { method: 'POST', body: { month } });
  },
  markPaid(statementId: string, notes?: string) {
    return apiRequest(`/salary/${statementId}/mark-paid`, {
      method: 'POST',
      body: { notes },
      idempotencyKey: generateIdempotencyKey('adm_sal'),
    });
  },
  adjustStatement(
    statementId: string,
    body: {
      payableDays?: number;
      workingDays?: number;
      bonusMinor?: number;
      advanceRecoveryMinor?: number;
      shortageDeductionMinor?: number;
      notes?: string;
    },
  ) {
    return apiRequest(`/salary/${statementId}/adjust`, {
      method: 'PATCH',
      body,
    });
  },
  listCashEntries(
    params: {
      deliveryBoyId?: string;
      entryType?: PartnerCashEntryType | '';
      fromDate?: string;
      toDate?: string;
      search?: string;
      includeVoided?: boolean;
      page?: number;
      limit?: number;
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<PartnerCashEntriesResponseDto>(
      `/salary/cash-entries${buildQueryString({
        ...params,
        includeVoided: params.includeVoided ? 'true' : undefined,
      })}`,
      { signal },
    );
  },
  createCashEntry(
    body: {
      deliveryBoyId: string;
      entryType: Exclude<PartnerCashEntryType, 'SALARY_DEDUCTION'>;
      paymentMode?: Exclude<PartnerCashPaymentMode, 'SALARY_DEDUCTION'>;
      amountMinor: number;
      entryDate?: string;
      referenceNo?: string;
      notes: string;
    },
    idempotencyKey?: string,
  ) {
    return apiRequest<{
      entry: PartnerCashEntryDto;
      outstandingAdvanceMinor: number;
      outstandingAdvanceFormatted: string;
      replayed?: boolean;
    }>('/salary/cash-entries', {
      method: 'POST',
      body,
      idempotencyKey: idempotencyKey ?? generateIdempotencyKey('adm_pcash'),
    });
  },
  updateCashEntryNote(id: string, body: { notes: string; referenceNo?: string | null }) {
    return apiRequest<PartnerCashEntryDto>(`/salary/cash-entries/${id}/note`, {
      method: 'PATCH',
      body,
    });
  },
  voidCashEntry(id: string, reason: string) {
    return apiRequest<PartnerCashEntryDto>(`/salary/cash-entries/${id}/void`, {
      method: 'POST',
      body: { reason },
    });
  },
};

export const codCashApi = {
  getBalances(signal?: AbortSignal) {
    return apiRequest<CodCashBalancesResponseDto>('/cod-cash/balances', { signal });
  },
  confirmHandover(body: {
    deliveryBoyId: string;
    amountMinor: number;
    declaredMinor?: number;
    verifiedMinor?: number;
    notes?: string;
  }) {
    return apiRequest('/cod-cash/handovers', {
      method: 'POST',
      body,
      idempotencyKey: generateIdempotencyKey('adm_cod'),
    });
  },
};

export const couponsApi = {
  list(signal?: AbortSignal) {
    return apiRequest<{ items: CouponDto[] }>('/coupons', { signal });
  },
  create(body: {
    code: string;
    description?: string;
    isVoucher?: boolean;
    assignedCustomerId?: string | null;
    type: 'PERCENTAGE' | 'FLAT_MINOR';
    value: number;
    minOrderMinor?: number;
    maxDiscountMinor?: number | null;
    usageLimit?: number | null;
    startsAt?: string | null;
    endsAt?: string | null;
    isActive?: boolean;
  }) {
    return apiRequest<CouponDto>('/coupons', { method: 'POST', body });
  },
  update(
    id: string,
    body: Partial<{
      description: string | null;
      isVoucher: boolean;
      assignedCustomerId: string | null;
      type: 'PERCENTAGE' | 'FLAT_MINOR';
      value: number;
      minOrderMinor: number;
      maxDiscountMinor: number | null;
      usageLimit: number | null;
      startsAt: string | null;
      endsAt: string | null;
      isActive: boolean;
    }>,
  ) {
    return apiRequest<CouponDto>(`/coupons/${id}`, { method: 'PATCH', body });
  },
  markShared(id: string) {
    return apiRequest<CouponDto>(`/coupons/${id}/mark-shared`, { method: 'POST', body: {} });
  },
  remove(id: string) {
    return apiRequest<{ deleted?: true; id: string }>(`/coupons/${id}`, { method: 'DELETE' });
  },
  deactivate(id: string) {
    return apiRequest<CouponDto>(`/coupons/${id}`, { method: 'DELETE' });
  },
};

export interface StaffRoleDto {
  id: string;
  name: string;
  description: string | null;
  permissions: string[];
  isActive: boolean;
  _count?: { users: number };
}

export interface StaffUserDto {
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  isActive: boolean;
  staffRole: { id: string; name: string; permissions: string[] } | null;
}

export const teamApi = {
  listRoles(signal?: AbortSignal) {
    return apiRequest<{ items: StaffRoleDto[] }>('/team/roles', { signal });
  },
  createRole(body: { name: string; description?: string; permissions: string[] }) {
    return apiRequest<StaffRoleDto>('/team/roles', { method: 'POST', body });
  },
  updateRole(
    id: string,
    body: {
      name?: string;
      description?: string | null;
      permissions?: string[];
      isActive?: boolean;
    },
  ) {
    return apiRequest<StaffRoleDto>(`/team/roles/${id}`, { method: 'PATCH', body });
  },
  deleteRole(id: string) {
    return apiRequest<{ id: string; deleted: boolean; message: string }>(
      `/team/roles/${id}`,
      { method: 'DELETE' },
    );
  },
  listStaff(signal?: AbortSignal) {
    return apiRequest<{ items: StaffUserDto[] }>('/team/staff', { signal });
  },
  createStaff(body: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
    staffRoleId: string;
  }) {
    return apiRequest<StaffUserDto>('/team/staff', { method: 'POST', body });
  },
  updateStaff(
    id: string,
    body: {
      fullName?: string;
      phone?: string;
      email?: string | null;
      password?: string;
      staffRoleId?: string;
      isActive?: boolean;
    },
  ) {
    return apiRequest<StaffUserDto>(`/team/staff/${id}`, { method: 'PATCH', body });
  },
  toggleStaff(id: string, isActive: boolean) {
    return apiRequest(`/team/staff/${id}`, { method: 'PATCH', body: { isActive } });
  },
  deleteStaff(id: string) {
    return apiRequest<{ id: string; deleted: boolean; message: string }>(
      `/team/staff/${id}`,
      { method: 'DELETE' },
    );
  },
};

export interface SupportTicketDto {
  id: string;
  ticketNumber: string;
  customerName: string;
  customerPhone: string;
  subject: string;
  category: string;
  description: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'OPEN' | 'IN_PROGRESS' | 'RESOLVED' | 'CLOSED';
  statusLabel: string;
  resolutionNote: string | null;
  createdAt: string;
  messages: Array<{
    id: string;
    message: string;
    senderName: string;
    senderRole: string;
    createdAt: string;
  }>;
}

export const ticketsApi = {
  list(status?: string, signal?: AbortSignal) {
    return apiRequest<{ items: SupportTicketDto[] }>(
      `/tickets${buildQueryString({ status })}`,
      { signal },
    );
  },
  reply(id: string, message: string) {
    return apiRequest(`/tickets/${id}/reply`, { method: 'POST', body: { message } });
  },
  updateStatus(id: string, status: string, resolutionNote?: string) {
    return apiRequest(`/tickets/${id}/status`, {
      method: 'PATCH',
      body: { status, resolutionNote },
    });
  },
};

export interface AdminReviewSummaryDto {
  total: number;
  publishedCount: number;
  pendingCount: number;
  unrepliedCount: number;
  averageRating: number;
}

export interface AdminReviewDto {
  id: string;
  customerId?: string;
  customerName: string;
  customerPhone: string;
  addonOrderId?: string | null;
  orderNumber?: string | null;
  addonProductId?: string | null;
  productName?: string | null;
  rating: number;
  comment: string | null;
  mediaType: 'NONE' | 'PHOTO' | 'VIDEO';
  mediaUrl: string | null;
  isApproved: boolean;
  statusLabel?: string;
  adminReply?: string | null;
  repliedAt?: string | null;
  repliedByName?: string | null;
  createdAt: string;
}

export interface AdminReviewsQueryParams {
  page?: number;
  limit?: number;
  status?: string;
  rating?: number;
  productId?: string;
  search?: string;
}

export const reviewsApi = {
  list(
    paramsOrSignal?: AdminReviewsQueryParams | AbortSignal,
    signalArg?: AbortSignal,
  ) {
    const isSignal =
      typeof AbortSignal !== 'undefined' && paramsOrSignal instanceof AbortSignal;
    const params = isSignal ? {} : (paramsOrSignal ?? {});
    const signal = isSignal ? paramsOrSignal : signalArg;
    return apiRequest<{
      summary?: AdminReviewSummaryDto;
      items: AdminReviewDto[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    }>(`/reviews${buildQueryString(params as Record<string, string | number | boolean | null | undefined>)}`, {
      signal,
    });
  },
  moderate(id: string, isApproved: boolean) {
    return apiRequest(`/reviews/${id}/moderate`, {
      method: 'PATCH',
      body: { isApproved },
    });
  },
  reply(id: string, adminReply: string) {
    return apiRequest<{
      id: string;
      adminReply: string | null;
      repliedAt: string | null;
      repliedByName: string | null;
      message: string;
    }>(`/reviews/${id}/reply`, {
      method: 'PATCH',
      body: { adminReply },
    });
  },
  remove(id: string) {
    return apiRequest<{ id: string; deleted: boolean; message: string }>(
      `/reviews/${id}`,
      { method: 'DELETE' },
    );
  },
};

export interface PolicyDocumentDto {
  id: string;
  key: string;
  title: string;
  contentMarkdown: string;
  version: number;
  updatedAt: string;
}

export const policiesApi = {
  list(signal?: AbortSignal) {
    return apiRequest<{ items: PolicyDocumentDto[] }>('/policies', { signal });
  },
  save(key: string, body: { title: string; contentMarkdown: string }) {
    return apiRequest<PolicyDocumentDto>(`/policies/${key}`, { method: 'PUT', body });
  },
};

export interface AdminPrepaidPackDto {
  id: string;
  title: string;
  subtitle: string | null;
  badgeText: string | null;
  litresIncluded: number;
  unitPriceMinor: number;
  regularPriceMinor: number;
  regularPriceFormatted: string;
  offerPriceMinor: number;
  offerPriceFormatted: string;
  savingsMinor: number;
  savingsFormatted: string;
  effectiveUnitPriceFormatted: string;
  validityDays: number;
  sortOrder: number;
  isActive: boolean;
  purchaseCount: number;
}

export interface ServiceablePincodeDto {
  id: string;
  pincode: string;
  city: string;
  areaName: string | null;
  deliveryFeeMinor: number | null;
  isActive: boolean;
  zone?: {
    id: string;
    name: string;
    color: string;
    isActive: boolean;
  } | null;
}

export interface PincodeWaitlistDto {
  id: string;
  pincode: string;
  phone: string;
  fullName: string | null;
  createdAt: string;
}

export interface FaqAdminDto {
  id: string;
  category: string;
  question: string;
  answer: string;
  sortOrder: number;
  isActive: boolean;
}

export const v3AdminApi = {
  listPrepaidPacks(signal?: AbortSignal) {
    return apiRequest<{ items: AdminPrepaidPackDto[] }>('/prepaid-packs', { signal });
  },
  createPrepaidPack(body: {
    title: string;
    subtitle?: string;
    badgeText?: string;
    litresIncluded: number;
    unitPriceMinor: number;
    offerPriceMinor: number;
    validityDays?: number;
    sortOrder?: number;
    isActive?: boolean;
  }) {
    return apiRequest('/prepaid-packs', { method: 'POST', body });
  },
  updatePrepaidPack(
    id: string,
    body: Partial<{
      title: string;
      subtitle: string | null;
      badgeText: string | null;
      litresIncluded: number;
      unitPriceMinor: number;
      offerPriceMinor: number;
      validityDays: number;
      sortOrder: number;
      isActive: boolean;
    }>,
  ) {
    return apiRequest(`/prepaid-packs/${id}`, { method: 'PATCH', body });
  },
  deletePrepaidPack(id: string) {
    return apiRequest(`/prepaid-packs/${id}`, { method: 'DELETE' });
  },
  listPincodes(signal?: AbortSignal) {
    return apiRequest<{ items: ServiceablePincodeDto[]; waitlistCount: number }>(
      '/settings/pincodes',
      { signal },
    );
  },
  listWaitlist(signal?: AbortSignal) {
    return apiRequest<{ items: PincodeWaitlistDto[] }>('/settings/waitlist', { signal });
  },
  upsertPincode(body: {
    pincode: string;
    city: string;
    areaName?: string;
    isActive?: boolean;
    zoneId?: string | null;
  }) {
    return apiRequest('/settings/pincodes', { method: 'POST', body });
  },
  deletePincode(id: string) {
    return apiRequest(`/settings/pincodes/${id}`, { method: 'DELETE' });
  },
  listFaqs(signal?: AbortSignal) {
    return apiRequest<{ items: FaqAdminDto[] }>('/policies/faqs', { signal });
  },
  createFaq(body: { category?: string; question: string; answer: string; sortOrder?: number }) {
    return apiRequest('/policies/faqs', { method: 'POST', body });
  },
  deleteFaq(id: string) {
    return apiRequest(`/policies/faqs/${id}`, { method: 'DELETE' });
  },
};

export const authorityApi = {
  getOverview(signal?: AbortSignal) {
    return apiRequest<AuthorityOverviewDto>('/authority/overview', { signal });
  },
  getPanel(
    panel: AuthorityPanel,
    params: {
      search?: string;
      filter?: 'all' | 'custom' | 'default' | 'restricted';
      page?: number;
      limit?: number;
    } = {},
    signal?: AbortSignal,
  ) {
    return apiRequest<AuthorityPanelMatrixDto>(
      `/authority/panels/${panel}${buildQueryString(params)}`,
      { signal },
    );
  },
  updatePanel(panel: AuthorityPanel, updates: AuthorityUpdateItemInput[]) {
    return apiRequest<{
      panel: AuthorityPanel;
      updated: unknown[];
      sections?: AuthoritySectionRowDto[];
    }>(`/authority/panels/${panel}`, { method: 'PUT', body: { updates } });
  },
  getPerson(userId: string, signal?: AbortSignal) {
    return apiRequest<AuthorityPersonDetailDto>(`/authority/users/${userId}`, {
      signal,
    });
  },
  updatePerson(userId: string, updates: AuthorityUpdateItemInput[]) {
    return apiRequest<AuthorityPersonDetailDto>(`/authority/users/${userId}`, {
      method: 'PUT',
      body: { updates },
    });
  },
  resetPerson(userId: string) {
    return apiRequest<AuthorityPersonDetailDto>(
      `/authority/users/${userId}/overrides`,
      { method: 'DELETE' },
    );
  },
  createFinanceUser(body: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
  }) {
    return apiRequest<{
      id: string;
      fullName: string;
      phone: string;
      email: string | null;
      isActive: boolean;
    }>('/authority/finance-users', { method: 'POST', body });
  },
  updateFinanceUser(
    userId: string,
    body: {
      fullName?: string;
      phone?: string;
      email?: string | null;
      password?: string;
      isActive?: boolean;
    },
  ) {
    return apiRequest<{
      id: string;
      fullName: string;
      phone: string;
      email: string | null;
      isActive: boolean;
    }>(`/authority/finance-users/${userId}`, { method: 'PATCH', body });
  },
};
