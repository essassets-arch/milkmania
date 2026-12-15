import { BANNED_UI_TERMS, getPlainErrorMessage } from './copy';
import { env } from './env';
import type { AuthUser } from './types';

export interface ApiFieldDetail {
  field: string;
  message: string;
}

interface ApiErrorPayload {
  statusCode?: number;
  code?: string;
  message?: string;
  userMessage?: string;
  requestId?: string;
  details?: ApiFieldDetail[];
  attemptsRemaining?: number;
  maxAttempts?: number;
  retryAfterSeconds?: number;
  lockedUntil?: string;
  lockoutTier?: number;
}

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly userMessage: string;
  readonly requestId?: string;
  readonly details: ApiFieldDetail[];
  readonly attemptsRemaining?: number;
  readonly maxAttempts?: number;
  readonly retryAfterSeconds?: number;
  readonly lockedUntil?: string;
  readonly lockoutTier?: number;

  constructor(opts: {
    statusCode: number;
    code: string;
    userMessage: string;
    requestId?: string;
    details?: ApiFieldDetail[];
    attemptsRemaining?: number;
    maxAttempts?: number;
    retryAfterSeconds?: number;
    lockedUntil?: string;
    lockoutTier?: number;
  }) {
    super(opts.userMessage);
    this.name = 'ApiClientError';
    this.statusCode = opts.statusCode;
    this.code = opts.code;
    this.userMessage = opts.userMessage;
    this.requestId = opts.requestId;
    this.details = opts.details ?? [];
    this.attemptsRemaining = opts.attemptsRemaining;
    this.maxAttempts = opts.maxAttempts;
    this.retryAfterSeconds = opts.retryAfterSeconds;
    this.lockedUntil = opts.lockedUntil;
    this.lockoutTier = opts.lockoutTier;
  }
}

export function isUnauthenticatedError(err: unknown): boolean {
  return err instanceof ApiClientError && err.statusCode === 401;
}

const PORTAL_HEADER = { 'X-OH-Portal': 'admin' } as const;

let inMemoryCsrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;
let refreshInFlight: Promise<AuthUser | null> | null = null;
let lastTokenIssuedAtMs = 0;
let unauthorizedHandler: (() => void) | null = null;
let authorityDeniedHandler: (() => void) | null = null;

export function markSessionFresh(): void {
  lastTokenIssuedAtMs = Date.now();
}

export function getLastTokenIssuedAtMs(): number {
  return lastTokenIssuedAtMs;
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function getCsrfToken(): string | null {
  return inMemoryCsrfToken;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function registerAuthorityDeniedHandler(handler: (() => void) | null): void {
  authorityDeniedHandler = handler;
}

export function generateIdempotencyKey(prefix = 'web'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const sp = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null || val === '') {
      continue;
    }
    sp.set(key, String(val));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && inMemoryCsrfToken) {
    return inMemoryCsrfToken;
  }
  if (!forceRefresh && csrfInFlight) {
    return csrfInFlight;
  }

  csrfInFlight = (async () => {
    const res = await fetch(`${env.apiUrl}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
      headers: { ...PORTAL_HEADER },
      cache: 'no-store',
    });
    if (!res.ok) {
      if (res.status === 429 || res.status >= 500) {
        throw await parseApiError(res);
      }
      throw new ApiClientError({
        statusCode: res.status,
        code: 'CSRF_INVALID',
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }
    const json = (await res.json()) as { csrfToken?: string };
    if (!json.csrfToken) {
      throw new ApiClientError({
        statusCode: res.status,
        code: 'CSRF_INVALID',
        userMessage: getPlainErrorMessage('CSRF_INVALID'),
      });
    }
    inMemoryCsrfToken = json.csrfToken;
    return json.csrfToken;
  })();

  try {
    return await csrfInFlight;
  } finally {
    csrfInFlight = null;
  }
}

export async function attemptSessionRefresh(): Promise<AuthUser | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const token = await ensureCsrfToken();
      const res = await fetch(`${env.apiUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...PORTAL_HEADER,
          'Content-Type': 'application/json',
          'X-CSRF-Token': token,
        },
        body: JSON.stringify({}),
      });

      if (res.status === 403) {
        const body = (await res.json().catch(() => null)) as ApiErrorPayload | null;
        if (body?.code === 'CSRF_INVALID') {
          const freshToken = await ensureCsrfToken(true);
          const retry = await fetch(`${env.apiUrl}/auth/refresh`, {
            method: 'POST',
            credentials: 'include',
            headers: {
              ...PORTAL_HEADER,
              'Content-Type': 'application/json',
              'X-CSRF-Token': freshToken,
            },
            body: JSON.stringify({}),
          });
          if (!retry.ok) {
            if (retry.status === 429 || retry.status >= 500) {
              throw await parseApiError(retry);
            }
            return null;
          }
          const retryJson = (await retry.json()) as {
            user?: AuthUser;
            csrfToken?: string;
          };
          if (retryJson.csrfToken) {
            inMemoryCsrfToken = retryJson.csrfToken;
          }
          if (retryJson.user) {
            lastTokenIssuedAtMs = Date.now();
          }
          return retryJson.user ?? null;
        }
      }

      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          throw await parseApiError(res);
        }
        return null;
      }

      const json = (await res.json()) as {
        user?: AuthUser;
        csrfToken?: string;
      };
      if (json.csrfToken) {
        inMemoryCsrfToken = json.csrfToken;
      }
      if (json.user) {
        lastTokenIssuedAtMs = Date.now();
      }
      return json.user ?? null;
    } catch (err) {
      if (err instanceof ApiClientError && (err.statusCode === 429 || err.statusCode >= 500 || err.statusCode === 0)) {
        throw err;
      }
      if (err instanceof TypeError) {
        throw new ApiClientError({
          statusCode: 0,
          code: 'NETWORK_ERROR',
          userMessage: 'Could not reach the server. Please check your connection and try again.',
        });
      }
      return null;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export async function proactiveRefreshSession(
  minAgeMs = 11 * 60 * 1000,
): Promise<AuthUser | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  if (lastTokenIssuedAtMs > 0 && Date.now() - lastTokenIssuedAtMs < minAgeMs) {
    return null;
  }
  try {
    return await attemptSessionRefresh();
  } catch {
    return null;
  }
}

async function parseApiError(res: Response): Promise<ApiClientError> {
  let payload: ApiErrorPayload | null = null;
  try {
    payload = (await res.json()) as ApiErrorPayload;
  } catch {
    payload = null;
  }

  const code =
    payload?.code ??
    (res.status === 429
      ? 'RATE_LIMITED'
      : res.status === 401
        ? 'UNAUTHORIZED'
        : res.status === 403
          ? 'FORBIDDEN'
          : 'INTERNAL_ERROR');

  const rawServerMsg = payload?.userMessage?.trim();
  const isSafeServerMsg =
    Boolean(rawServerMsg) &&
    !BANNED_UI_TERMS.some((term) =>
      rawServerMsg!.toLowerCase().includes(term.toLowerCase()),
    );
  const userMessage = isSafeServerMsg
    ? rawServerMsg!
    : getPlainErrorMessage(code, payload?.userMessage);

  const retryHeader = res.headers.get('retry-after');
  const retryFromHeader = retryHeader ? Number.parseInt(retryHeader, 10) : undefined;
  const retryAfterSeconds =
    typeof payload?.retryAfterSeconds === 'number'
      ? payload.retryAfterSeconds
      : Number.isFinite(retryFromHeader) && (retryFromHeader ?? 0) > 0
        ? retryFromHeader
        : undefined;

  return new ApiClientError({
    statusCode: payload?.statusCode ?? res.status,
    code,
    userMessage,
    requestId: payload?.requestId,
    details: payload?.details,
    attemptsRemaining: payload?.attemptsRemaining,
    maxAttempts: payload?.maxAttempts,
    retryAfterSeconds,
    lockedUntil: payload?.lockedUntil,
    lockoutTier: payload?.lockoutTier,
  });
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  idempotencyKey?: string;
  skipCsrf?: boolean;
  skipAutoRefresh?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const isMutation = method !== 'GET';
  const url = `${env.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const execute = async (forceFreshCsrf = false): Promise<Response> => {
    const headers: Record<string, string> = { ...PORTAL_HEADER };
    const isFormData =
      typeof FormData !== 'undefined' && options.body instanceof FormData;
    if (options.body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    if (isMutation && !options.skipCsrf) {
      headers['X-CSRF-Token'] = await ensureCsrfToken(forceFreshCsrf);
    }

    return fetch(url, {
      method,
      credentials: 'include',
      headers,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      signal: options.signal,
      cache: 'no-store',
    });
  };

  const executeWithNetworkGuard = async (forceFreshCsrf = false): Promise<Response> => {
    try {
      return await execute(forceFreshCsrf);
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw err;
      }
      if (err instanceof ApiClientError) {
        throw err;
      }
      throw new ApiClientError({
        statusCode: 0,
        code: 'NETWORK_ERROR',
        userMessage: 'Could not reach the server. Please check your connection and try again.',
      });
    }
  };

  let res = await executeWithNetworkGuard(false);

  if (
    res.status === 401 &&
    !options.skipAutoRefresh &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/csrf')
  ) {
    const refreshedUser = await attemptSessionRefresh();
    if (refreshedUser) {
      res = await executeWithNetworkGuard(false);
    } else {
      setCsrfToken(null);
      unauthorizedHandler?.();
      throw await parseApiError(res);
    }
  }

  if (res.status === 403 && isMutation && !options.skipCsrf) {
    const cloned = res.clone();
    const errPayload = (await cloned.json().catch(() => null)) as ApiErrorPayload | null;
    if (errPayload?.code === 'CSRF_INVALID') {
      res = await executeWithNetworkGuard(true);
    }
  }

  if (!res.ok) {
    const apiErr = await parseApiError(res);
    if (apiErr.statusCode === 403 && apiErr.code.startsWith('AUTHORITY_')) {
      authorityDeniedHandler?.();
    }
    throw apiErr;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function apiFetchBlob(
  path: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const url = `${env.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const run = () =>
    fetch(url, {
      method: 'GET',
      credentials: 'include',
      headers: { ...PORTAL_HEADER },
      signal,
      cache: 'no-store',
    });

  const runWithNetworkGuard = async (): Promise<Response> => {
    try {
      return await run();
    } catch (err) {
      if (
        (err instanceof DOMException && err.name === 'AbortError') ||
        (err instanceof Error && err.name === 'AbortError')
      ) {
        throw err;
      }
      if (err instanceof ApiClientError) {
        throw err;
      }
      throw new ApiClientError({
        statusCode: 0,
        code: 'NETWORK_ERROR',
        userMessage: 'Could not reach the server. Please check your connection and try again.',
      });
    }
  };

  let res = await runWithNetworkGuard();
  if (res.status === 401) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      res = await runWithNetworkGuard();
    } else {
      setCsrfToken(null);
      unauthorizedHandler?.();
      throw await parseApiError(res);
    }
  }

  if (!res.ok) {
    const apiErr = await parseApiError(res);
    if (apiErr.statusCode === 403 && apiErr.code.startsWith('AUTHORITY_')) {
      authorityDeniedHandler?.();
    }
    throw apiErr;
  }

  return res.blob();
}
