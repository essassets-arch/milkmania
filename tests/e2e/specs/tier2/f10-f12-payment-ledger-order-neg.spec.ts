import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertErrorEnvelope, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { loginAsRole, nextUniqueSuffix, registerFreshConsumer } from '../../src/helpers/creds.ts';
import {
  corruptPng,
  createValidPngBuffer,
  oversizedPng,
  spoofedExeAsPng,
  spoofedSvgAsPng,
} from '../../src/helpers/media.ts';

let sharedAltConsumer: Awaited<ReturnType<typeof registerFreshConsumer>> | null = null;
async function getAltConsumer() {
  if (!sharedAltConsumer) {
    sharedAltConsumer = await registerFreshConsumer();
  }
  return sharedAltConsumer;
}

test.describe('Tier 2 — F10-F12 Payment, Ledger & Order Negative Checks @tier2', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T2-F10-01 @tier2 @f10 @api Oversized screenshot upload (> 5 MB) is rejected with 400/413 and plain userMessage', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const res = await consumer.uploadReceipt({
      buffer: oversizedPng(),
      filename: 'too-big.png',
      mimeType: 'image/png',
      amountMinor: 50000,
    });
    assertErrorEnvelope(res, [400, 413], 'T2-F10-01');
  });

  test('T2-F10-02 @tier2 @f10 @api Spoofed EXE, XSS SVG, and corrupt PNG uploads are rejected with 400', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    for (const [label, buf] of [
      ['exe', spoofedExeAsPng()],
      ['svg', spoofedSvgAsPng()],
      ['corrupt', corruptPng()],
    ] as const) {
      const res = await consumer.uploadReceipt({
        buffer: buf,
        filename: `bad-${label}.png`,
        mimeType: 'image/png',
        amountMinor: 50000,
      });
      assertErrorEnvelope(res, 400, `T2-F10-02:${label}`);
    }
  });

  test('T2-F10-03 @tier2 @f10 @api Zero/negative amountMinor or missing screenshot file returns 400', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    assertErrorEnvelope(
      await consumer.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'zero.png',
        mimeType: 'image/png',
        amountMinor: 0,
      }),
      400,
      'T2-F10-03-zero',
    );
    assertErrorEnvelope(
      await consumer.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'missing.png',
        mimeType: 'image/png',
        amountMinor: 50000,
        omitFile: true,
      }),
      400,
      'T2-F10-03-omit',
    );
  });

  test('T2-F10-04 @tier2 @f10 @api Duplicate Finance approval/rejection returns 409 Conflict without double-credit', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'dup-app.png',
      mimeType: 'image/png',
      amountMinor: 40000,
      idempotencyKey: nextUniqueSuffix('t2-dup-app'),
    });
    const payId = String(up.data.id);

    expect((await finance.post(`/p2p-payments/${payId}/approve`)).status).toBe(200);
    assertErrorEnvelope(await finance.post(`/p2p-payments/${payId}/approve`), 409, 'T2-F10-04-app');
    assertErrorEnvelope(
      await finance.post(`/p2p-payments/${payId}/reject`, { reason: 'Late reject' }),
      409,
      'T2-F10-04-rej',
    );

    const my = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance + 40000);
  });

  test('T2-F10-05 @tier2 @f10 @api Concurrent Finance approvals allow at most one 200 and reject rest with 409', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: fin1 } = await loginAsRole('FINANCE', 'web');
    const { client: fin2 } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'race.png',
      mimeType: 'image/png',
      amountMinor: 55000,
      idempotencyKey: nextUniqueSuffix('t2-race'),
    });
    const payId = String(up.data.id);

    const [r1, r2] = await Promise.all([
      fin1.post(`/p2p-payments/${payId}/approve`),
      fin2.post(`/p2p-payments/${payId}/approve`),
    ]);
    const statuses = [r1.status, r2.status].sort();
    expect(statuses).toEqual([200, 409]);

    const my = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance + 55000);
  });

  test('T2-F10-06 @tier2 @f10 @api Payment screenshot IDOR returns 403 and Admin override without reason returns 400', async () => {
    const { client: consAClient } = await loginAsRole('CONSUMER', 'mobile');
    const consB = await getAltConsumer();
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');

    const up = await consAClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'idor.png',
      mimeType: 'image/png',
      amountMinor: 30000,
      idempotencyKey: nextUniqueSuffix('t2-idor'),
    });
    const payId = String(up.data.id);

    const idor = await consB.client.get(`/p2p-payments/${payId}/screenshot`);
    assertErrorEnvelope(idor, 403, 'T2-F10-06-idor');

    assertErrorEnvelope(
      await admin.post(`/p2p-payments/${payId}/override`, { decision: 'APPROVED', reason: '' }),
      400,
      'T2-F10-06-no-reason',
    );
    assertErrorEnvelope(
      await admin.post(`/p2p-payments/${payId}/override`, { decision: 'INVALID_STATE', reason: 'test' }),
      400,
      'T2-F10-06-bad-decision',
    );
  });

  test('T2-F11-01 @tier2 @f11 @api CONSUMER and DELIVERY_BOY receive 403 on all /finance/* endpoints', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');

    for (const actor of [consumer, delivery]) {
      for (const ep of ['/finance/summary', '/finance/billing', '/finance/accounts', '/finance/ledger']) {
        assertErrorEnvelope(await actor.get(ep), 403, `T2-F11-01:${ep}`);
      }
    }
  });

  test('T2-F11-02 @tier2 @f11 @api Finance billing rejects inverted fromDate > toDate or malformed dates with 400', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    assertErrorEnvelope(
      await finance.get('/finance/billing', { query: { fromDate: '2026-12-10', toDate: '2026-12-01' } }),
      400,
      'T2-F11-02-inverted',
    );
    assertErrorEnvelope(
      await finance.get('/finance/billing', { query: { fromDate: 'not-a-date' } }),
      400,
      'T2-F11-02-bad-date',
    );
  });

  test('T2-F11-03 @tier2 @f11 @api Cancelled add-on orders and rejected payments are excluded from customer dues', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const reg = await getAltConsumer();
    const custId = String(reg.customer.id);
    await reg.client.put('/calendar/my-plan', { items: [] });

    const addons = assertPaginationEnvelope<Record<string, unknown>>(await reg.client.get('/addons')).items;
    const ord = await reg.client.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    expect(ord.status).toBe(201);
    const cancelRes = await admin.patch(`/orders/${String(ord.data.id)}/status`, { status: 'CANCELLED' });
    expect(cancelRes.status).toBe(200);

    const pay = await reg.client.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'rej-excl.png',
      mimeType: 'image/png',
      amountMinor: 50000,
      idempotencyKey: nextUniqueSuffix('t2-rej-excl'),
    });
    expect(pay.status).toBe(201);
    const rejRes = await finance.post(`/p2p-payments/${String(pay.data.id)}/reject`, { reason: 'Invalid receipt' });
    expect(rejRes.status).toBe(200);

    const accounts = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/accounts', { query: { limit: 100 } }),
    );
    const acc = accounts.items.find((a) => a.customerId === custId);
    expect(acc).toBeTruthy();
    expect(acc?.balanceMinor).toBe(0);
    expect(acc?.amountDueMinor).toBe(0);
    expect(acc?.advanceCreditMinor).toBe(0);
  });

  test('T2-F11-04 @tier2 @f11 @api Ledger pagination handles extreme page=999999 cleanly without 500', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const res = await finance.get('/finance/ledger', { query: { page: 999999, limit: 25 } });
    const paged = assertPaginationEnvelope(res);
    expect(paged.items).toEqual([]);
  });

  test('T2-F11-05 @tier2 @f11 @api Duplicate Idempotency-Key on /p2p-payments returns existing payment without duplicate credit', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const key = nextUniqueSuffix('idem-dup');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const first = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'idem1.png',
      mimeType: 'image/png',
      amountMinor: 65000,
      idempotencyKey: key,
    });
    const second = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'idem2.png',
      mimeType: 'image/png',
      amountMinor: 65000,
      idempotencyKey: key,
    });
    expect(first.status).toBe(201);
    expect(second.data.id).toBe(first.data.id);

    await finance.post(`/p2p-payments/${String(first.data.id)}/approve`);
    const my = await consumer.get<{
      items: Array<Record<string, unknown>>;
      balanceSummary: { balanceMinor: number };
    }>('/p2p-payments/my');
    expect(my.data.items.filter((p) => p.id === first.data.id)).toHaveLength(1);
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance + 65000);
  });

  test('T2-F12-01 @tier2 @f12 @api Orders reject empty items, quantity <= 0, or nonexistent addonProductId', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;

    assertErrorEnvelope(await consumer.post('/orders', { items: [] }), 400, 'T2-F12-01-empty');
    assertErrorEnvelope(
      await consumer.post('/orders', { items: [{ addonProductId: addons[0]!.id, quantity: 0 }] }),
      400,
      'T2-F12-01-qty0',
    );
    assertErrorEnvelope(
      await consumer.post('/orders', { items: [{ addonProductId: 'addon_nonexistent', quantity: 1 }] }),
      [400, 404],
      'T2-F12-01-missing',
    );
  });

  test('T2-F12-02 @tier2 @f12 @api Orders reject or ignore client-tampered priceMinor/totalMinor and calculate authoritative total', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;
    const item = addons[0]!;
    const expectedTotal = Number(item.priceMinor) * 2;

    const ord = await consumer.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: item.id, quantity: 2, priceMinor: 1 }],
      totalMinor: 1,
    });
    expect([201, 400]).toContain(ord.status);
    if (ord.status === 400) {
      assertErrorEnvelope(ord, 400, 'T2-F12-02-tampered');
      const validOrd = await consumer.post<Record<string, unknown>>('/orders', {
        items: [{ addonProductId: item.id, quantity: 2 }],
      });
      expect(validOrd.status).toBe(201);
      expect(validOrd.data.totalAmountMinor ?? validOrd.data.totalMinor).toBe(expectedTotal);
    } else {
      expect(ord.data.totalAmountMinor ?? ord.data.totalMinor).toBe(expectedTotal);
    }
  });

  test('T2-F12-03 @tier2 @f12 @api Invalid order status transition (DELIVERED -> PLACED) returns 400/409', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;

    const ord = await consumer.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    const orderId = String(ord.data.id);
    await admin.patch(`/orders/${orderId}/status`, { status: 'CONFIRMED' });
    await admin.patch(`/orders/${orderId}/status`, { status: 'OUT_FOR_DELIVERY' });
    await admin.patch(`/orders/${orderId}/status`, { status: 'DELIVERED' });

    assertErrorEnvelope(
      await admin.patch(`/orders/${orderId}/status`, { status: 'PLACED' }),
      [400, 409],
      'T2-F12-03',
    );
  });

  test('T2-F12-04 @tier2 @f12 @api Negative addon priceMinor or empty promo banner title returns 400', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    assertErrorEnvelope(
      await admin.post('/addons', { name: 'Bad Ghee', unitLabel: '500 ml Jar', priceMinor: -100 }),
      400,
      'T2-F12-04-addon',
    );
    assertErrorEnvelope(
      await admin.post('/promo-banners', { title: '', imageUrl: 'not-a-url' }),
      400,
      'T2-F12-04-banner',
    );
  });

  test('T2-F12-05 @tier2 @f12 @api Order IDOR: CONSUMER B cannot inspect CONSUMER A order or update order status', async () => {
    const { client: consAClient } = await loginAsRole('CONSUMER', 'mobile');
    const consB = await getAltConsumer();
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consAClient.get('/addons')).items;

    const ord = await consAClient.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    const orderId = String(ord.data.id);

    assertErrorEnvelope(await consB.client.get(`/orders/${orderId}`), [403, 404], 'T2-F12-05-view');
    assertErrorEnvelope(
      await consB.client.patch(`/orders/${orderId}/status`, { status: 'CONFIRMED' }),
      403,
      'T2-F12-05-status',
    );
  });
});
