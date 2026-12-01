import type { CustomerApprovalStatus } from '@milkmania/shared';
import { apiRequest, buildQueryString } from './api-client';
import type {
  AuthUser,
  DeliveryRouteResponse,
  MobileAuthResponse,
  MyCodCashResponse,
  MyEarningsResponse,
  PaginatedResponse,
  SocietyGroupSummary,
  SubmitCustomerInput,
  SubmittedCustomer,
} from './types';

export const authApi = {
  login: (identifier: string, password: string) =>
    apiRequest<MobileAuthResponse>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: { identifier, password, clientType: 'mobile' },
    }),

  me: () => apiRequest<{ user: AuthUser }>('/auth/me'),

  logout: () =>
    apiRequest<{ ok: boolean }>('/auth/logout', {
      method: 'POST',
      skipAutoRefresh: true,
    }),
};

export const deliveryApi = {
  getTodayRoute: () => apiRequest<DeliveryRouteResponse>('/deliveries/today'),

  getRouteByDate: (date: string) =>
    apiRequest<DeliveryRouteResponse>(
      `/deliveries/route${buildQueryString({ date })}`,
    ),

  createSocietyGroup: (name: string, sortOrder?: number) =>
    apiRequest<SocietyGroupSummary>('/deliveries/society-groups', {
      method: 'POST',
      body: { name, sortOrder },
    }),

  updateSequence: (payload: {
    groupOrders?: Array<{ id: string; sortOrder: number }>;
    customerOrders: Array<{
      customerId: string;
      societyGroupId?: string | null;
      routeSequenceOrder: number;
    }>;
  }) =>
    apiRequest<{ ok: boolean }>('/deliveries/sequence', {
      method: 'PATCH',
      body: payload,
    }),

  markDelivered: (payload: {
    customerId: string;
    date?: string;
    codCollectedMinor?: number;
    deliveryLatitude?: number;
    deliveryLongitude?: number;
    notes?: string;
  }) =>
    apiRequest<{
      ok: boolean;
      deliveryStatus: string;
      distanceMeters?: number | null;
      tooFarWarning?: boolean;
    }>('/deliveries/mark-delivered', {
      method: 'POST',
      body: payload,
    }),

  submitLeakageClaim: (input: {
    date: string;
    wastedPouches: number;
    photoUri: string;
    photoMimeType?: string;
    photoFileName?: string;
    notes?: string;
  }) => {
    const form = new FormData();
    form.append('date', input.date);
    form.append('wastedPouches', String(input.wastedPouches));
    form.append('capturedAt', new Date().toISOString());
    if (input.notes?.trim()) {
      form.append('notes', input.notes.trim());
    }
    form.append('photo', {
      uri: input.photoUri,
      type: input.photoMimeType ?? 'image/jpeg',
      name: input.photoFileName ?? 'leakage-camera.jpg',
    } as unknown as Blob);

    return apiRequest<{ id: string; status: string }>('/deliveries/leakage-claims', {
      method: 'POST',
      body: form,
    });
  },

  getMyEarnings: (month?: string) =>
    apiRequest<MyEarningsResponse>(`/salary/my${buildQueryString({ month })}`),

  getMyCodCash: () => apiRequest<MyCodCashResponse>('/cod-cash/my'),

  submitCustomer: (input: SubmitCustomerInput) =>
    apiRequest<SubmittedCustomer>('/customers/submit', {
      method: 'POST',
      body: input,
    }),

  listMySubmissions: (params?: {
    page?: number;
    limit?: number;
    search?: string;
    approvalStatus?: CustomerApprovalStatus;
  }) =>
    apiRequest<PaginatedResponse<SubmittedCustomer>>(
      `/customers/my-submissions${buildQueryString(params ?? {})}`,
    ),
};
