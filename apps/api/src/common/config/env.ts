import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_PREFIX: z.string().default('api/v1'),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
    DATABASE_URL: z.string().min(1),
    REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    JWT_ACCESS_TTL: z.string().default('15m'),
    JWT_REFRESH_TTL: z.string().default('30d'),
    CSRF_SECRET: z.string().min(32).optional(),
    CSRF_HMAC_SECRET: z.string().min(32).optional(),
    COOKIE_SECRET: z.string().min(32).optional(),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    COOKIE_SECURE: z
      .enum(['true', 'false'])
      .optional()
      .transform((v) => (v === undefined ? undefined : v === 'true')),
    CORS_ORIGINS: z.string().optional(),
    ALLOWED_ORIGINS: z.string().optional(),
    ADMIN_WEB_ORIGIN: z.string().optional(),
    FINANCE_WEB_ORIGIN: z.string().optional(),
    UPLOAD_DIR: z.string().default('./uploads/receipts'),
    MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).default(5242880),
    RATE_LIMIT_FAIL_MODE: z.enum(['closed_auth', 'open', 'closed']).default('closed_auth'),
    CAPTCHA_PROVIDER: z.enum(['none', 'turnstile', 'recaptcha']).default('none'),
    CAPTCHA_SECRET_KEY: z.string().optional(),
    CAPTCHA_SITE_KEY: z.string().optional(),
    CAPTCHA_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.5),
  })
  .superRefine((val, ctx) => {
    if (!val.CSRF_SECRET && !val.CSRF_HMAC_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'CSRF_SECRET (or CSRF_HMAC_SECRET) is required (>= 32 chars)',
        path: ['CSRF_SECRET'],
      });
    }
  });

export type EnvConfig = Omit<
  z.infer<typeof envSchema>,
  'CORS_ORIGINS' | 'ALLOWED_ORIGINS' | 'COOKIE_SECURE' | 'CSRF_SECRET'
> & {
  CSRF_SECRET: string;
  COOKIE_SECURE: boolean;
  CORS_ORIGINS: string[];
  RESOLVED_CSRF_SECRET: string;
  RESOLVED_ALLOWED_ORIGINS: string[];
};

let cachedEnv: EnvConfig | null = null;

export function validateEnv(raw: NodeJS.ProcessEnv = process.env): EnvConfig {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.')}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${issues}`);
  }

  const data = parsed.data;
  const csrfSecret = data.CSRF_SECRET ?? data.CSRF_HMAC_SECRET!;
  if (
    data.NODE_ENV === 'production' &&
    (data.JWT_ACCESS_SECRET.includes('change-me') ||
      data.JWT_ACCESS_SECRET.includes('replace_with') ||
      data.JWT_REFRESH_SECRET.includes('change-me') ||
      data.JWT_REFRESH_SECRET.includes('replace_with') ||
      csrfSecret.includes('change-me') ||
      csrfSecret.includes('replace_with'))
  ) {
    throw new Error('Default development secrets cannot be used in NODE_ENV=production.');
  }

  const origins = new Set<string>();
  const rawOrigins =
    data.CORS_ORIGINS ??
    data.ALLOWED_ORIGINS ??
    'http://localhost:3000,http://localhost:3001';
  for (const item of rawOrigins.split(',')) {
    const trimmed = item.trim();
    if (trimmed) origins.add(trimmed);
  }
  if (data.ADMIN_WEB_ORIGIN?.trim()) {
    origins.add(data.ADMIN_WEB_ORIGIN.trim());
  }
  if (data.FINANCE_WEB_ORIGIN?.trim()) {
    origins.add(data.FINANCE_WEB_ORIGIN.trim());
  }

  const corsOrigins = Array.from(origins);
  const resolved: EnvConfig = {
    ...data,
    CSRF_SECRET: csrfSecret,
    COOKIE_SECURE: data.COOKIE_SECURE ?? data.NODE_ENV === 'production',
    CORS_ORIGINS: corsOrigins,
    RESOLVED_CSRF_SECRET: csrfSecret,
    RESOLVED_ALLOWED_ORIGINS: corsOrigins,
  };
  cachedEnv = resolved;
  return resolved;
}

export function getEnv(): EnvConfig {
  return cachedEnv ?? validateEnv();
}

export function resetEnvCacheForTests(): void {
  cachedEnv = null;
}
