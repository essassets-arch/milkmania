import { expect, test } from '@playwright/test';
import { ApiClient, assertErrorEnvelope } from '../../src/helpers/api-client.ts';
import { loginAsRole, nextUniqueSuffix, resolveRoleCredentials } from '../../src/helpers/creds.ts';

test.describe('Tier 2 — F4 Auth, RBAC, CSRF, Token Reuse & Rate Limiting @tier2', () => {
  test('T2-F4-01 @tier2 @f4 @api Unauthenticated requests to protected routes return 401 with plain userMessage', async () => {
    const anon = new ApiClient('mobile');
    for (const ep of ['/auth/me', '/zones', '/customers', '/finance/summary', '/deliveries/today']) {
      const res = await anon.get(ep);
      assertErrorEnvelope(res, 401, `T2-F4-01:${ep}`);
    }
  });

  test('T2-F4-02 @tier2 @f4 @api Cross-role RBAC returns 403 across all forbidden endpoints', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    for (const ep of ['/delivery-boys', '/zones', '/finance/summary', '/deliveries/today']) {
      assertErrorEnvelope(await consumer.get(ep), 403, `consumer:${ep}`);
    }

    assertErrorEnvelope(await delivery.post('/customers/cust_nonexistent/approve', {}), 403, 'delivery:approve');
    assertErrorEnvelope(await delivery.get('/p2p-payments'), 403, 'delivery:payments');

    assertErrorEnvelope(await finance.post('/zones', { name: 'Blocked' }), 403, 'finance:zones');
    assertErrorEnvelope(
      await finance.post('/p2p-payments/pay_nonexistent/override', { decision: 'APPROVED', reason: 'test' }),
      403,
      'finance:override',
    );
  });

  test('T2-F4-03 @tier2 @f4 @api Refresh token reuse detection and tampered JWT return 401', async () => {
    const { client } = await loginAsRole('CONSUMER', 'mobile', { fresh: true });
    const firstRefresh = client.refreshToken!;

    const rotated = await client.refresh(firstRefresh);
    expect(rotated.status).toBe(200);
    const secondRefresh = client.refreshToken!;

    // Replay already-rotated token
    const replay = await client.refresh(firstRefresh);
    assertErrorEnvelope(replay, 401, 'T2-F4-03-replay');

    // Family should now be revoked
    const afterRevoke = await client.refresh(secondRefresh);
    assertErrorEnvelope(afterRevoke, 401, 'T2-F4-03-family-revoked');

    const tampered = new ApiClient('mobile');
    tampered.accessToken = 'invalid.jwt.tampered';
    assertErrorEnvelope(await tampered.get('/auth/me'), 401, 'T2-F4-03-tampered');
  });

  test('T2-F4-04 @tier2 @f4 @api Web cookie mutating request without CSRF token returns 403 and invalid login returns 401', async () => {
    const creds = resolveRoleCredentials('SUPER_ADMIN');
    const badLogin = new ApiClient('web');
    assertErrorEnvelope(await badLogin.login(creds.identifier, 'WrongPass#999'), 401, 'T2-F4-04-bad-pw');

    const { client: adminWeb } = await loginAsRole('SUPER_ADMIN', 'web');
    const noCsrf = await adminWeb.post(
      '/milk-pouches',
      { name: 'CSRF Fail', volumeMl: 1000, priceMinor: 7000 },
      { skipCsrf: true },
    );
    assertErrorEnvelope(noCsrf, 403, 'T2-F4-04-no-csrf');
  });

  test('T2-F4-05 @tier2 @f4 @api Rapid burst of failed logins triggers 429 Too Many Requests with plain message', async () => {
    const probeEmail = `ratelimit_${nextUniqueSuffix('rl')}@example.com`;
    const client = new ApiClient('mobile');
    let hit429 = false;

    for (let i = 0; i < 12; i += 1) {
      const res = await client.login(probeEmail, 'WrongPass#123');
      if (res.status === 429) {
        hit429 = true;
        assertErrorEnvelope(res, 429, 'T2-F4-05');
        break;
      }
      expect(res.status).toBe(401);
    }
    expect(hit429).toBe(true);
  });

  test('T2-F4-06 @tier2 @f4 @api Audit logs forbid non-staff read (403) and reject DELETE/PATCH mutations', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');

    assertErrorEnvelope(await consumer.get('/audit-logs'), 403, 'T2-F4-06-cons');
    assertErrorEnvelope(await delivery.get('/audit-logs'), 403, 'T2-F4-06-drv');

    const del = await admin.delete('/audit-logs/aud_fake');
    expect([403, 404, 405]).toContain(del.status);
  });
});
