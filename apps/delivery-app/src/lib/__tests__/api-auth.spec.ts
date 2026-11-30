import * as SecureStore from 'expo-secure-store';
import { UserRole } from '@milkmania/shared';
import {
  ApiClientError,
  apiRequest,
  clearSessionTokens,
  setSessionTokens,
} from '../api-client';
import { authApi } from '../delivery-api';
import type { AuthUser } from '../types';

const deliveryUser: AuthUser = {
  id: 'usr_db_1',
  role: UserRole.DELIVERY_BOY,
  fullName: 'Ramesh Patil',
  email: 'ramesh@organichills.in',
  phone: '+919000000003',
  isActive: true,
  lastLoginAt: null,
  createdAt: '2026-11-29T00:00:00.000Z',
  deliveryBoyProfile: {
    id: 'db_boy_01',
    employeeCode: 'DB-001',
    vehicleType: 'Two-Wheeler',
    vehicleNumber: 'MH-12-MM-1001',
    isActive: true,
  },
  customerProfile: null,
};

function jsonResponse(status: number, data: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as unknown as Response;
}

describe('delivery-app mobile auth & single-flight refresh', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    (SecureStore as unknown as { __resetMockStore: () => void }).__resetMockStore();
    await clearSessionTokens();
  });

  it('performs single-flight refresh on concurrent 401s and rotates tokens in SecureStore', async () => {
    await setSessionTokens({
      accessToken: 'expired_access',
      refreshToken: 'valid_refresh_1',
    });

    let refreshCount = 0;
    const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return jsonResponse(200, {
          accessToken: 'fresh_access_2',
          refreshToken: 'fresh_refresh_2',
          user: deliveryUser,
        });
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === 'Bearer expired_access') {
        return jsonResponse(401, {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          userMessage: 'Please sign in to continue.',
        });
      }
      return jsonResponse(200, { ok: true, tokenUsed: authHeader });
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const [resA, resB] = await Promise.all([
      apiRequest<{ ok: boolean; tokenUsed: string }>('/deliveries/today'),
      apiRequest<{ ok: boolean; tokenUsed: string }>('/customers/my-submissions'),
    ]);

    expect(refreshCount).toBe(1);
    expect(resA.tokenUsed).toBe('Bearer fresh_access_2');
    expect(resB.tokenUsed).toBe('Bearer fresh_access_2');
    const stored = await SecureStore.getItemAsync('oh_delivery_tokens_v1');
    expect(stored).toContain('fresh_refresh_2');
  });

  it('preserves tokens on 429 or 503 during refresh instead of clearing session', async () => {
    await setSessionTokens({
      accessToken: 'expired_access',
      refreshToken: 'valid_refresh_1',
    });

    globalThis.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(429, {
          statusCode: 429,
          code: 'RATE_LIMITED',
          userMessage: 'Too many tries right now. Please wait a bit and try again.',
        });
      }
      return jsonResponse(401, { statusCode: 401, code: 'UNAUTHORIZED' });
    }) as unknown as typeof fetch;

    await expect(apiRequest('/deliveries/today')).rejects.toMatchObject({
      statusCode: 429,
      code: 'RATE_LIMITED',
    });

    const stored = await SecureStore.getItemAsync('oh_delivery_tokens_v1');
    expect(stored).toContain('valid_refresh_1');
  });

  it('maps network errors to plain-language ApiClientError without status 401', async () => {
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network request failed');
    }) as unknown as typeof fetch;

    let caught: unknown;
    try {
      await authApi.login('9000000003', 'Delivery@12345');
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApiClientError);
    expect((caught as ApiClientError).statusCode).toBe(0);
    expect((caught as ApiClientError).code).toBe('NETWORK_ERROR');
    expect((caught as ApiClientError).userMessage).toContain('Could not reach');
  });

  it('wraps post-refresh retry network errors as ApiClientError(statusCode: 0, code: NETWORK_ERROR)', async () => {
    await setSessionTokens({
      accessToken: 'expired_access',
      refreshToken: 'valid_refresh_1',
    });

    let callCount = 0;
    globalThis.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(200, {
          accessToken: 'fresh_access_2',
          refreshToken: 'fresh_refresh_2',
          user: deliveryUser,
        });
      }
      callCount += 1;
      if (callCount === 1) {
        return jsonResponse(401, { statusCode: 401, code: 'UNAUTHORIZED' });
      }
      throw new TypeError('Network request failed on retry');
    }) as unknown as typeof fetch;

    await expect(apiRequest('/deliveries/today')).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
