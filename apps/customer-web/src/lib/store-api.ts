import {
  getPlainErrorMessage,
  type CheckoutQuoteResult,
  type PaymentMethod,
  type ProductCategory,
} from '@milkmania/shared';
import { env } from './env';

export interface CalendarDayEntry {
  date: string;
  isDeliverable: boolean;
  onLeave: boolean;
  leaveRangeId: string | null;
  leaveReason: string | null;
  source: 'NOT_APPROVED' | 'LEAVE' | 'OVERRIDE' | 'DEFAULT_PLAN';
  items: Array<{
    milkPouchId: string;
    pouchName: string;
    volumeMl: number;
    priceMinor: number;
    quantity: number;
    totalVolumeMl: number;
    lineAmountMinor: number;
  }>;
  totalPouches: number;
  totalLitresMl: number;
  estimatedAmountMinor: number;
}

export interface CalendarMonthResponse {
  customerId: string;
  customerName: string;
  approvalStatus: string;
  year: number;
  month: number;
  startDate: string;
  endDate: string;
  daysInMonth: number;
  defaultPlan: Array<{
    milkPouchId: string;
    pouchName: string;
    volumeMl: number;
    priceMinor: number;
    quantity: number;
  }>;
  leaves: Array<{
    id: string;
    startDate: string;
    endDate: string;
    reason: string | null;
    isCancelled: boolean;
  }>;
  days: CalendarDayEntry[];
  summary: {
    totalLitresMl: number;
    totalEstimatedAmountMinor: number;
    activeDeliveryDays: number;
    leaveDaysCount: number;
    overrideDaysCount: number;
  };
}

export interface StoreUser {
  id: string;
  role: string;
  fullName: string;
  phone: string;
  email: string | null;
  customerProfile: {
    id: string;
    addressLine: string;
    landmark: string | null;
    pincode?: string | null;
    latitude: number | null;
    longitude: number | null;
    approvalStatus: string;
    zoneId: string | null;
    assignedDeliveryBoyId: string | null;
    balanceMinor: number;
  } | null;
}

export interface PrepaidPackOfferPublic {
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
  discountPercent: number;
  effectiveUnitPriceMinor: number;
  effectiveUnitPriceFormatted: string;
  validityDays: number;
}

export interface FaqItemPublic {
  id: string;
  category: string;
  question: string;
  answer: string;
}

export interface PublicReviewSummary {
  totalCount: number;
  averageRating: number;
  ratingBreakdown: Record<'5' | '4' | '3' | '2' | '1', number>;
}

export interface PublicReviewItem {
  id: string;
  customerName: string;
  rating: number;
  comment: string | null;
  addonOrderId?: string | null;
  orderNumber?: string | null;
  addonProductId?: string | null;
  productName?: string | null;
  isVerifiedPurchase?: boolean;
  mediaType: 'NONE' | 'PHOTO' | 'VIDEO';
  mediaUrl: string | null;
  adminReply?: string | null;
  repliedAt?: string | null;
  createdAt: string;
}

export interface CustomerMyReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  addonOrderId: string | null;
  orderNumber: string | null;
  addonProductId: string | null;
  productName: string | null;
  mediaType: 'NONE' | 'PHOTO' | 'VIDEO';
  mediaUrl: string | null;
  isApproved: boolean;
  statusLabel: string;
  adminReply: string | null;
  repliedAt: string | null;
  createdAt: string;
}

export interface CustomerOrderItem {
  id: string;
  addonProductId: string;
  productNameSnapshot: string;
  unitLabelSnapshot: string;
  quantity: number;
  unitPriceMinor: number;
  unitPriceFormatted: string;
  lineTotalMinor: number;
  lineTotalFormatted: string;
}

export interface CustomerOrder {
  id: string;
  orderNumber: string;
  subtotalMinor: number;
  discountMinor: number;
  gstMinor: number;
  gstFormatted: string;
  deliveryFeeMinor: number;
  deliveryFeeFormatted: string;
  couponCode: string | null;
  totalAmountMinor: number;
  totalAmountFormatted: string;
  paymentMethod: string;
  paymentMethodLabel: string;
  paymentGatewayStatus: string;
  paymentGatewayStatusLabel: string;
  deliveryAddress: string;
  deliveryNote: string | null;
  status: 'PLACED' | 'CONFIRMED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  statusLabel: string;
  items: CustomerOrderItem[];
  createdAt: string;
}

export interface CustomerBalanceSummary {
  balanceMinor: number;
  balanceFormatted: string;
  amountDueMinor: number;
  amountDueFormatted: string;
  advanceCreditMinor: number;
  advanceCreditFormatted: string;
}

export interface CustomerP2pPayment {
  id: string;
  amountMinor: number;
  amountFormatted: string;
  referenceNote: string | null;
  screenshotUrl: string;
  status: 'PENDING_REVIEW' | 'PENDING' | 'APPROVED' | 'REJECTED';
  statusLabel: string;
  reviewReason: string | null;
  isOverridden: boolean;
  overrideReason: string | null;
  createdAt: string;
}

export interface CustomerLedgerEntry {
  id: string;
  entryType: string;
  entryTypeLabel?: string;
  direction: 'CREDIT' | 'DEBIT';
  amountMinor: number;
  amountFormatted: string;
  balanceAfterMinor: number;
  balanceAfterFormatted: string;
  description: string;
  createdAt: string;
}

export interface PublicCatalogProduct {
  id: string;
  name: string;
  sku?: string | null;
  category: ProductCategory;
  categoryLabel: string;
  unitLabel: string;
  description: string | null;
  nutritionInfo?: string | null;
  shelfLifeDays?: number | null;
  isSubscriptionEligible?: boolean;
  homeSection?: string;
  mrpMinor?: number;
  mrpFormatted?: string;
  discountPercent?: number;
  priceMinor: number;
  priceFormatted: string;
  stockQty: number;
  allowCod: boolean;
  allowPartialCod: boolean;
  partialCodBps: number;
  minOrderQty: number;
  minOrderAmountMinor: number;
  imageUrl: string | null;
  reviewCount?: number;
  averageRating?: number;
}

export interface PublicStoreLiveStats {
  activeHouseholds: number;
  serviceableAreas: number;
  serviceablePincodes: number;
  activeProducts: number;
  milkPouchCount: number;
  addonProductCount: number;
  completedDeliveries: number;
  activeDeliveryPartners: number;
  approvedReviewsCount: number;
  averageRating: number;
}

export interface PublicCatalogResponse {
  operationalRules: {
    cutoffHourIst: number;
    cutoffMinuteIst: number;
    cutoffEnabled: boolean;
    cutoffLabel: string;
    tomorrowDate: string;
    tomorrowLocked: boolean;
  };
  liveStats?: PublicStoreLiveStats;
  businessProfile?: {
    businessName: string;
    gstNumber: string | null;
    fssaiNumber: string | null;
    maintenanceMode: boolean;
    defaultGstBps: number;
    defaultDeliveryFeeMinor: number;
    freeDeliveryThresholdMinor: number;
  };
  milkPouches: Array<{
    id: string;
    name: string;
    volumeMl: number;
    priceMinor: number;
    priceFormatted: string;
    description: string | null;
    imageUrl: string | null;
  }>;
  prepaidPacks?: PrepaidPackOfferPublic[];
  products: PublicCatalogProduct[];
  banners: Array<{
    id: string;
    title: string;
    subtitle: string | null;
    imageUrl: string | null;
    targetProductId: string | null;
  }>;
  faqs?: FaqItemPublic[];
}

export class StoreApiError extends Error {
  readonly statusCode: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;
  readonly lockedUntil?: string;
  readonly attemptsRemaining?: number;

  constructor(
    message: string,
    opts: {
      statusCode: number;
      code?: string;
      retryAfterSeconds?: number;
      lockedUntil?: string;
      attemptsRemaining?: number;
    },
  ) {
    super(message);
    this.name = 'StoreApiError';
    this.statusCode = opts.statusCode;
    this.code = opts.code;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.lockedUntil = opts.lockedUntil;
    this.attemptsRemaining = opts.attemptsRemaining;
  }
}

const PORTAL_HEADER = { 'X-OH-Portal': 'store' } as const;
const STORE_SESSION_HINT_KEY = 'oh_store_session_hint_v1';

let csrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;
let refreshInFlight: Promise<StoreUser | null> | null = null;
let lastTokenIssuedAtMs = 0;
let unauthorizedHandler: (() => void) | null = null;

function setStoreSessionHint(present: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (present) {
      window.localStorage.setItem(STORE_SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(STORE_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function hasStoreSessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(STORE_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function registerStoreUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function ensureCsrf(forceRefresh = false): Promise<string> {
  if (!forceRefresh && csrfToken) return csrfToken;
  if (!forceRefresh && csrfInFlight) return csrfInFlight;

  csrfInFlight = (async () => {
    const res = await fetch(`${env.apiUrl}/auth/csrf`, {
      credentials: 'include',
      headers: { ...PORTAL_HEADER },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Could not initialize session security.');
    const json = (await res.json()) as { csrfToken?: string };
    if (!json.csrfToken) throw new Error('Could not initialize session security.');
    csrfToken = json.csrfToken;
    return csrfToken;
  })();

  try {
    return await csrfInFlight;
  } finally {
    csrfInFlight = null;
  }
}

export async function attemptStoreRefresh(): Promise<StoreUser | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const doRefresh = async (token: string) =>
        fetch(`${env.apiUrl}/auth/refresh`, {
          method: 'POST',
          credentials: 'include',
          headers: {
            ...PORTAL_HEADER,
            'Content-Type': 'application/json',
            'X-CSRF-Token': token,
          },
          body: JSON.stringify({}),
          cache: 'no-store',
        });

      let res = await doRefresh(await ensureCsrf());
      if (res.status === 403) {
        const body = (await res.json().catch(() => null)) as { code?: string } | null;
        if (body?.code === 'CSRF_INVALID') {
          res = await doRefresh(await ensureCsrf(true));
        }
      }

      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          setStoreSessionHint(false);
          lastTokenIssuedAtMs = 0;
        }
        return null;
      }

      const json = (await res.json()) as { user?: StoreUser; csrfToken?: string };
      if (json.csrfToken) csrfToken = json.csrfToken;
      if (json.user) {
        lastTokenIssuedAtMs = Date.now();
        setStoreSessionHint(true);
        return json.user;
      }
      return null;
    } catch {
      return null;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function proactiveStoreRefresh(
  minAgeMs = 11 * 60 * 1000,
): Promise<StoreUser | null> {
  if (refreshInFlight) return refreshInFlight;
  if (lastTokenIssuedAtMs > 0 && Date.now() - lastTokenIssuedAtMs < minAgeMs) {
    return null;
  }
  return attemptStoreRefresh();
}

async function storeRawFetch(
  path: string,
  opts: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    formData?: FormData;
    skipCsrf?: boolean;
    skipRefresh?: boolean;
    idempotencyKey?: string;
  } = {},
  retryState: { csrfRetried?: boolean; authRetried?: boolean } = {},
): Promise<Response> {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { ...PORTAL_HEADER };
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (method !== 'GET' && !opts.skipCsrf) {
    headers['X-CSRF-Token'] = await ensureCsrf();
  }

  const res = await fetch(`${env.apiUrl}${path}`, {
    method,
    credentials: 'include',
    headers,
    body: opts.formData ?? (opts.body !== undefined ? JSON.stringify(opts.body) : undefined),
    cache: 'no-store',
  });

  if (res.status === 403 && method !== 'GET' && !opts.skipCsrf && !retryState.csrfRetried) {
    const cloned = (await res.clone().json().catch(() => null)) as { code?: string } | null;
    if (cloned?.code === 'CSRF_INVALID') {
      await ensureCsrf(true);
      return storeRawFetch(path, opts, { ...retryState, csrfRetried: true });
    }
  }

  if (res.status === 401 && !opts.skipRefresh && !retryState.authRetried) {
    const refreshed = await attemptStoreRefresh();
    if (refreshed) {
      return storeRawFetch(path, opts, { ...retryState, authRetried: true });
    }
    setStoreSessionHint(false);
    unauthorizedHandler?.();
  }

  return res;
}

async function storeFetch<T>(
  path: string,
  opts: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    skipCsrf?: boolean;
    skipRefresh?: boolean;
    idempotencyKey?: string;
  } = {},
): Promise<T> {
  const res = await storeRawFetch(path, opts);

  if (!res.ok) {
    const err = (await res.json().catch(() => null)) as {
      code?: string;
      userMessage?: string;
      retryAfterSeconds?: number;
      lockedUntil?: string;
      attemptsRemaining?: number;
    } | null;
    const retryHeader = res.headers.get('retry-after');
    const retryFromHeader = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
    const retryAfterSeconds =
      typeof err?.retryAfterSeconds === 'number'
        ? err.retryAfterSeconds
        : Number.isFinite(retryFromHeader) && (retryFromHeader ?? 0) > 0
          ? retryFromHeader
          : undefined;
    const resolvedMessage =
      err?.userMessage && err.userMessage.trim().length > 0
        ? err.userMessage
        : getPlainErrorMessage(err?.code);
    throw new StoreApiError(resolvedMessage, {
      statusCode: res.status,
      code: err?.code,
      retryAfterSeconds,
      lockedUntil: err?.lockedUntil,
      attemptsRemaining: err?.attemptsRemaining,
    });
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export const storeApi = {
  getCatalog() {
    return storeFetch<PublicCatalogResponse>(`/public/catalog?_t=${Date.now()}`, {
      skipRefresh: true,
    });
  },
  async getMe(): Promise<{ user: StoreUser | null }> {
    const res = await storeFetch<{ user: StoreUser | null }>('/auth/session', {
      skipRefresh: true,
    });
    if (res.user) {
      lastTokenIssuedAtMs = Date.now();
      setStoreSessionHint(true);
      return res;
    }
    if (hasStoreSessionHint()) {
      const refreshed = await attemptStoreRefresh();
      if (refreshed) {
        return { user: refreshed };
      }
      setStoreSessionHint(false);
    }
    return { user: null };
  },
  logout() {
    return storeFetch<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      body: {},
      skipRefresh: true,
    }).finally(() => {
      csrfToken = null;
      lastTokenIssuedAtMs = 0;
      setStoreSessionHint(false);
    });
  },
  requestOtp(phone: string) {
    return storeFetch<{ ok: boolean; phone: string; devOtp?: string }>('/public/otp/request', {
      method: 'POST',
      body: { phone, channel: 'WHATSAPP' },
      skipCsrf: true,
      skipRefresh: true,
    });
  },
  async verifyOtp(phone: string, code: string, pincode?: string) {
    const cleanPin = pincode?.replace(/\D/g, '').slice(0, 6);
    const res = await storeFetch<{
      user: StoreUser;
      csrfToken?: string;
      isNewCustomer: boolean;
      needsProfileOnboarding: boolean;
    }>('/public/otp/verify', {
      method: 'POST',
      body: {
        phone,
        code,
        clientType: 'web',
        ...(cleanPin && cleanPin.length === 6 ? { pincode: cleanPin } : {}),
      },
      skipCsrf: true,
      skipRefresh: true,
    });
    if (res.csrfToken) csrfToken = res.csrfToken;
    lastTokenIssuedAtMs = Date.now();
    setStoreSessionHint(true);
    return res;
  },
  completeOnboarding(body: {
    fullName: string;
    addressLine: string;
    landmark?: string;
    pincode?: string;
    latitude?: number;
    longitude?: number;
  }) {
    return storeFetch<{ ok: boolean; matchedZoneName: string | null }>(
      '/public/onboarding',
      { method: 'POST', body },
    );
  },
  detectLocation(latitude: number, longitude: number) {
    return storeFetch<{
      latitude: number;
      longitude: number;
      pincode: string | null;
      city: string | null;
      areaName: string | null;
      formattedAddress: string | null;
      serviceable: boolean;
      zoneId: string | null;
      zoneName: string | null;
      assignedDeliveryBoyId: string | null;
      assignedDeliveryBoyName: string | null;
    }>('/public/detect-location', {
      method: 'POST',
      body: { latitude, longitude },
      skipCsrf: true,
      skipRefresh: true,
    });
  },
  updateMyLocation(body: {
    pincode?: string;
    addressLine?: string;
    landmark?: string;
    latitude?: number;
    longitude?: number;
  }) {
    return storeFetch<{
      ok: boolean;
      serviceable: boolean;
      city: string | null;
      areaName: string | null;
      matchedZoneName: string | null;
      assignedDeliveryBoyName: string | null;
      customerProfile: StoreUser['customerProfile'];
    }>('/public/my-location', {
      method: 'PATCH',
      body,
    });
  },
  getCheckoutQuote(body: {
    items: Array<{ addonProductId: string; quantity: number }>;
    paymentMethod: PaymentMethod;
    couponCode?: string;
  }) {
    return storeFetch<CheckoutQuoteResult>('/public/checkout-quote', {
      method: 'POST',
      body,
      skipCsrf: true,
    });
  },
  placeOrder(body: {
    items: Array<{ addonProductId: string; quantity: number }>;
    paymentMethod: PaymentMethod;
    couponCode?: string;
    deliveryAddress?: string;
    deliveryNote?: string;
  }) {
    const key = `web_ord_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    return storeFetch<{
      id: string;
      orderNumber: string;
      totalAmountFormatted: string;
      paymentMethodLabel: string;
      onlinePayableMinor: number;
      codPayableMinor: number;
      gatewayPaymentSessionId: string | null;
    }>('/orders', {
      method: 'POST',
      body,
      idempotencyKey: key,
    });
  },
  getMyMilkPlan() {
    return storeFetch<{
      items: Array<{
        milkPouchId: string;
        pouchName: string;
        volumeMl: number;
        priceMinor: number;
        quantity: number;
      }>;
    }>('/calendar/my-plan');
  },
  saveMyMilkPlan(items: Array<{ milkPouchId: string; quantity: number }>) {
    return storeFetch('/calendar/my-plan', { method: 'PUT', body: { items } });
  },
  getMyMonth(year: number, month: number) {
    return storeFetch<CalendarMonthResponse>(`/calendar/month?year=${year}&month=${month}`);
  },
  upsertOverride(body: {
    date: string;
    items: Array<{ milkPouchId: string; quantity: number }>;
  }) {
    return storeFetch('/calendar/override', { method: 'PUT', body });
  },
  createLeave(body: { startDate: string; endDate: string; reason?: string }) {
    return storeFetch('/calendar/leaves', { method: 'POST', body });
  },
  cancelLeave(id: string) {
    return storeFetch(`/calendar/leaves/${id}`, { method: 'DELETE' });
  },
  getPublicPolicies() {
    return storeFetch<{
      items: Array<{ id: string; key: string; title: string; contentMarkdown: string }>;
    }>('/policies/public');
  },
  getMyTickets() {
    return storeFetch<{
      items: Array<{
        id: string;
        ticketNumber: string;
        subject: string;
        description: string;
        status: string;
        statusLabel: string;
        createdAt: string;
        messages: Array<{ id: string; message: string; senderUser: { fullName: string } }>;
      }>;
    }>('/tickets/my');
  },
  createTicket(body: { subject: string; description: string; category?: string }) {
    return storeFetch('/tickets', { method: 'POST', body });
  },
  replyToTicket(ticketId: string, message: string) {
    return storeFetch(`/tickets/${ticketId}/reply`, {
      method: 'POST',
      body: { message },
    });
  },
  getMonthlyInvoicePdfUrl(month: string) {
    return `${env.apiUrl}/invoices/monthly/${month}/pdf`;
  },
  async downloadMonthlyInvoicePdf(month: string): Promise<void> {
    const res = await storeRawFetch(`/invoices/monthly/${encodeURIComponent(month)}/pdf`);
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        code?: string;
        userMessage?: string;
      } | null;
      throw new Error(err?.userMessage || getPlainErrorMessage(err?.code));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Organic-HILLS-Statement-${month}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  getOrderInvoicePdfUrl(orderId: string) {
    return `${env.apiUrl}/invoices/order/${orderId}/pdf`;
  },
  async downloadOrderInvoicePdf(orderId: string, orderNumber?: string): Promise<void> {
    const res = await storeRawFetch(`/invoices/order/${encodeURIComponent(orderId)}/pdf`);
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        code?: string;
        userMessage?: string;
      } | null;
      throw new Error(err?.userMessage || getPlainErrorMessage(err?.code));
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Organic-HILLS-Invoice-${orderNumber || orderId}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  },
  async getP2pScreenshotBlob(paymentId: string): Promise<Blob> {
    const res = await storeRawFetch(`/p2p-payments/${encodeURIComponent(paymentId)}/screenshot`);
    if (!res.ok) {
      throw new Error('Could not open receipt screenshot.');
    }
    return res.blob();
  },
  getMyOrders(page = 1, limit = 25) {
    return storeFetch<{
      items: CustomerOrder[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/orders/my?page=${page}&limit=${limit}`);
  },
  getMyP2pPayments(page = 1, limit = 25) {
    return storeFetch<{
      balanceSummary: CustomerBalanceSummary;
      items: CustomerP2pPayment[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/p2p-payments/my?page=${page}&limit=${limit}`);
  },
  async submitP2pPayment(params: {
    amountMinor: number;
    referenceNote?: string;
    screenshot: File;
  }) {
    const form = new FormData();
    form.append('amountMinor', String(params.amountMinor));
    if (params.referenceNote?.trim()) {
      form.append('referenceNote', params.referenceNote.trim());
    }
    form.append('screenshot', params.screenshot);

    const key = `web_p2p_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const res = await storeRawFetch('/p2p-payments', {
      method: 'POST',
      formData: form,
      idempotencyKey: key,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        code?: string;
        userMessage?: string;
      } | null;
      throw new Error(err?.userMessage || getPlainErrorMessage(err?.code));
    }
    return (await res.json()) as CustomerP2pPayment;
  },
  getMyLedger(page = 1, limit = 30) {
    return storeFetch<{
      balanceSummary: CustomerBalanceSummary;
      items: CustomerLedgerEntry[];
      meta: { page: number; limit: number; total: number; totalPages: number };
    }>(`/finance/ledger/my?page=${page}&limit=${limit}`);
  },
  purchasePrepaidPack(offerId: string) {
    const key = `pack_${offerId}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    return storeFetch<{
      newBalanceMinor: number;
      newBalanceFormatted: string;
      creditedValueFormatted: string;
      savingsFormatted: string;
    }>(`/prepaid-packs/${offerId}/purchase`, {
      method: 'POST',
      body: {},
      idempotencyKey: key,
    });
  },
  checkPincode(pincode: string) {
    return storeFetch<{
      pincode: string;
      serviceable: boolean;
      city: string | null;
      areaName: string | null;
      deliveryFeeMinor: number | null;
      zoneId?: string | null;
      zoneName?: string | null;
      deliveryPartnerAssigned?: boolean;
    }>(`/public/pincode-check?pincode=${encodeURIComponent(pincode)}`);
  },
  joinPincodeWaitlist(body: { pincode: string; phone: string; fullName?: string }) {
    return storeFetch<{ ok: boolean }>('/public/waitlist', {
      method: 'POST',
      body,
      skipCsrf: true,
    });
  },
  getMyWishlist() {
    return storeFetch<{ productIds: string[] }>('/public/wishlist');
  },
  toggleWishlist(productId: string) {
    return storeFetch<{ wishlisted: boolean }>(`/public/wishlist/${productId}`, {
      method: 'POST',
      body: {},
    });
  },
  requestBackInStock(addonProductId: string, phone: string) {
    return storeFetch<{ ok: boolean }>('/public/notify-stock', {
      method: 'POST',
      body: { addonProductId, phone },
      skipCsrf: true,
    });
  },
  getPublicFaqs() {
    return storeFetch<{ items: FaqItemPublic[] }>('/policies/faqs/public');
  },
  getPublicReviews(params?: {
    productId?: string;
    rating?: number;
    hasMedia?: boolean;
    page?: number;
    limit?: number;
  }) {
    const qs = new URLSearchParams();
    if (params?.productId) qs.set('productId', params.productId);
    if (params?.rating) qs.set('rating', String(params.rating));
    if (params?.hasMedia) qs.set('hasMedia', 'true');
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return storeFetch<{
      summary?: PublicReviewSummary;
      items: PublicReviewItem[];
      meta?: { page: number; limit: number; total: number; totalPages: number };
    }>(`/reviews/public${suffix}`);
  },
  getMyReviews() {
    return storeFetch<{ items: CustomerMyReviewItem[] }>('/reviews/my');
  },
  async submitReview(params: {
    rating: number;
    comment?: string;
    addonOrderId?: string;
    addonProductId?: string;
    media?: File | null;
  }) {
    const form = new FormData();
    form.append('rating', String(params.rating));
    if (params.comment?.trim()) {
      form.append('comment', params.comment.trim());
    }
    if (params.addonOrderId?.trim()) {
      form.append('addonOrderId', params.addonOrderId.trim());
    }
    if (params.addonProductId?.trim()) {
      form.append('addonProductId', params.addonProductId.trim());
    }
    if (params.media) {
      form.append('media', params.media);
    }
    const res = await storeRawFetch('/reviews', {
      method: 'POST',
      formData: form,
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => null)) as {
        code?: string;
        userMessage?: string;
      } | null;
      throw new Error(err?.userMessage || getPlainErrorMessage(err?.code));
    }
    return (await res.json()) as {
      id: string;
      rating: number;
      isApproved: boolean;
      statusLabel: string;
      message: string;
      mediaUrl: string | null;
    };
  },
  redeemVoucherToWallet(code: string) {
    return storeFetch<{
      code: string;
      creditedMinor: number;
      creditedFormatted: string;
      newBalanceMinor: number;
      newBalanceFormatted: string;
      message: string;
    }>('/coupons/redeem-to-wallet', {
      method: 'POST',
      body: { code },
    });
  },
};
