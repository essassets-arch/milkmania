import type { CustomerApprovalStatus } from '@milkmania/shared';
import { apiRequest, buildQueryString } from './api-client';
import type {
  AuthUser,
  DeliveryRouteResponse,
  MobileAuthResponse,
  PaginatedResponse,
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
