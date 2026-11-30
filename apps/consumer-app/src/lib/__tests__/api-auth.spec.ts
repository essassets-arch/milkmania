import * as SecureStore from 'expo-secure-store';
import { CustomerApprovalStatus, UserRole } from '@milkmania/shared';
import {
  ApiClientError,
  apiRequest,
  clearSessionTokens,
  getAuthorizationHeader,
  setSessionTokens,
} from '../api-client';
import { authApi } from '../consumer-api';
import type { AuthUser } from '../types';

const consumerUser: AuthUser = {
  id: 'usr_c1',
  role: UserRole.CONSUMER,
  fullName: 'Anita Sharma',
  email: 'anita@organichills.in',
  phone: '+919000000004',
  isActive: true,
  lastLoginAt: null,
  createdAt: '2026-11-29T00:00:00.000Z',
  deliveryBoyProfile: null,
  customerProfile: {
    id: 'cust_1',
    addressLine: 'Flat 204, Green Valley',
    landmark: 'Near Park',
    latitude: 18.525,
    longitude: 73.855,
    approvalStatus: CustomerApprovalStatus.APPROVED,
    zoneId: 'zone_1',
    assignedDeliveryBoyId: 'db_boy_01',
    balanceMinor: 0,
  },
};

function jsonResponse(status: number, data: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
  } as unknown as Response;
}

describe('consumer-app mobile auth & single-flight refresh', () => {
  beforeEach(async () => {
    jest.restoreAllMocks();
    (SecureStore as unknown as { __resetMockStore: () => void }).__resetMockStore();
    await clearSessionTokens();
  });

  it('performs single-flight refresh on concurrent 401s and updates Bearer header', async () => {
    await setSessionTokens({
      accessToken: 'expired_access',
      refreshToken: 'valid_refresh_1',
    });

    let refreshCount = 0;
    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        return jsonResponse(200, {
          accessToken: 'fresh_access_2',
          refreshToken: 'fresh_refresh_2',
          user: consumerUser,
        });
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === 'Bearer expired_access') {
        return jsonResponse(401, { statusCode: 401, code: 'UNAUTHORIZED' });
      }
      return jsonResponse(200, { ok: true, tokenUsed: authHeader });
    }) as unknown as typeof fetch;

    const [resA, resB] = await Promise.all([
      apiRequest<{ ok: boolean; tokenUsed: string }>('/promo-banners'),
      apiRequest<{ ok: boolean; tokenUsed: string }>('/addons'),
    ]);

    expect(refreshCount).toBe(1);
    expect(resA.tokenUsed).toBe('Bearer fresh_access_2');
    expect(resB.tokenUsed).toBe('Bearer fresh_access_2');
    expect(getAuthorizationHeader()).toEqual({
      Authorization: 'Bearer fresh_access_2',
    });
  });

  it('preserves tokens on 503/429 during refresh and maps network errors cleanly', async () => {
    await setSessionTokens({
      accessToken: 'expired_access',
      refreshToken: 'valid_refresh_1',
    });

    globalThis.fetch = jest.fn(async (url: string) => {
      if (url.endsWith('/auth/refresh')) {
        return jsonResponse(503, {
          statusCode: 503,
          code: 'SERVICE_UNAVAILABLE',
          userMessage: 'Our service is getting ready. Please try again in a moment.',
        });
      }
      return jsonResponse(401, { statusCode: 401, code: 'UNAUTHORIZED' });
    }) as unknown as typeof fetch;

    await expect(apiRequest('/calendar/my-plan')).rejects.toMatchObject({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
    });

    const stored = await SecureStore.getItemAsync('oh_consumer_tokens_v1');
    expect(stored).toContain('valid_refresh_1');

    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('Network fail');
    }) as unknown as typeof fetch;

    await expect(authApi.me()).rejects.toBeInstanceOf(ApiClientError);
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
          user: consumerUser,
        });
      }
      callCount += 1;
      if (callCount === 1) {
        return jsonResponse(401, { statusCode: 401, code: 'UNAUTHORIZED' });
      }
      throw new TypeError('Network request failed on retry');
    }) as unknown as typeof fetch;

    await expect(apiRequest('/promo-banners')).rejects.toMatchObject({
      name: 'ApiClientError',
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
