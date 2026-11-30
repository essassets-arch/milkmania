import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getEnvConfig } from '../config/env.ts';
import { ApiClient, type ClientType } from './api-client.ts';

export type UserRole = 'SUPER_ADMIN' | 'FINANCE' | 'DELIVERY_BOY' | 'CONSUMER';

export interface Credentials {
  identifier: string;
  password: string;
}

const STUB_SEED_CREDS: Record<UserRole, Credentials> = {
  SUPER_ADMIN: { identifier: 'admin@organichills.in', password: 'Admin@12345' },
  FINANCE: { identifier: 'finance@organichills.in', password: 'Finance@12345' },
  DELIVERY_BOY: { identifier: 'ramesh@organichills.in', password: 'Delivery@12345' },
  CONSUMER: { identifier: 'anita@organichills.in', password: 'Consumer@12345' },
};

function readTextIfExists(filePath: string): string {
  if (!existsSync(filePath)) {
    return '';
  }
  return readFileSync(filePath, 'utf8');
}

function parseEnvFile(content: string): Map<string, string> {
  const map = new Map<string, string>();
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    const eq = line.indexOf('=');
    if (eq > 0) {
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim().replace(/^["']|["']$/g, '');
      map.set(k, v);
    }
  }
  return map;
}

function extractSeedRoleCredsFromRepo(repoRoot: string, role: UserRole): Credentials | null {
  const envMap = new Map<string, string>();
  for (const candidate of ['.env.example', '.env', 'apps/api/.env', '.env.local']) {
    const parsed = parseEnvFile(readTextIfExists(join(repoRoot, candidate)));
    for (const [k, v] of parsed.entries()) {
      envMap.set(k, v);
    }
  }

  const keyPrefixMap: Record<UserRole, string[]> = {
    SUPER_ADMIN: ['SEED_ADMIN', 'ADMIN', 'SUPER_ADMIN'],
    FINANCE: ['SEED_FINANCE', 'FINANCE'],
    DELIVERY_BOY: ['SEED_DELIVERY', 'DELIVERY_BOY', 'DELIVERY'],
    CONSUMER: ['SEED_CONSUMER', 'CONSUMER'],
  };

  for (const prefix of keyPrefixMap[role]) {
    const id =
      envMap.get(`${prefix}_EMAIL`) ??
      envMap.get(`${prefix}_IDENTIFIER`) ??
      envMap.get(`${prefix}_PHONE`);
    const pw = envMap.get(`${prefix}_PASSWORD`);
    if (id && pw) {
      return { identifier: id, password: pw };
    }
  }

  // Fallback: plain-text inspection of seed.ts or docs/00-MEMORY-MAP.md
  const seedText =
    readTextIfExists(join(repoRoot, 'apps/api/prisma/seed.ts')) +
    '\n' +
    readTextIfExists(join(repoRoot, 'docs/00-MEMORY-MAP.md'));

  if (!seedText.trim()) {
    return null;
  }

  const roleKeyword =
    role === 'SUPER_ADMIN'
      ? 'admin'
      : role === 'FINANCE'
        ? 'finance'
        : role === 'DELIVERY_BOY'
          ? 'delivery'
          : 'consumer';

  const blockRegex = new RegExp(
    `(?:UserRole\\.${role}|${role}|${roleKeyword})[\\s\\S]{0,350}?(?:email|identifier|phone)\\s*[:=]\\s*['"\`]([^'"\`]+)['"\`][\\s\\S]{0,250}?password\\s*[:=]\\s*(?:process\\.env\\.[A-Z0-9_]+\\s*\\|\\|\\s*)?['"\`]([^'"\`]+)['"\`]`,
    'i',
  );
  const m = blockRegex.exec(seedText);
  if (m && m[1] && m[2]) {
    return { identifier: m[1], password: m[2] };
  }

  return null;
}

export function resolveRoleCredentials(role: UserRole): Credentials {
  const env = getEnvConfig();
  if (role === 'SUPER_ADMIN') {
    const id = process.env.E2E_ADMIN_IDENTIFIER?.trim();
    const pw = process.env.E2E_ADMIN_PASSWORD?.trim();
    if (id && pw) return { identifier: id, password: pw };
  } else if (role === 'FINANCE') {
    const id = process.env.E2E_FINANCE_IDENTIFIER?.trim();
    const pw = process.env.E2E_FINANCE_PASSWORD?.trim();
    if (id && pw) return { identifier: id, password: pw };
  } else if (role === 'DELIVERY_BOY') {
    const id = process.env.E2E_DELIVERY_IDENTIFIER?.trim();
    const pw = process.env.E2E_DELIVERY_PASSWORD?.trim();
    if (id && pw) return { identifier: id, password: pw };
  } else if (role === 'CONSUMER') {
    const id = process.env.E2E_CONSUMER_IDENTIFIER?.trim();
    const pw = process.env.E2E_CONSUMER_PASSWORD?.trim();
    if (id && pw) return { identifier: id, password: pw };
  }

  if (env.stubMode) {
    return STUB_SEED_CREDS[role];
  }

  const repoCreds = extractSeedRoleCredsFromRepo(env.repoRoot, role);
  if (repoCreds) {
    return repoCreds;
  }

  throw new Error(
    `Missing credentials for ${role}. Set E2E_${role === 'SUPER_ADMIN' ? 'ADMIN' : role === 'DELIVERY_BOY' ? 'DELIVERY' : role}_IDENTIFIER and _PASSWORD or document them in seed.ts/.env.`,
  );
}

export function extractUserFromPayload(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  const nested =
    obj.user && typeof obj.user === 'object'
      ? (obj.user as Record<string, unknown>)
      : obj.data && typeof obj.data === 'object' && 'user' in (obj.data as Record<string, unknown>)
        ? ((obj.data as Record<string, unknown>).user as Record<string, unknown>)
        : obj;
  const deliveryBoyProfile = nested.deliveryBoyProfile as Record<string, unknown> | undefined;
  const customerProfile = nested.customerProfile as Record<string, unknown> | undefined;
  return {
    ...nested,
    deliveryBoyId: nested.deliveryBoyId ?? deliveryBoyProfile?.id ?? null,
    customerId: nested.customerId ?? customerProfile?.id ?? null,
  };
}

export function extractCustomerFromPayload(
  raw: unknown,
  fallback?: { fullName?: string; phone?: string; email?: string },
): Record<string, unknown> {
  const data = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const userObj = (data.user && typeof data.user === 'object' ? data.user : {}) as Record<string, unknown>;
  const profile =
    (data.customer && typeof data.customer === 'object' ? (data.customer as Record<string, unknown>) : undefined) ??
    (userObj.customerProfile && typeof userObj.customerProfile === 'object'
      ? (userObj.customerProfile as Record<string, unknown>)
      : undefined) ??
    (data.customerProfile && typeof data.customerProfile === 'object'
      ? (data.customerProfile as Record<string, unknown>)
      : undefined);

  const id = profile?.id ?? userObj.customerId ?? data.id;
  return {
    ...(profile ?? {}),
    id,
    userId: userObj.id ?? profile?.userId ?? data.userId,
    fullName: profile?.fullName ?? userObj.fullName ?? data.fullName ?? fallback?.fullName,
    phone: profile?.phone ?? userObj.phone ?? data.phone ?? fallback?.phone,
    email: profile?.email ?? userObj.email ?? data.email ?? fallback?.email,
    zoneId: profile?.zoneId ?? data.zoneId ?? null,
    assignedDeliveryBoyId: profile?.assignedDeliveryBoyId ?? data.assignedDeliveryBoyId ?? null,
    approvalStatus: profile?.approvalStatus ?? data.approvalStatus ?? 'APPROVED',
  };
}

export interface CachedRoleSession {
  client: ApiClient;
  creds: Credentials;
  user: Record<string, unknown>;
}

const roleSessionCache = new Map<string, CachedRoleSession>();

export function clearCachedRoleSessions(): void {
  roleSessionCache.clear();
}

function isSessionStillPopulated(client: ApiClient, clientType: ClientType): boolean {
  if (clientType === 'web') {
    return client.getCookieNames().length > 0;
  }
  return Boolean(client.accessToken);
}

export async function loginAsRole(
  role: UserRole,
  clientType: ClientType = role === 'SUPER_ADMIN' || role === 'FINANCE' ? 'web' : 'mobile',
  options?: { fresh?: boolean },
): Promise<CachedRoleSession> {
  const cacheKey = `${role}:${clientType}`;
  if (!options?.fresh) {
    const cached = roleSessionCache.get(cacheKey);
    if (cached && isSessionStillPopulated(cached.client, clientType)) {
      const meCheck = await cached.client.get('/auth/me');
      if (meCheck.status === 200) {
        return cached;
      }
    }
    roleSessionCache.delete(cacheKey);
  }

  const creds = resolveRoleCredentials(role);
  const client = new ApiClient(clientType);
  const res = await client.login(creds.identifier, creds.password);
  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Failed login for ${role} (${creds.identifier}): HTTP ${res.status} ${res.rawText}`);
  }
  const session: CachedRoleSession = { client, creds, user: extractUserFromPayload(res.data) };
  if (!options?.fresh) {
    roleSessionCache.set(cacheKey, session);
  }
  return session;
}

let uniqueCounter = 0;

export function nextUniqueSuffix(prefix = 'e2e'): string {
  uniqueCounter += 1;
  return `${prefix}_${Date.now()}_${uniqueCounter}_${Math.floor(Math.random() * 10_000)}`;
}

export function nextUniquePhone(): string {
  uniqueCounter += 1;
  const tail = String((Date.now() % 10_000_000) + uniqueCounter).padStart(8, '0').slice(-8);
  return `98${tail}`;
}

export async function registerFreshConsumer(input?: {
  fullName?: string;
  phone?: string;
  email?: string;
  password?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
}): Promise<{
  client: ApiClient;
  creds: Credentials;
  customer: Record<string, unknown>;
}> {
  const suffix = nextUniqueSuffix('cons');
  const fullName = input?.fullName ?? `Test Consumer ${suffix}`;
  const phone = input?.phone ?? nextUniquePhone();
  const email = input?.email ?? `${suffix}@example.com`;
  const password = input?.password ?? 'ConsumerPass#2026';
  const client = new ApiClient('mobile');

  const res = await client.registerConsumer({
    fullName,
    phone,
    email,
    password,
    address: input?.address ?? '14 Green Park Road, New Delhi',
    latitude: input?.latitude,
    longitude: input?.longitude,
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Consumer registration failed: HTTP ${res.status} ${res.rawText}`);
  }

  const customer = extractCustomerFromPayload(res.data, { fullName, phone, email });

  // Ensure token is set if register doesn't auto-login
  if (!client.accessToken) {
    await client.login(email, password);
  }

  return {
    client,
    creds: { identifier: email, password },
    customer,
  };
}

/**
 * Provisions an isolated consumer account via Super Admin POST /customers + login
 * (avoiding POST /auth/register's 5/15m IP rate limit on non-registration tests).
 * Falls back to registerFreshConsumer() if Admin-created customer login is unavailable.
 */
export async function provisionTestConsumer(input?: {
  fullName?: string;
  phone?: string;
  email?: string;
  password?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  assignedDeliveryBoyId?: string;
  adminClient?: ApiClient;
  skipLogin?: boolean;
}): Promise<{
  client: ApiClient;
  creds: Credentials;
  customer: Record<string, unknown>;
}> {
  const suffix = nextUniqueSuffix('pcons');
  const fullName = input?.fullName ?? `Test Consumer ${suffix}`;
  const phone = input?.phone ?? nextUniquePhone();
  const email = input?.email ?? `${suffix}@example.com`;
  const password = input?.password ?? 'ConsumerPass#2026';
  const address = input?.address ?? '14 Green Park Road, New Delhi';

  const admin = input?.adminClient ?? (await loginAsRole('SUPER_ADMIN', 'web')).client;
  const created = await admin.post<Record<string, unknown>>('/customers', {
    fullName,
    phone,
    email,
    password,
    address,
    ...(input?.latitude !== undefined ? { latitude: input.latitude } : {}),
    ...(input?.longitude !== undefined ? { longitude: input.longitude } : {}),
    ...(input?.assignedDeliveryBoyId ? { assignedDeliveryBoyId: input.assignedDeliveryBoyId } : {}),
  });

  if (created.status >= 200 && created.status < 300) {
    const client = new ApiClient('mobile');
    if (input?.skipLogin) {
      const customer = extractCustomerFromPayload(created.data, { fullName, phone, email });
      return {
        client,
        creds: { identifier: email, password },
        customer,
      };
    }
    const loginRes = await client.login(email, password);
    if (loginRes.status >= 200 && loginRes.status < 300) {
      const customer = extractCustomerFromPayload(created.data, { fullName, phone, email });
      return {
        client,
        creds: { identifier: email, password },
        customer,
      };
    }
  }

  return registerFreshConsumer({
    fullName,
    phone,
    email,
    password,
    address,
    latitude: input?.latitude,
    longitude: input?.longitude,
  });
}

export async function createFreshDeliveryBoy(
  adminClient: ApiClient,
  input?: { fullName?: string; phone?: string; email?: string; password?: string },
  options?: { skipLogin?: boolean },
): Promise<{
  deliveryBoyId: string;
  creds: Credentials;
  client: ApiClient;
  raw: Record<string, unknown>;
}> {
  const suffix = nextUniqueSuffix('drv');
  const email = input?.email ?? `${suffix}@organichills.in`;
  const phone = input?.phone ?? nextUniquePhone();
  const password = input?.password ?? 'DeliveryPass#2026';

  const res = await adminClient.post<Record<string, unknown>>('/delivery-boys', {
    fullName: input?.fullName ?? `Driver ${suffix}`,
    phone,
    email,
    password,
  });

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`Create delivery boy failed: HTTP ${res.status} ${res.rawText}`);
  }

  const raw = (res.data ?? {}) as Record<string, unknown>;
  const deliveryBoyId = String(raw.id ?? (raw.deliveryBoy as Record<string, unknown> | undefined)?.id ?? '');
  if (!deliveryBoyId) {
    throw new Error(`Create delivery boy missing id in response: ${res.rawText}`);
  }

  const client = new ApiClient('mobile');
  if (!options?.skipLogin) {
    const loginRes = await client.login(email, password);
    if (loginRes.status < 200 || loginRes.status >= 300) {
      throw new Error(`Delivery boy login failed: HTTP ${loginRes.status} ${loginRes.rawText}`);
    }
  }

  return {
    deliveryBoyId,
    creds: { identifier: email, password },
    client,
    raw,
  };
}
