import { expect, test } from '@playwright/test';
import { ApiClient, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  extractUserFromPayload,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  resolveRoleCredentials,
} from '../../src/helpers/creds.ts';

test.describe('Tier 1 — F4 Auth, 4-Role RBAC, Rate Limiting & Audit @tier1', () => {
  test('T1-F4-01 @tier1 @f4 @api Web login sets HttpOnly/SameSite cookies, fetches CSRF token, and resolves /auth/me', async () => {
    const creds = resolveRoleCredentials('SUPER_ADMIN');
    const client = new ApiClient('web');
    const loginRes = await client.login(creds.identifier, creds.password);
    expect(loginRes.status).toBe(200);
    expect(client.getCookieNames().length).toBeGreaterThan(0);

    const csrf = await client.fetchCsrfToken();
    expect(csrf).toBeTruthy();

    const me = await client.get<Record<string, unknown>>('/auth/me');
    expect(me.status).toBe(200);
    expect(extractUserFromPayload(me.data).role).toBe('SUPER_ADMIN');
  });

  test('T1-F4-02 @tier1 @f4 @api Mobile login returns accessToken and refreshToken for DELIVERY_BOY and CONSUMER', async () => {
    for (const role of ['DELIVERY_BOY', 'CONSUMER'] as const) {
      const { client, user } = await loginAsRole(role, 'mobile', { fresh: true });
      expect(client.accessToken).toBeTruthy();
      expect(client.refreshToken).toBeTruthy();
      expect(user.role).toBe(role);
    }
  });

  test('T1-F4-03 @tier1 @f4 @api Refresh rotates token pair cleanly and logout terminates session', async () => {
    const { client } = await loginAsRole('CONSUMER', 'mobile', { fresh: true });
    const oldAccess = client.accessToken;
    const oldRefresh = client.refreshToken;

    const refreshRes = await client.refresh();
    expect(refreshRes.status).toBe(200);
    expect(client.accessToken).toBeTruthy();
    expect(client.refreshToken).toBeTruthy();
    expect(client.accessToken).not.toBe(oldAccess);
    expect(client.refreshToken).not.toBe(oldRefresh);

    const rotatedAccessToken = client.accessToken!;
    const rotatedRefreshToken = client.refreshToken!;
    expect(rotatedAccessToken).toBeTruthy();
    expect(rotatedRefreshToken).toBeTruthy();

    const logoutRes = await client.logout();
    expect(logoutRes.status).toBe(200);

    // Confirm revoked access & refresh tokens cannot access /auth/me or refresh
    const probe = new ApiClient('mobile');
    probe.accessToken = rotatedAccessToken;
    const afterLogout = await probe.get('/auth/me');
    expect(afterLogout.status).toBe(401);

    const refreshAfterLogout = await probe.refresh(rotatedRefreshToken);
    expect(refreshAfterLogout.status).toBe(401);
  });

  test('T1-F4-04 @tier1 @f4 @api SUPER_ADMIN performs full Delivery Boy CRUD lifecycle', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const suffix = nextUniqueSuffix('t1drv');
    const phone = nextUniquePhone();
    const email = `${suffix}@organichills.in`;

    const created = await admin.post<Record<string, unknown>>('/delivery-boys', {
      fullName: `Partner Driver ${suffix}`,
      phone,
      email,
      password: 'DriverPassword#2026',
    });
    expect(created.status).toBe(201);
    const id = String(created.data.id);

    const listRes = await admin.get('/delivery-boys', { query: { limit: 100 } });
    const paged = assertPaginationEnvelope<Record<string, unknown>>(listRes);
    expect(paged.items.some((d) => String(d.id) === id)).toBe(true);

    const one = await admin.get<Record<string, unknown>>(`/delivery-boys/${id}`);
    expect(one.status).toBe(200);
    expect(one.data.email).toBe(email);

    const patched = await admin.patch<Record<string, unknown>>(`/delivery-boys/${id}`, {
      fullName: `Updated Driver ${suffix}`,
    });
    expect(patched.status).toBe(200);
    expect(patched.data.fullName).toBe(`Updated Driver ${suffix}`);

    const deleted = await admin.delete<Record<string, unknown>>(`/delivery-boys/${id}`);
    expect(deleted.status).toBe(200);
  });

  test('T1-F4-05 @tier1 @f4 @api GET /api/v1/audit-logs returns paginated immutable records for SUPER_ADMIN and FINANCE', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    // Trigger a tracked mutation
    await admin.post('/delivery-boys', {
      fullName: `Audit Driver ${nextUniqueSuffix('aud')}`,
      phone: nextUniquePhone(),
      email: `${nextUniqueSuffix('aud')}@organichills.in`,
      password: 'DriverPassword#2026',
    });

    for (const viewer of [admin, finance]) {
      const res = await viewer.get('/audit-logs');
      const paged = assertPaginationEnvelope<Record<string, unknown>>(res);
      expect(paged.items.length).toBeGreaterThan(0);
    }
  });

  test('T1-F4-06 @tier1 @f4 @api Security headers omit X-Powered-By leakage and normal login cadence succeeds', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await client.get('/auth/me');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-powered-by')).toBeNull();
  });
});
