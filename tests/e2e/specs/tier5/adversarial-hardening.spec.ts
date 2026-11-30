import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import {
  ApiClient,
  assertErrorEnvelope,
  assertPaginationEnvelope,
} from '../../src/helpers/api-client.ts';
import {
  loginAsRole,
  nextUniqueSuffix,
  provisionTestConsumer,
} from '../../src/helpers/creds.ts';
import { addDaysToDateString, todayIst } from '../../src/helpers/dates.ts';
import { corruptJpeg, corruptPng } from '../../src/helpers/media.ts';

test.describe('Tier 5 — Adversarial Coverage Hardening @tier5', () => {
  test('T5-01 @tier5 @f7 @f8 @f11 @api Future & backdated effectiveFromDate preserve today IST active price across catalog, plan & historical billing', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const cons = await provisionTestConsumer({
      fullName: `T5 Price ${nextUniqueSuffix('p5')}`,
      adminClient: admin,
    });
    const custId = String(cons.customer.id);
    const today = todayIst();
    const futureDate = addDaysToDateString(today, 30);

    const createRes = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `T5 Effective Pouch ${nextUniqueSuffix('ep')}`,
      volumeMl: 1000,
      priceMinor: 7000,
      effectiveFromDate: '2026-01-01',
    });
    expect(createRes.status).toBe(201);
    const pouchId = String(createRes.data.id);

    try {
      const planSet = await cons.client.put('/calendar/my-plan', {
        items: [{ milkPouchId: pouchId, quantity: 1 }],
      });
      expect(planSet.status).toBe(200);

      // Schedule future price hike -> active today price MUST remain 7000
      const futurePatch = await admin.patch<Record<string, unknown>>(
        `/milk-pouches/${pouchId}`,
        { priceMinor: 9500, effectiveFromDate: futureDate },
      );
      expect(futurePatch.status).toBe(200);
      expect(futurePatch.data.priceMinor).toBe(7000);

      const getOneFuture = await admin.get<Record<string, unknown>>(
        `/milk-pouches/${pouchId}`,
      );
      expect(getOneFuture.status).toBe(200);
      expect(getOneFuture.data.priceMinor).toBe(7000);

      const listFuture = assertPaginationEnvelope<Record<string, unknown>>(
        await cons.client.get('/milk-pouches', { query: { limit: 100 } }),
      );
      expect(listFuture.items.find((p) => p.id === pouchId)?.priceMinor).toBe(7000);

      const myPlanFuture = await cons.client.get<{
        items: Array<{ milkPouchId: string; priceMinor?: number }>;
      }>('/calendar/my-plan');
      expect(myPlanFuture.status).toBe(200);
      expect(
        myPlanFuture.data.items.find((i) => i.milkPouchId === pouchId)?.priceMinor,
      ).toBe(7000);

      // Update active price from 2026-11-01 -> 7500, then backdate 2026-06-01 -> 6000
      const activePatch = await admin.patch<Record<string, unknown>>(
        `/milk-pouches/${pouchId}`,
        { priceMinor: 7500, effectiveFromDate: '2026-11-01' },
      );
      expect(activePatch.status).toBe(200);
      expect(activePatch.data.priceMinor).toBe(7500);

      const backdatedPatch = await admin.patch<Record<string, unknown>>(
        `/milk-pouches/${pouchId}`,
        { priceMinor: 6000, effectiveFromDate: '2026-06-01' },
      );
      expect(backdatedPatch.status).toBe(200);
      expect(backdatedPatch.data.priceMinor).toBe(7500);

      const myPlanAfterBackdate = await cons.client.get<{
        items: Array<{ milkPouchId: string; priceMinor?: number }>;
      }>('/calendar/my-plan');
      expect(myPlanAfterBackdate.status).toBe(200);
      expect(
        myPlanAfterBackdate.data.items.find((i) => i.milkPouchId === pouchId)?.priceMinor,
      ).toBe(7500);

      const billJune = assertPaginationEnvelope<Record<string, unknown>>(
        await finance.get('/finance/billing', {
          query: {
            fromDate: '2026-06-15',
            toDate: '2026-06-15',
            customerId: custId,
            limit: 100,
          },
        }),
      );
      const custJune = billJune.items.find((b) => b.customerId === custId);
      expect(custJune?.milkAmountMinor ?? custJune?.milkBilledMinor).toBe(6000);
    } finally {
      await cons.client.put('/calendar/my-plan', { items: [] });
      await admin.delete(`/milk-pouches/${pouchId}`);
    }
  });

  test('T5-02 @tier5 @f4 @api Audit logs support same-day IST YYYY-MM-DD filter and reject inverted date ranges with 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const today = todayIst();

    // Trigger a fresh auditable action today
    const pouchRes = await admin.post<Record<string, unknown>>('/milk-pouches', {
      name: `T5 Audit Pouch ${nextUniqueSuffix('aud')}`,
      volumeMl: 500,
      priceMinor: 4000,
    });
    expect(pouchRes.status).toBe(201);
    const createdId = String(pouchRes.data.id);

    try {
      const sameDay = await admin.get('/audit-logs', {
        query: { fromDate: today, toDate: today, limit: 25 },
      });
      const paged = assertPaginationEnvelope<Record<string, unknown>>(sameDay);
      expect(paged.meta.total).toBeGreaterThanOrEqual(1);
      expect(paged.items.length).toBeGreaterThanOrEqual(1);

      const inverted = await admin.get('/audit-logs', {
        query: { fromDate: '2026-12-10', toDate: '2026-12-01' },
      });
      assertErrorEnvelope(inverted, 400, 'T5-02-inverted');
    } finally {
      await admin.delete(`/milk-pouches/${createdId}`);
    }
  });

  test('T5-03 @tier5 @f7 @api Extreme pagination page=1e20 returns 400 VALIDATION_ERROR instead of 500', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await admin.get('/milk-pouches', {
      query: { page: '1e20', limit: 25 },
    });
    assertErrorEnvelope(res, 400, 'T5-03-page-overflow');
  });

  test('T5-04 @tier5 @f4 @api Rotating X-Forwarded-For headers do not bypass login rate limiting (429)', async () => {
    const probeEmail = `xff_spoof_${nextUniqueSuffix('xff')}@example.com`;
    const client = new ApiClient('mobile');
    let hit429 = false;

    for (let i = 1; i <= 10; i += 1) {
      const res = await client.post(
        '/auth/login',
        {
          identifier: probeEmail,
          password: 'WrongPassword#999',
          clientType: 'mobile',
        },
        {
          skipAuth: true,
          skipCsrf: true,
          headers: {
            'X-Forwarded-For': `203.0.113.${i}`,
          },
        },
      );
      if (res.status === 429) {
        hit429 = true;
        assertErrorEnvelope(res, 429, 'T5-04-xff');
        break;
      }
      expect(res.status).toBe(401);
    }

    expect(hit429).toBe(true);
  });

  test('T5-05 @tier5 @f10 @api Corrupt JPEG and corrupt PNG magic-byte receipt uploads are rejected with 400', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');

    const badJpg = await consumer.uploadReceipt({
      buffer: corruptJpeg(),
      filename: 'corrupt-receipt.jpg',
      mimeType: 'image/jpeg',
      amountMinor: 50000,
    });
    assertErrorEnvelope(badJpg, 400, 'T5-05-corrupt-jpeg');

    const badPng = await consumer.uploadReceipt({
      buffer: corruptPng(),
      filename: 'corrupt-receipt.png',
      mimeType: 'image/png',
      amountMinor: 50000,
    });
    assertErrorEnvelope(badPng, 400, 'T5-05-corrupt-png');
  });

  test('T5-06 @tier5 @f12 @api Multi-item POST /orders rolls back stock and balance atomically when second item lacks stock', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const cons = await provisionTestConsumer({
      fullName: `T5 Atomic Order ${nextUniqueSuffix('ao')}`,
      adminClient: admin,
    });
    await cons.client.put('/calendar/my-plan', { items: [] });

    const suffix = nextUniqueSuffix('stk');
    const itemARes = await admin.post<Record<string, unknown>>('/addons', {
      name: `T5 Stock A ${suffix}`,
      unitLabel: '250g Jar',
      priceMinor: 25000,
      stockQty: 5,
      isActive: true,
    });
    const itemBRes = await admin.post<Record<string, unknown>>('/addons', {
      name: `T5 Stock B ${suffix}`,
      unitLabel: '500g Jar',
      priceMinor: 40000,
      stockQty: 1,
      isActive: true,
    });
    expect(itemARes.status).toBe(201);
    expect(itemBRes.status).toBe(201);
    const itemAId = String(itemARes.data.id);
    const itemBId = String(itemBRes.data.id);

    try {
      const beforePay = await cons.client.get<{
        balanceSummary: { balanceMinor: number };
      }>('/p2p-payments/my');
      const balanceBefore = beforePay.data.balanceSummary.balanceMinor;

      const orderRes = await cons.client.post('/orders', {
        items: [
          { addonProductId: itemAId, quantity: 2 },
          { addonProductId: itemBId, quantity: 3 },
        ],
      });
      assertErrorEnvelope(orderRes, 409, 'T5-06-atomic-rollback');

      const getA = await admin.get<Record<string, unknown>>(`/addons/${itemAId}`);
      const getB = await admin.get<Record<string, unknown>>(`/addons/${itemBId}`);
      expect(getA.status).toBe(200);
      expect(getB.status).toBe(200);
      expect(getA.data.stockQty).toBe(5);
      expect(getB.data.stockQty).toBe(1);

      const afterPay = await cons.client.get<{
        balanceSummary: { balanceMinor: number };
      }>('/p2p-payments/my');
      expect(afterPay.data.balanceSummary.balanceMinor).toBe(balanceBefore);
    } finally {
      await admin.delete(`/addons/${itemAId}`);
      await admin.delete(`/addons/${itemBId}`);
    }
  });

  test('T5-07 @tier5 @static @infra Production Dockerfile.web & docker-compose.prod.yml satisfy standalone HOSTNAME, build-arg & Redis auth checks', async () => {
    const { repoRoot } = getEnvConfig();
    const dockerfilePath = join(repoRoot, 'infra', 'Dockerfile.web');
    const prodComposePath = join(repoRoot, 'infra', 'docker-compose.prod.yml');

    expect(existsSync(dockerfilePath)).toBe(true);
    expect(existsSync(prodComposePath)).toBe(true);

    const dockerfile = readFileSync(dockerfilePath, 'utf8');
    const buildIdx = dockerfile.indexOf('pnpm --filter');
    const apiArgIdx = dockerfile.indexOf('ARG NEXT_PUBLIC_API_URL');
    const tileArgIdx = dockerfile.indexOf('ARG NEXT_PUBLIC_MAP_TILE_URL');
    const apiEnvIdx = dockerfile.indexOf('ENV NEXT_PUBLIC_API_URL');
    expect(buildIdx).toBeGreaterThan(-1);
    expect(apiArgIdx).toBeGreaterThan(-1);
    expect(tileArgIdx).toBeGreaterThan(-1);
    expect(apiEnvIdx).toBeGreaterThan(-1);
    expect(apiArgIdx).toBeLessThan(buildIdx);
    expect(apiEnvIdx).toBeLessThan(buildIdx);
    expect(dockerfile).toMatch(/ENV\s+HOSTNAME=0\.0\.0\.0/);

    const prodYml = readFileSync(prodComposePath, 'utf8');
    expect(prodYml).toContain('--requirepass');
    expect(prodYml).toContain('REDIS_URL:');
    expect(prodYml).toContain('admin-web:');
    expect(prodYml).toContain('finance-web:');
    expect(prodYml).toContain('depends_on:');
    expect(prodYml).toContain('healthcheck:');
  });
});
