import { getEnvConfig } from '../config/env.ts';
import { assertPlainLanguageUserMessage } from './copy-audit.ts';

export type ClientType = 'web' | 'mobile';

export interface ApiResponse<T = unknown> {
  status: number;
  headers: Headers;
  data: T;
  rawText: string;
  rawBuffer?: Buffer;
}

export interface RequestOptions {
  body?: unknown;
  formData?: FormData;
  headers?: Record<string, string>;
  query?: Record<string, string | number | boolean | undefined>;
  skipCsrf?: boolean;
  skipAuth?: boolean;
  rawBinary?: boolean;
}

export interface PaginationEnvelope<T = unknown> {
  items: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export class ApiClient {
  public readonly clientType: ClientType;
  public readonly baseUrl: string;
  private cookies = new Map<string, string>();
  private csrfToken: string | null = null;
  public accessToken: string | null = null;
  public refreshToken: string | null = null;

  constructor(clientType: ClientType = 'mobile', baseUrl?: string) {
    this.clientType = clientType;
    this.baseUrl = (baseUrl ?? getEnvConfig().apiBaseUrl).replace(/\/+$/, '');
  }

  private buildUrl(path: string, query?: RequestOptions['query']): string {
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    const url = new URL(`${this.baseUrl}${cleanPath}`);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v !== undefined) {
          url.searchParams.set(k, String(v));
        }
      }
    }
    return url.toString();
  }

  private captureSetCookies(headers: Headers): void {
    const getSetCookie = (headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
    const rawCookies = typeof getSetCookie === 'function' ? getSetCookie.call(headers) : [];
    for (const cookieHeader of rawCookies) {
      const firstPart = cookieHeader.split(';')[0] ?? '';
      const eqIdx = firstPart.indexOf('=');
      if (eqIdx > 0) {
        const name = firstPart.slice(0, eqIdx).trim();
        const value = firstPart.slice(eqIdx + 1).trim();
        if (value === '' || /Max-Age=0/i.test(cookieHeader)) {
          this.cookies.delete(name);
        } else {
          this.cookies.set(name, value);
        }
      }
    }
  }

  public getCookieHeader(): string {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  public getCookieNames(): string[] {
    return Array.from(this.cookies.keys());
  }

  public clearSession(): void {
    this.cookies.clear();
    this.csrfToken = null;
    this.accessToken = null;
    this.refreshToken = null;
  }

  public async fetchCsrfToken(): Promise<string | null> {
    const res = await this.request<Record<string, unknown>>('GET', '/auth/csrf', { skipCsrf: true });
    if (res.status >= 200 && res.status < 300 && res.data && typeof res.data === 'object') {
      const dataObj = (res.data.data && typeof res.data.data === 'object'
        ? res.data.data
        : res.data) as Record<string, unknown>;
      const token =
        (typeof dataObj.csrfToken === 'string' && dataObj.csrfToken) ||
        (typeof dataObj.token === 'string' && dataObj.token) ||
        this.cookies.get('XSRF-TOKEN') ||
        null;
      this.csrfToken = token;
      return token;
    }
    return null;
  }

  public async login(identifier: string, password: string): Promise<ApiResponse<Record<string, unknown>>> {
    const res = await this.request<Record<string, unknown>>('POST', '/auth/login', {
      skipCsrf: true,
      skipAuth: true,
      body: { identifier, password, clientType: this.clientType },
    });

    if (res.status >= 200 && res.status < 300 && res.data && typeof res.data === 'object') {
      const payload = (res.data.data && typeof res.data.data === 'object'
        ? res.data.data
        : res.data) as Record<string, unknown>;
      if (typeof payload.accessToken === 'string') {
        this.accessToken = payload.accessToken;
      }
      if (typeof payload.refreshToken === 'string') {
        this.refreshToken = payload.refreshToken;
      }
      if (this.clientType === 'web') {
        await this.fetchCsrfToken();
      }
    }
    return res;
  }

  public async registerConsumer(input: {
    fullName: string;
    phone: string;
    email?: string;
    password: string;
    address: string;
    latitude?: number;
    longitude?: number;
  }): Promise<ApiResponse<Record<string, unknown>>> {
    const res = await this.request<Record<string, unknown>>('POST', '/auth/register', {
      skipCsrf: true,
      skipAuth: true,
      body: input,
    });
    if (res.status >= 200 && res.status < 300 && res.data && typeof res.data === 'object') {
      const payload = (res.data.data && typeof res.data.data === 'object'
        ? res.data.data
        : res.data) as Record<string, unknown>;
      if (typeof payload.accessToken === 'string') {
        this.accessToken = payload.accessToken;
      }
      if (typeof payload.refreshToken === 'string') {
        this.refreshToken = payload.refreshToken;
      }
    }
    return res;
  }

  public async refresh(overrideRefreshToken?: string): Promise<ApiResponse<Record<string, unknown>>> {
    const token = overrideRefreshToken ?? this.refreshToken;
    const res = await this.request<Record<string, unknown>>('POST', '/auth/refresh', {
      skipAuth: true,
      body: token ? { refreshToken: token } : {},
    });
    if (res.status >= 200 && res.status < 300 && res.data && typeof res.data === 'object') {
      const payload = (res.data.data && typeof res.data.data === 'object'
        ? res.data.data
        : res.data) as Record<string, unknown>;
      if (typeof payload.accessToken === 'string') {
        this.accessToken = payload.accessToken;
      }
      if (typeof payload.refreshToken === 'string') {
        this.refreshToken = payload.refreshToken;
      }
    }
    return res;
  }

  public async logout(): Promise<ApiResponse<Record<string, unknown>>> {
    const res = await this.request<Record<string, unknown>>('POST', '/auth/logout', {
      body: this.refreshToken ? { refreshToken: this.refreshToken } : {},
    });
    this.clearSession();
    return res;
  }

  public async request<T = unknown>(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<ApiResponse<T>> {
    const upperMethod = method.toUpperCase();
    const url = this.buildUrl(path, options.query);
    const headers: Record<string, string> = {
      Accept: 'application/json, image/*, */*',
      ...(options.headers ?? {}),
    };

    if (this.clientType === 'web' && this.cookies.size > 0 && !options.skipAuth) {
      headers.Cookie = this.getCookieHeader();
    }

    if (!options.skipAuth && this.accessToken && !headers.Authorization) {
      headers.Authorization = `Bearer ${this.accessToken}`;
    }

    const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(upperMethod);
    if (this.clientType === 'web' && isMutating && !options.skipCsrf && this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    let bodyInit: BodyInit | undefined;
    if (options.formData) {
      bodyInit = options.formData;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      bodyInit = JSON.stringify(options.body);
    }

    const res = await fetch(url, {
      method: upperMethod,
      headers,
      body: bodyInit,
    });

    if (this.clientType === 'web') {
      this.captureSetCookies(res.headers);
    }

    if (options.rawBinary) {
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      return {
        status: res.status,
        headers: res.headers,
        data: buf as unknown as T,
        rawText: '',
        rawBuffer: buf,
      };
    }

    const rawText = await res.text();
    let parsed: unknown = rawText;
    if (rawText.trim()) {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = rawText;
      }
    } else {
      parsed = null;
    }

    return {
      status: res.status,
      headers: res.headers,
      data: parsed as T,
      rawText,
    };
  }

  public get<T = unknown>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('GET', path, options);
  }

  public post<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('POST', path, { ...options, body });
  }

  public put<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('PUT', path, { ...options, body });
  }

  public patch<T = unknown>(path: string, body?: unknown, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('PATCH', path, { ...options, body });
  }

  public delete<T = unknown>(path: string, options?: RequestOptions): Promise<ApiResponse<T>> {
    return this.request<T>('DELETE', path, options);
  }

  public async uploadReceipt<T = Record<string, unknown>>(input: {
    buffer: Buffer;
    filename: string;
    mimeType: string;
    amountMinor: number;
    referenceNote?: string;
    idempotencyKey?: string;
    fieldName?: string;
    omitFile?: boolean;
  }): Promise<ApiResponse<T>> {
    const form = new FormData();
    const fieldName = input.fieldName ?? getEnvConfig().receiptFieldName;
    if (!input.omitFile) {
      const blob = new Blob([new Uint8Array(input.buffer)], { type: input.mimeType });
      form.append(fieldName, blob, input.filename);
    }
    form.append('amountMinor', String(input.amountMinor));
    if (input.referenceNote !== undefined) {
      form.append('referenceNote', input.referenceNote);
    }
    const headers: Record<string, string> = {};
    if (input.idempotencyKey) {
      headers['Idempotency-Key'] = input.idempotencyKey;
    }
    return this.request<T>('POST', '/p2p-payments', {
      formData: form,
      headers,
    });
  }
}

export function assertErrorEnvelope(
  res: ApiResponse<unknown>,
  expectedStatuses: number | number[],
  context = 'error',
): { statusCode: number; code: string; message: string; userMessage: string; requestId: string } {
  const allowed = Array.isArray(expectedStatuses) ? expectedStatuses : [expectedStatuses];
  if (!allowed.includes(res.status)) {
    throw new Error(
      `[${context}] Expected HTTP status ${allowed.join(' or ')}, got ${res.status}. Body: ${res.rawText}`,
    );
  }
  if (!res.data || typeof res.data !== 'object') {
    throw new Error(`[${context}] Expected JSON error envelope, got: ${res.rawText}`);
  }
  const obj = res.data as Record<string, unknown>;
  if (typeof obj.statusCode !== 'number' || obj.statusCode !== res.status) {
    throw new Error(`[${context}] Envelope statusCode mismatch: ${JSON.stringify(obj)}`);
  }
  if (typeof obj.code !== 'string' || !obj.code) {
    throw new Error(`[${context}] Missing envelope code: ${JSON.stringify(obj)}`);
  }
  if (typeof obj.message !== 'string' || !obj.message) {
    throw new Error(`[${context}] Missing envelope message: ${JSON.stringify(obj)}`);
  }
  if (typeof obj.requestId !== 'string' || !obj.requestId) {
    throw new Error(`[${context}] Missing envelope requestId: ${JSON.stringify(obj)}`);
  }
  const userMessage = assertPlainLanguageUserMessage(obj, `${context}.userMessage`);
  return {
    statusCode: obj.statusCode,
    code: obj.code,
    message: obj.message,
    userMessage,
    requestId: obj.requestId,
  };
}

export function assertPaginationEnvelope<T = unknown>(
  res: ApiResponse<unknown>,
  maxLimit = 100,
  context = 'pagination',
): PaginationEnvelope<T> {
  if (res.status !== 200) {
    throw new Error(`[${context}] Expected 200, got ${res.status}: ${res.rawText}`);
  }
  if (!res.data || typeof res.data !== 'object') {
    throw new Error(`[${context}] Expected JSON object, got: ${res.rawText}`);
  }
  const obj = res.data as Record<string, unknown>;
  if (!Array.isArray(obj.items)) {
    throw new Error(`[${context}] Expected items array: ${JSON.stringify(obj)}`);
  }
  const meta = obj.meta as Record<string, unknown> | undefined;
  if (
    !meta ||
    typeof meta.page !== 'number' ||
    typeof meta.limit !== 'number' ||
    typeof meta.total !== 'number' ||
    typeof meta.totalPages !== 'number'
  ) {
    throw new Error(`[${context}] Invalid pagination meta: ${JSON.stringify(obj)}`);
  }
  if (meta.limit > maxLimit || obj.items.length > maxLimit) {
    throw new Error(`[${context}] Pagination exceeded maxLimit=${maxLimit}: limit=${meta.limit}`);
  }
  return obj as unknown as PaginationEnvelope<T>;
}
