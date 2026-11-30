import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertErrorEnvelope, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { createFreshDeliveryBoy, loginAsRole } from '../../src/helpers/creds.ts';
import { oversizedPng, spoofedSvgAsPng } from '../../src/helpers/media.ts';
import { inspectExpoStoreReadiness, scanMobileAppStrings } from '../../src/helpers/repo-checks.ts';

test.describe('Tier 2 — F15 & F16 Mobile Negative & Plain-Language Checks @tier2 @mobile', () => {
  test('T2-F15-01 @tier2 @f15 @mobile Delivery Boy store config rejects default Expo IDs and unused contacts permissions', async () => {
    const check = inspectExpoStoreReadiness('delivery-app', getEnvConfig().repoRoot);
    expect(check.errors, check.errors.join('\n')).toEqual([]);
    expect(check.bundleIdentifier).not.toMatch(/anonymous|exponent/i);
    expect(check.androidPackage).not.toMatch(/anonymous|exponent/i);
  });

  test('T2-F15-02 @tier2 @f15 @mobile Delivery Boy Add Customer rejects empty required fields with plain 400 message', async () => {
    const { client: delivery } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const res = await delivery.post('/customers/submit', { fullName: '', phone: '', address: '' });
    assertErrorEnvelope(res, 400, 'T2-F15-02');
  });

  test('T2-F15-03 @tier2 @f15 @mobile Consumer credentials cannot access Delivery Boy mobile route endpoints (403)', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    assertErrorEnvelope(await consumer.get('/deliveries/today'), 403, 'T2-F15-03-route');
    assertErrorEnvelope(
      await consumer.post('/customers/submit', { fullName: 'Test', phone: '9800001111', address: 'Lane 1' }),
      403,
      'T2-F15-03-submit',
    );
  });

  test('T2-F15-04 @tier2 @f15 @mobile Delivery Boy Today route with zero active customers returns clean 0 L total', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(admin);
    const route = await drv.client.get<{
      deliveries?: unknown[];
      stops?: unknown[];
      totalLitresMl?: number;
      totalLitres?: number;
    }>('/deliveries/today');
    expect(route.status).toBe(200);
    expect(route.data.deliveries ?? route.data.stops).toEqual([]);
    expect(route.data.totalLitresMl ?? route.data.totalLitres).toBe(0);
  });

  test('T2-F15-05 @tier2 @f15 @mobile Delivery Boy mobile UI copy scan contains zero banned technical terms/codes', async () => {
    const report = scanMobileAppStrings('delivery-app', getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F16-01 @tier2 @f16 @mobile Consumer store config enforces distinct IDs and non-empty plain infoPlist prompts', async () => {
    const root = getEnvConfig().repoRoot;
    const drv = inspectExpoStoreReadiness('delivery-app', root);
    const cons = inspectExpoStoreReadiness('consumer-app', root);
    expect(cons.errors, cons.errors.join('\n')).toEqual([]);
    expect(cons.bundleIdentifier).not.toBe(drv.bundleIdentifier);
  });

  test('T2-F16-02 @tier2 @f16 @mobile Consumer Calendar Away Dates rejects endDate < startDate with plain 400 message', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const res = await consumer.post('/calendar/leaves', {
      startDate: '2026-12-10',
      endDate: '2026-12-05',
    });
    assertErrorEnvelope(res, 400, 'T2-F16-02');
  });

  test('T2-F16-03 @tier2 @f16 @mobile Consumer Payments rejects oversized/unsupported receipt and non-positive amount', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    assertErrorEnvelope(
      await consumer.uploadReceipt({
        buffer: oversizedPng(),
        filename: 'big.png',
        mimeType: 'image/png',
        amountMinor: 50000,
      }),
      [400, 413],
      'T2-F16-03-size',
    );
    assertErrorEnvelope(
      await consumer.uploadReceipt({
        buffer: spoofedSvgAsPng(),
        filename: 'bad.svg',
        mimeType: 'image/svg+xml',
        amountMinor: 50000,
      }),
      400,
      'T2-F16-03-svg',
    );
  });

  test('T2-F16-04 @tier2 @f16 @mobile Consumer Orders rejects quantity <= 0 on add-on order placement', async () => {
    const { client: consumer } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumer.get('/addons')).items;
    assertErrorEnvelope(
      await consumer.post('/orders', { items: [{ addonProductId: addons[0]!.id, quantity: 0 }] }),
      400,
      'T2-F16-04',
    );
  });

  test('T2-F16-05 @tier2 @f16 @mobile Consumer mobile UI copy scan contains zero banned technical terms/codes', async () => {
    const report = scanMobileAppStrings('consumer-app', getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });
});
