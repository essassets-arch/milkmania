import * as argon2 from 'argon2';

export const AUTH_COOKIES = {
  ACCESS_TOKEN: 'mm_access_token',
  REFRESH_TOKEN: 'mm_refresh_token',
  CSRF_TOKEN: 'mm_csrf',
} as const;

export const PORTAL_HEADER = 'x-oh-portal';

export const VALID_PORTAL_SCOPES = [
  'admin',
  'finance',
  'vendor',
  'delivery',
  'store',
] as const;

export type PortalScope = (typeof VALID_PORTAL_SCOPES)[number];

export interface PortalCookieNames {
  accessToken: string;
  refreshToken: string;
  csrfToken: string;
}

export function resolvePortalScope(req?: {
  header?: (name: string) => string | undefined;
  headers?: Record<string, unknown>;
}): PortalScope | null {
  if (!req) return null;
  const raw =
    typeof req.header === 'function'
      ? req.header(PORTAL_HEADER)
      : req.headers?.[PORTAL_HEADER];
  const val = Array.isArray(raw) ? raw[0] : raw;
  const norm = typeof val === 'string' ? val.trim().toLowerCase() : '';
  if ((VALID_PORTAL_SCOPES as readonly string[]).includes(norm)) {
    return norm as PortalScope;
  }
  return null;
}

export function getPortalCookieNames(scope: PortalScope | null): PortalCookieNames {
  if (!scope) {
    return {
      accessToken: AUTH_COOKIES.ACCESS_TOKEN,
      refreshToken: AUTH_COOKIES.REFRESH_TOKEN,
      csrfToken: AUTH_COOKIES.CSRF_TOKEN,
    };
  }
  return {
    accessToken: `mm_${scope}_access_token`,
    refreshToken: `mm_${scope}_refresh_token`,
    csrfToken: `mm_${scope}_csrf`,
  };
}

export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

// Constant pre-hashed dummy PHC string matching ARGON2_OPTIONS to keep invalid-user login timing uniform.
export const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$Y29uc3RhbnRkdW1teXNhbHQ$8mI6y4y4Z3h1xC0qE3uB2xF0qN4w2mR1z5vX8cT9nLs';
