import { apiRequest, buildQueryString } from './api-client';
import type {
  AddonOrder,
  AddonProduct,
  AuthUser,
  BalanceSummary,
  CalendarMonthResponse,
  EffectiveCalendarDay,
  LeaveRange,
  LedgerEntry,
  MilkPouch,
  MobileAuthResponse,
  MyMilkPlanResponse,
  OnlinePaymentSubmission,
  PaginatedResponse,
  PromoBanner,
  RegisterConsumerInput,
} from './types';

export const authApi = {
  login: (identifier: string, password: string) =>
    apiRequest<MobileAuthResponse>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: { identifier, password, clientType: 'mobile' },
    }),

  register: (input: RegisterConsumerInput) =>
    apiRequest<MobileAuthResponse>('/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: { ...input, clientType: 'mobile' },
    }),

  me: () => apiRequest<{ user: AuthUser }>('/auth/me'),

  logout: () =>
    apiRequest<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      skipAutoRefresh: true,
    }),
};

export const consumerApi = {
  getPromoBanners: () =>
    apiRequest<PaginatedResponse<PromoBanner>>(
      '/promo-banners?activeOnly=true&limit=25',
    ),

  getMilkPouches: () =>
    apiRequest<PaginatedResponse<MilkPouch>>(
      '/milk-pouches?activeOnly=true&limit=50',
    ),

  getMyPlan: () => apiRequest<MyMilkPlanResponse>('/calendar/my-plan'),

  updateMyPlan: (items: Array<{ milkPouchId: string; quantity: number }>) =>
    apiRequest<MyMilkPlanResponse>('/calendar/my-plan', {
      method: 'PUT',
      body: { items },
    }),

  getCalendarMonth: (year: number, month: number) =>
    apiRequest<CalendarMonthResponse>(
      `/calendar/month${buildQueryString({ year, month })}`,
    ),

  upsertOverride: (
    date: string,
    items: Array<{ milkPouchId: string; quantity: number }>,
  ) =>
    apiRequest<{ customerId: string } & EffectiveCalendarDay>(
      '/calendar/override',
      {
        method: 'PUT',
        body: { date, items },
      },
    ),

  getLeaves: () => apiRequest<{ items: LeaveRange[] }>('/calendar/leaves'),

  createLeave: (input: {
    startDate: string;
    endDate: string;
    reason?: string | null;
  }) =>
    apiRequest<LeaveRange>('/calendar/leaves', {
      method: 'POST',
      body: input,
    }),

  deleteLeave: (id: string) =>
    apiRequest<{ id: string; isCancelled: boolean; message: string }>(
      `/calendar/leaves/${id}`,
      { method: 'DELETE' },
    ),

  getAddons: () =>
    apiRequest<PaginatedResponse<AddonProduct>>(
      '/addons?activeOnly=true&limit=50',
    ),

  placeOrder: (
    input: {
      items: Array<{ addonProductId: string; quantity: number }>;
      deliveryAddress?: string;
      deliveryNote?: string | null;
      paymentMethod?: 'CASHFREE_ONLINE' | 'COD' | 'PARTIAL_COD';
      couponCode?: string | null;
    },
    idempotencyKey: string,
  ) =>
    apiRequest<AddonOrder>('/orders', {
      method: 'POST',
      idempotencyKey,
      body: input,
    }),

  validateCoupon: (code: string, subtotalMinor: number) =>
    apiRequest<{
      valid: boolean;
      code: string;
      discountMinor: number;
      finalAmountMinor: number;
    }>('/coupons/validate', {
      method: 'POST',
      skipAuth: true,
      body: { code, subtotalMinor },
    }),

  getMyOrders: (params?: { page?: number; limit?: number }) =>
    apiRequest<PaginatedResponse<AddonOrder>>(
      `/orders/my${buildQueryString(params ?? { page: 1, limit: 25 })}`,
    ),

  submitPayment: (formData: FormData, idempotencyKey: string) =>
    apiRequest<OnlinePaymentSubmission>('/p2p-payments', {
      method: 'POST',
      idempotencyKey,
      body: formData,
    }),

  getMyPayments: (params?: { page?: number; limit?: number }) =>
    apiRequest<
      PaginatedResponse<OnlinePaymentSubmission> & {
        balanceSummary: BalanceSummary;
      }
    >(`/p2p-payments/my${buildQueryString(params ?? { page: 1, limit: 25 })}`),

  getMyLedger: (params?: { page?: number; limit?: number }) =>
    apiRequest<
      PaginatedResponse<LedgerEntry> & {
        balanceSummary: BalanceSummary;
      }
    >(`/finance/ledger/my${buildQueryString(params ?? { page: 1, limit: 25 })}`),
};
