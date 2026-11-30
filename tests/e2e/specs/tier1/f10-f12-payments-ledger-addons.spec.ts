import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { loginAsRole, nextUniqueSuffix, provisionTestConsumer } from '../../src/helpers/creds.ts';
import { createValidJpegBuffer, createValidPngBuffer, createValidWebpBuffer } from '../../src/helpers/media.ts';

test.describe('Tier 1 — F10-F12 P2P Payments, Ledger & Add-on Orders @tier1', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });
  test('T1-F10-01 @tier1 @f10 @api CONSUMER uploads valid PNG/JPEG/WEBP receipts returning 201 PENDING_REVIEW', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const formats = [
      { buffer: createValidPngBuffer(), filename: 'upi.png', mimeType: 'image/png' },
      { buffer: createValidJpegBuffer(), filename: 'upi.jpg', mimeType: 'image/jpeg' },
      { buffer: createValidWebpBuffer(), filename: 'upi.webp', mimeType: 'image/webp' },
    ];

    for (const fmt of formats) {
      const res = await consumer.uploadReceipt({
        ...fmt,
        amountMinor: 50000,
        referenceNote: `UPI Ref ${nextUniqueSuffix('upi')}`,
        idempotencyKey: nextUniqueSuffix('idem'),
      });
      expect(res.status).toBe(201);
      expect(res.data.status).toBe('PENDING_REVIEW');
    }
  });

  test('T1-F10-02 @tier1 @f10 @api Consumer, Finance, and Super Admin retrieve authenticated receipt screenshot stream', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'stream-test.png',
      mimeType: 'image/png',
      amountMinor: 75000,
      idempotencyKey: nextUniqueSuffix('stream'),
    });
    const payId = String(up.data.id);

    for (const viewer of [consumer, finance, admin]) {
      const imgRes = await viewer.get<Buffer>(`/p2p-payments/${payId}/screenshot`, { rawBinary: true });
      expect(imgRes.status).toBe(200);
      expect(imgRes.headers.get('content-type')).toMatch(/^image\/(png|jpeg|webp)/);
      expect(imgRes.rawBuffer?.length).toBeGreaterThan(20);
    }
  });

  test('T1-F10-03 @tier1 @f10 @api FINANCE approves PENDING_REVIEW payment crediting consumer balance', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'approve.png',
      mimeType: 'image/png',
      amountMinor: 100000,
      idempotencyKey: nextUniqueSuffix('app'),
    });
    const payId = String(up.data.id);

    const app = await finance.post<Record<string, unknown>>(`/p2p-payments/${payId}/approve`);
    expect(app.status).toBe(200);
    expect(app.data.status).toBe('APPROVED');

    const after = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(after.data.balanceSummary.balanceMinor).toBe(prevBalance + 100000);
  });

  test('T1-F10-04 @tier1 @f10 @api FINANCE rejects payment with plain reason without crediting balance', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'reject.png',
      mimeType: 'image/png',
      amountMinor: 85000,
      idempotencyKey: nextUniqueSuffix('rej'),
    });
    const payId = String(up.data.id);

    const rej = await finance.post<Record<string, unknown>>(`/p2p-payments/${payId}/reject`, {
      reason: 'Screenshot date is cut off.',
    });
    expect(rej.status).toBe(200);
    expect(rej.data.status).toBe('REJECTED');

    const my = await consumer.get<{ items: Array<Record<string, unknown>>; balanceSummary: { balanceMinor: number } }>(
      '/p2p-payments/my',
    );
    const found = my.data.items.find((p) => p.id === payId);
    expect(found?.reviewReason).toBe('Screenshot date is cut off.');
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance);
  });

  test('T1-F10-05 @tier1 @f10 @api SUPER_ADMIN overrides Finance-rejected payment to APPROVED crediting balance and audit log', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'ovr-app.png',
      mimeType: 'image/png',
      amountMinor: 120000,
      idempotencyKey: nextUniqueSuffix('oa'),
    });
    const payId = String(up.data.id);

    await finance.post(`/p2p-payments/${payId}/reject`, { reason: 'Unclear reference' });

    const ovr = await admin.post<Record<string, unknown>>(`/p2p-payments/${payId}/override`, {
      decision: 'APPROVED',
      reason: 'Confirmed on bank statement',
    });
    expect(ovr.status).toBe(200);
    expect(ovr.data.status).toBe('APPROVED');

    const my = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance + 120000);

    const logs = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/audit-logs', { query: { limit: 100 } }),
    );
    expect(logs.items.some((l) => l.entityId === payId || l.targetId === payId)).toBe(true);
  });

  test('T1-F10-06 @tier1 @f10 @api SUPER_ADMIN overrides Finance-approved payment to REJECTED reversing ledger credit', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const { client: finance } = await loginAsRole('FINANCE', 'web');

    const before = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumer.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'ovr-rej.png',
      mimeType: 'image/png',
      amountMinor: 90000,
      idempotencyKey: nextUniqueSuffix('or'),
    });
    const payId = String(up.data.id);

    await finance.post(`/p2p-payments/${payId}/approve`);
    const mid = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(mid.data.balanceSummary.balanceMinor).toBe(prevBalance + 90000);

    const ovr = await admin.post<Record<string, unknown>>(`/p2p-payments/${payId}/override`, {
      decision: 'REJECTED',
      reason: 'Cheque bounced on clearing',
    });
    expect(ovr.status).toBe(200);
    expect(ovr.data.status).toBe('REJECTED');

    const after = await consumer.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(after.data.balanceSummary.balanceMinor).toBe(prevBalance);
  });

  test('T1-F11-01 @tier1 @f11 @api FINANCE calls GET /finance/summary receiving integer-paise totals', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const res = await finance.get<Record<string, unknown>>('/finance/summary');
    expect(res.status).toBe(200);
    expect(Number.isInteger(res.data.milkBillingMinor)).toBe(true);
    expect(Number.isInteger(res.data.addonOrdersRevenueMinor)).toBe(true);
    expect(Number.isInteger(res.data.p2pApprovedTotalMinor)).toBe(true);
    expect(Number.isInteger(res.data.supplyCostMinor)).toBe(true);
    expect(Number.isInteger(res.data.totalReceivablesMinor)).toBe(true);
  });

  test('T1-F11-02 @tier1 @f11 @api FINANCE /finance/billing sums active days while excluding leave days', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const reg = await provisionTestConsumer({ adminClient: admin });
    const custId = String(reg.customer.id);

    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await admin.get('/milk-pouches', { query: { activeOnly: true, limit: 100 } }),
    ).items;
    const pouch = pouches.find((p) => p.isActive !== false) ?? pouches[0]!;
    const pouchId = String(pouch.id);
    const price = Number(pouch.priceMinor);

    await reg.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouchId, quantity: 1 }] });
    const leaveDay = '2027-01-05';
    await reg.client.post('/calendar/leaves', { startDate: leaveDay, endDate: leaveDay });
    await reg.client.put('/calendar/override', { date: '2027-01-02', items: [{ milkPouchId: pouchId, quantity: 1 }] });
    await reg.client.put('/calendar/override', { date: leaveDay, items: [{ milkPouchId: pouchId, quantity: 2 }] });

    const res = await finance.get('/finance/billing', { query: { fromDate: '2027-01-02', toDate: '2027-01-05', limit: 100 } });
    const paged = assertPaginationEnvelope<Record<string, unknown>>(res);
    const row = paged.items.find((r) => r.customerId === custId);
    // 2027-01-02, 03, 04 are active (3 * price); 2027-01-05 is on leave (excluded)
    expect(row?.leaveDaysExcluded).toBe(1);
    expect(row?.milkAmountMinor).toBe(3 * price);
  });

  test('T1-F11-03 @tier1 @f11 @api FINANCE /finance/accounts returns paginated customer balances matching credits - debits', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const res = await finance.get('/finance/accounts');
    const paged = assertPaginationEnvelope<Record<string, unknown>>(res);
    expect(paged.items.length).toBeGreaterThan(0);
    for (const acc of paged.items) {
      const balanceMinor = Number(acc.balanceMinor);
      expect(Number(acc.totalCreditsMinor) - Number(acc.totalDebitsMinor)).toBe(balanceMinor);
      if (balanceMinor < 0) {
        expect(Number(acc.amountDueMinor)).toBe(-balanceMinor);
        expect(Number(acc.advanceCreditMinor)).toBe(0);
      } else {
        expect(Number(acc.amountDueMinor)).toBe(0);
        expect(Number(acc.advanceCreditMinor)).toBe(balanceMinor);
      }
    }
  });

  test('T1-F11-04 @tier1 @f11 @api FINANCE /finance/ledger returns paginated double-entry debits and credits', async () => {
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const res = await finance.get('/finance/ledger');
    const paged = assertPaginationEnvelope<Record<string, unknown>>(res);
    for (const entry of paged.items) {
      expect(['DEBIT', 'CREDIT']).toContain(entry.direction ?? entry.type);
      expect(Number.isInteger(entry.amountMinor)).toBe(true);
    }
  });

  test('T1-F11-05 @tier1 @f11 @api SUPER_ADMIN reads all /finance/* endpoints identically to FINANCE', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    for (const ep of ['/finance/summary', '/finance/billing', '/finance/accounts', '/finance/ledger']) {
      const res = await admin.get(ep);
      expect(res.status).toBe(200);
    }
  });

  test('T1-F12-01 @tier1 @f12 @api SUPER_ADMIN performs CRUD on extra products and promotional banners', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const suffix = nextUniqueSuffix('ghee');

    const addon = await admin.post<Record<string, unknown>>('/addons', {
      name: `Desi Ghee ${suffix}`,
      unitLabel: '500 ml Jar',
      description: 'Farm fresh A2 ghee',
      priceMinor: 95000,
      stockQty: 25,
    });
    expect(addon.status).toBe(201);
    const addonId = String(addon.data.id);

    const patchedAddon = await admin.patch<Record<string, unknown>>(`/addons/${addonId}`, { priceMinor: 99000 });
    expect(patchedAddon.status).toBe(200);
    expect(patchedAddon.data.priceMinor).toBe(99000);

    const banner = await admin.post<Record<string, unknown>>('/promo-banners', {
      title: `Fresh Ghee Offer ${suffix}`,
      subtitle: 'Limited harvest batch',
      imageUrl: 'https://cdn.organichills.local/ghee.png',
    });
    expect(banner.status).toBe(201);
    const bannerId = String(banner.data.id);

    expect((await admin.delete(`/promo-banners/${bannerId}`)).status).toBe(200);
    expect((await admin.delete(`/addons/${addonId}`)).status).toBe(200);
  });

  test('T1-F12-02 @tier1 @f12 @api CONSUMER retrieves active promo banners and add-on products', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const banners = assertPaginationEnvelope(await consumer.get('/promo-banners'));
    const addons = assertPaginationEnvelope(await consumer.get('/addons'));
    expect(banners.items.length).toBeGreaterThan(0);
    expect(addons.items.length).toBeGreaterThan(0);
  });

  test('T1-F12-03 @tier1 @f12 @api CONSUMER places add-on order returning 201 PLACED with computed integer total', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;
    const item = addons[0]!;
    const unitPrice = Number(item.priceMinor);

    const ord = await consumer.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: item.id, quantity: 2 }],
      deliveryNote: 'Leave near gate',
    });
    expect(ord.status).toBe(201);
    expect(ord.data.status).toBe('PLACED');
    expect(ord.data.totalAmountMinor).toBe(unitPrice * 2);
  });

  test('T1-F12-04 @tier1 @f12 @api SUPER_ADMIN progresses order status PLACED -> CONFIRMED -> OUT_FOR_DELIVERY -> DELIVERED', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;

    const ord = await consumer.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    const orderId = String(ord.data.id);

    for (const nextStatus of ['CONFIRMED', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      const upd = await admin.patch<Record<string, unknown>>(`/orders/${orderId}/status`, { status: nextStatus });
      expect(upd.status).toBe(200);
      expect(upd.data.status).toBe(nextStatus);
    }
  });

  test('T1-F12-05 @tier1 @f12 @api CONSUMER tracks order status via /orders/my while FINANCE and ADMIN view /orders', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;

    const ord = await consumer.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    const orderId = String(ord.data.id);

    await admin.patch(`/orders/${orderId}/status`, { status: 'CONFIRMED' });

    const my = await consumer.get<{ items: Array<Record<string, unknown>> }>('/orders/my');
    expect(my.status).toBe(200);
    expect(my.data.items.find((o) => o.id === orderId)?.status).toBe('CONFIRMED');

    for (const staff of [admin, finance]) {
      const all = assertPaginationEnvelope<Record<string, unknown>>(
        await staff.get('/orders', { query: { limit: 100 } }),
      );
      expect(all.items.some((o) => o.id === orderId)).toBe(true);
    }
  });
});
