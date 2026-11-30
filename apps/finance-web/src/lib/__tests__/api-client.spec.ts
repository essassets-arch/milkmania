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

describe('finance-web api-client network guard on retries & blobs', () => {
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
          user: { id: 'u2', role: 'FINANCE' },
          csrfToken: 'csrf_2',
        }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiRequest('/finance/summary');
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
      .mockResolvedValueOnce(
        makeJsonResponse(403, {
          statusCode: 403,
          code: 'CSRF_INVALID',
          userMessage: 'Your session check expired. Please refresh the page and try again.',
        }),
      )
      .mockResolvedValueOnce(makeJsonResponse(200, { csrfToken: 'fresh_csrf' }))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    let caught: unknown;
    try {
      await apiRequest('/p2p-payments/pay_1/approve', { method: 'POST' });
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
          user: { id: 'u2', role: 'FINANCE' },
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
