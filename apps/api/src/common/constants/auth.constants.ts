import * as argon2 from 'argon2';

export const AUTH_COOKIES = {
  ACCESS_TOKEN: 'mm_access_token',
  REFRESH_TOKEN: 'mm_refresh_token',
  CSRF_TOKEN: 'mm_csrf',
} as const;

export const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

// Constant pre-hashed dummy PHC string matching ARGON2_OPTIONS to keep invalid-user login timing uniform.
export const DUMMY_ARGON2_HASH =
  '$argon2id$v=19$m=19456,t=2,p=1$Y29uc3RhbnRkdW1teXNhbHQ$8mI6y4y4Z3h1xC0qE3uB2xF0qN4w2mR1z5vX8cT9nLs';
