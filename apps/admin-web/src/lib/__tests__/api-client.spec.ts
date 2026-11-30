import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiFetchBlob,
  apiRequest,
  setCsrfToken,
} from '../api-client';

function makeJsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('admin-web api-client network guard on retries & blobs', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    setCsrfToken(null);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    setCsrfToken(null);
    vi.restoreAllMocks();
  });

  it('maps network drop after 401 refresh to ApiClientError(0, NETWORK_ERROR)', async () => {
    const fetchMock = vi
      .fn()
      // 1. Initial GET -> 401
      .mockResolvedValueOnce(
        makeJsonResponse(401, {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          userMessage: 'Please sign in to continue.',
        }),
      )
      // 2. GET /auth/csrf
      .mockResolvedValueOnce(makeJsonResponse(200, { csrfToken: 'csrf_1' }))
      // 3. POST /auth/refresh -> 200
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          user: { id: 'u1', role: 'SUPER_ADMIN' },
          csrfToken: 'csrf_2',
        }),
      )
      // 4. Post-refresh retry -> network TypeError
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiRequest('/milk-pouches');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect(caught).toMatchObject({
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('maps network drop after 403 CSRF retry to ApiClientError(0, NETWORK_ERROR)', async () => {
    setCsrfToken('stale_csrf');

    const fetchMock = vi
      .fn()
      // 1. Initial POST -> 403 CSRF_INVALID
      .mockResolvedValueOnce(
        makeJsonResponse(403, {
          statusCode: 403,
          code: 'CSRF_INVALID',
          userMessage: 'Your session check expired. Please refresh the page and try again.',
        }),
      )
      // 2. Forced GET /auth/csrf -> 200
      .mockResolvedValueOnce(makeJsonResponse(200, { csrfToken: 'fresh_csrf' }))
      // 3. Post-CSRF retry -> network TypeError
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiRequest('/milk-pouches', { method: 'POST', body: { name: 'Test' } });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect(caught).toMatchObject({
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('maps network drop in apiFetchBlob (initial and post-401-refresh) to ApiClientError(0, NETWORK_ERROR)', async () => {
    const initialFailMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    globalThis.fetch = initialFailMock as unknown as typeof fetch;

    let firstCaught: unknown;
    try {
      await apiFetchBlob('/p2p-payments/pay_1/screenshot');
    } catch (err) {
      firstCaught = err;
    }
    expect(firstCaught).toBeInstanceOf(ApiClientError);
    expect(firstCaught).toMatchObject({
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });

    const retryFailMock = vi
      .fn()
      .mockResolvedValueOnce(
        makeJsonResponse(401, {
          statusCode: 401,
          code: 'UNAUTHORIZED',
          userMessage: 'Please sign in to continue.',
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse(200, { csrfToken: 'csrf_1' }))
      .mockResolvedValueOnce(
        makeJsonResponse(200, {
          user: { id: 'u1', role: 'SUPER_ADMIN' },
          csrfToken: 'csrf_2',
        }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = retryFailMock as unknown as typeof fetch;

    let secondCaught: unknown;
    try {
      await apiFetchBlob('/p2p-payments/pay_1/screenshot');
    } catch (err) {
      secondCaught = err;
    }
    expect(secondCaught).toBeInstanceOf(ApiClientError);
    expect(secondCaught).toMatchObject({
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
    expect(retryFailMock).toHaveBeenCalledTimes(4);
  });
});
