import { getPlainErrorMessage } from './copy';
import { env } from './env';
import {
  clearStoredTokens,
  getStoredTokens,
  saveStoredTokens,
  type StoredTokens,
} from './token-storage';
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

let inMemoryTokens: StoredTokens | null = null;
let refreshInFlight: Promise<AuthUser | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function getInMemoryTokens(): StoredTokens | null {
  return inMemoryTokens;
}

export function getAuthorizationHeader(): Record<string, string> {
  if (!inMemoryTokens?.accessToken) {
    return {};
  }
  return { Authorization: `Bearer ${inMemoryTokens.accessToken}` };
}

export async function hydrateTokens(): Promise<StoredTokens | null> {
  if (inMemoryTokens) {
    return inMemoryTokens;
  }
  const stored = await getStoredTokens();
  inMemoryTokens = stored;
  return stored;
}

export async function setSessionTokens(tokens: StoredTokens): Promise<void> {
  inMemoryTokens = tokens;
  await saveStoredTokens(tokens);
}

export async function clearSessionTokens(): Promise<void> {
  inMemoryTokens = null;
  await clearStoredTokens();
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function generateIdempotencyKey(prefix = 'mob'): string {
  const cryptoObj = globalThis.crypto as
    | { randomUUID?: () => string }
    | undefined;
  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return `${prefix}_${cryptoObj.randomUUID()}`;
  }
  const partA = Date.now().toString(36);
  const partB = Math.random().toString(36).slice(2, 10);
  const partC = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${partA}_${partB}${partC}`;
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
          : res.status === 413
            ? 'UPLOAD_TOO_LARGE'
            : 'INTERNAL_ERROR');

  const userMessage =
    typeof payload?.attemptsRemaining === 'number' && payload?.userMessage
      ? payload.userMessage
      : getPlainErrorMessage(code, payload?.userMessage);

  const retryHeader = res.headers?.get?.('retry-after') ?? null;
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

export async function attemptTokenRefresh(): Promise<AuthUser | null> {
  if (refreshInFlight) {
    return refreshInFlight;
  }

  refreshInFlight = (async () => {
    try {
      const current = await hydrateTokens();
      if (!current?.refreshToken) {
        return null;
      }

      const res = await fetch(`${env.apiUrl}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refreshToken: current.refreshToken }),
      });

      if (!res.ok) {
        if (res.status === 429 || res.status >= 500) {
          throw await parseApiError(res);
        }
        await clearSessionTokens();
        return null;
      }

      const json = (await res.json()) as {
        accessToken?: string;
        refreshToken?: string;
        user?: AuthUser;
      };

      if (!json.accessToken || !json.refreshToken || !json.user) {
        await clearSessionTokens();
        return null;
      }

      await setSessionTokens({
        accessToken: json.accessToken,
        refreshToken: json.refreshToken,
      });

      return json.user;
    } catch (err) {
      if (
        err instanceof ApiClientError &&
        (err.statusCode === 429 ||
          err.statusCode >= 500 ||
          err.statusCode === 0)
      ) {
        throw err;
      }
      if (err instanceof TypeError) {
        throw new ApiClientError({
          statusCode: 0,
          code: 'NETWORK_ERROR',
          userMessage:
            'Could not reach the server. Please check your connection and try again.',
        });
      }
      await clearSessionTokens();
      return null;
    }
  })();

  try {
    return await refreshInFlight;
  } finally {
    refreshInFlight = null;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  idempotencyKey?: string;
  skipAuth?: boolean;
  skipAutoRefresh?: boolean;
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const method = options.method ?? 'GET';
  const url = `${env.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;
  const isFormData =
    typeof FormData !== 'undefined' && options.body instanceof FormData;

  const execute = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (!options.skipAuth) {
      const tokens = await hydrateTokens();
      if (tokens?.accessToken) {
        headers.Authorization = `Bearer ${tokens.accessToken}`;
      }
    }
    if (options.body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }

    const requestBody =
      options.body === undefined
        ? undefined
        : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body);

    return fetch(url, {
      method,
      headers,
      body: requestBody,
      signal: options.signal,
    });
  };

  const executeWithNetworkGuard = async (): Promise<Response> => {
    try {
      return await execute();
    } catch (err) {
      if (err instanceof ApiClientError) {
        throw err;
      }
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
      throw new ApiClientError({
        statusCode: 0,
        code: 'NETWORK_ERROR',
        userMessage:
          'Could not reach the server. Please check your connection and try again.',
      });
    }
  };

  let res = await executeWithNetworkGuard();

  if (
    res.status === 401 &&
    !options.skipAuth &&
    !options.skipAutoRefresh &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/register') &&
    !path.startsWith('/auth/refresh')
  ) {
    const refreshedUser = await attemptTokenRefresh();
    if (refreshedUser) {
      res = await executeWithNetworkGuard();
    } else {
      await clearSessionTokens();
      unauthorizedHandler?.();
      throw await parseApiError(res);
    }
  }

  if (!res.ok) {
    throw await parseApiError(res);
  }

  if (res.status === 204) {
    return undefined as T;
  }

  return (await res.json()) as T;
}

export async function ensureValidSession(): Promise<boolean> {
  try {
    await apiRequest('/auth/me');
    return true;
  } catch {
    return false;
  }
}
