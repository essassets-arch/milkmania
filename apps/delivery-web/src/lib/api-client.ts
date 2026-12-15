import { getPlainErrorMessage } from '@milkmania/shared';
import { env } from './env';
import type { DeliveryAuthUser } from './delivery-api';

interface ApiErrorPayload {
  statusCode?: number;
  code?: string;
  message?: string;
  userMessage?: string;
  requestId?: string;
  details?: Array<{ field: string; message: string }>;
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
  readonly details: Array<{ field: string; message: string }>;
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
    details?: Array<{ field: string; message: string }>;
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

const PORTAL_HEADER = { 'X-OH-Portal': 'delivery' } as const;
const DELIVERY_SESSION_HINT_KEY = 'oh_delivery_session_hint_v1';

let inMemoryCsrfToken: string | null = null;
let csrfInFlight: Promise<string> | null = null;
let refreshInFlight: Promise<DeliveryAuthUser | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;
let authorityDeniedHandler: (() => void) | null = null;
let lastTokenIssuedAtMs = 0;

export function markDeliveryTokenFresh(): void {
  lastTokenIssuedAtMs = Date.now();
}

export async function proactiveDeliveryRefresh(minAgeMs = 11 * 60 * 1000): Promise<void> {
  if (!hasDeliverySessionHint()) return;
  if (lastTokenIssuedAtMs > 0 && Date.now() - lastTokenIssuedAtMs < minAgeMs) {
    return;
  }
  await attemptSessionRefresh();
}

export function setDeliverySessionHint(present: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (present) {
      window.localStorage.setItem(DELIVERY_SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(DELIVERY_SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export function hasDeliverySessionHint(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(DELIVERY_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

export function setCsrfToken(token: string | null): void {
  inMemoryCsrfToken = token;
}

export function registerUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

export function registerAuthorityDeniedHandler(handler: (() => void) | null): void {
  authorityDeniedHandler = handler;
}

export function buildQueryString(
  params: Record<string, string | number | boolean | undefined | null>,
): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    sp.set(k, String(v));
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : '';
}

export async function ensureCsrfToken(forceRefresh = false): Promise<string> {
  if (!forceRefresh && inMemoryCsrfToken) return inMemoryCsrfToken;
  if (!forceRefresh && csrfInFlight) return csrfInFlight;

  csrfInFlight = (async () => {
    const res = await fetch(`${env.apiUrl}/auth/csrf`, {
      method: 'GET',
      credentials: 'include',
      headers: { ...PORTAL_HEADER },
      cache: 'no-store',
    });
    if (!res.ok) {
      throw new ApiClientError({
        statusCode: res.status,
        code: 'CSRF_INVALID',
        userMessage: 'Could not prepare a secure connection. Please refresh and try again.',
      });
    }
    const json = (await res.json()) as { csrfToken?: string };
    if (!json.csrfToken) {
      throw new ApiClientError({
        statusCode: 500,
        code: 'CSRF_INVALID',
        userMessage: 'Could not prepare a secure connection. Please refresh and try again.',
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

  const userMessage =
    payload?.userMessage && payload.userMessage.trim().length > 0
      ? payload.userMessage
      : getPlainErrorMessage(code);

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

export async function attemptSessionRefresh(): Promise<DeliveryAuthUser | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const csrf = await ensureCsrfToken(false);
      const res = await fetch(`${env.apiUrl}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          ...PORTAL_HEADER,
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrf,
        },
        body: JSON.stringify({}),
        cache: 'no-store',
      });
      if (!res.ok) {
        setDeliverySessionHint(false);
        return null;
      }
      const json = (await res.json()) as {
        user?: DeliveryAuthUser;
        csrfToken?: string;
      };
      if (json.csrfToken) inMemoryCsrfToken = json.csrfToken;
      if (json.user) {
        setDeliverySessionHint(true);
        lastTokenIssuedAtMs = Date.now();
      }
      return json.user ?? null;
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
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const url = `${env.apiUrl}${path.startsWith('/') ? path : `/${path}`}`;

  const execute = async (forceFreshCsrf = false): Promise<Response> => {
    const headers: Record<string, string> = { ...PORTAL_HEADER };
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

  let res = await execute(false);

  if (
    res.status === 401 &&
    !options.skipAutoRefresh &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/csrf')
  ) {
    const refreshed = await attemptSessionRefresh();
    if (refreshed) {
      res = await execute(false);
    } else {
      setCsrfToken(null);
      setDeliverySessionHint(false);
      unauthorizedHandler?.();
      throw await parseApiError(res);
    }
  }

  if (res.status === 403 && isMutation && !options.skipCsrf) {
    const cloned = res.clone();
    const errPayload = (await cloned.json().catch(() => null)) as ApiErrorPayload | null;
    if (errPayload?.code === 'CSRF_INVALID') {
      res = await execute(true);
    }
  }

  if (!res.ok) {
    const apiErr = await parseApiError(res);
    if (apiErr.statusCode === 403 && apiErr.code.startsWith('AUTHORITY_')) {
      authorityDeniedHandler?.();
    }
    throw apiErr;
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
