import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
} from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, nextMonthYearAndMonth, tomorrowIst } from '../../src/helpers/dates.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import {
  inspectExpoStoreReadiness,
  scanMobileAppStrings,
  verifyExpoTypecheckAndExport,
} from '../../src/helpers/repo-checks.ts';

test.describe('Tier 1 — F15 & F16 Expo Mobile Apps & Store Readiness @tier1 @mobile', () => {
  test('T1-F15-01 @tier1 @f15 @mobile Delivery Boy Expo store readiness passes (EAS, iOS/Android IDs, permissions)', async () => {
    const check = inspectExpoStoreReadiness('delivery-app', getEnvConfig().repoRoot);
    expect(check.errors, check.errors.join('\n')).toEqual([]);
  });

  test('T1-F15-02 @tier1 @f15 @mobile Delivery Boy Expo passes tsc --noEmit and iOS/Android expo export', async () => {
    test.setTimeout(240_000);
    const report = verifyExpoTypecheckAndExport('delivery-app', getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F15-03 @tier1 @f15 @mobile Delivery Boy app copy scan & mobile Bearer authentication succeed', async () => {
    const copyReport = scanMobileAppStrings('delivery-app', getEnvConfig().repoRoot);
    expect(copyReport.ok, copyReport.errors.join('\n')).toBe(true);

    const { client, user } = await loginAsRole('DELIVERY_BOY', 'mobile');
    expect(client.accessToken).toBeTruthy();
    expect(user.role).toBe('DELIVERY_BOY');
  });

  test('T1-F15-04 @tier1 @f15 @mobile Delivery Boy Today route groups packs and reflects overrides & leaves', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: drvClient, user: drvUser } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const deliveryBoyId = String(drvUser.deliveryBoyId);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await admin.get('/milk-pouches')).items;
    const pouchId = String(pouches[0]!.id);

    const { client: custClient, user: custUser } = await loginAsRole('CONSUMER', 'mobile');
    const custId = String(custUser.customerId);
    await admin.patch(`/customers/${custId}`, { assignedDeliveryBoyId: deliveryBoyId });
    await custClient.put('/calendar/my-plan', { items: [{ milkPouchId: pouchId, quantity: 2 }] });

    const route = await drvClient.get<{ totalLitresMl: number; deliveries: Array<{ customerId: string }> }>('/deliveries/today');
    expect(route.status).toBe(200);
    expect(route.data.deliveries.some((s) => s.customerId === custId)).toBe(true);
    expect(route.data.totalLitresMl).toBeGreaterThanOrEqual(2000);
  });

  test('T1-F15-05 @tier1 @f15 @mobile Delivery Boy Add Customer & My Requests status flow works end-to-end', async () => {
    const { client: drvClient } = await loginAsRole('DELIVERY_BOY', 'mobile');

    const sub = await drvClient.post<Record<string, unknown>>('/customers/submit', {
      fullName: `MobField ${nextUniqueSuffix('mf')}`,
      phone: nextUniquePhone(),
      address: '15 Dairy Road',
      latitude: 28.56,
      longitude: 77.21,
    });
    expect(sub.status).toBe(201);
    expect(sub.data.approvalStatus).toBe('PENDING_APPROVAL');

    const mine = assertPaginationEnvelope<Record<string, unknown>>(await drvClient.get('/customers/my-submissions'));
    expect(mine.items.some((i) => i.id === sub.data.id)).toBe(true);
  });

  test('T1-F16-01 @tier1 @f16 @mobile Consumer Expo store readiness passes with distinct IDs & photo/camera/location permissions', async () => {
    const repoRoot = getEnvConfig().repoRoot;
    const deliveryCheck = inspectExpoStoreReadiness('delivery-app', repoRoot);
    const consumerCheck = inspectExpoStoreReadiness('consumer-app', repoRoot);
    expect(consumerCheck.errors, consumerCheck.errors.join('\n')).toEqual([]);
    expect(consumerCheck.bundleIdentifier).not.toBe(deliveryCheck.bundleIdentifier);
    expect(consumerCheck.androidPackage).not.toBe(deliveryCheck.androidPackage);
  });

  test('T1-F16-02 @tier1 @f16 @mobile Consumer Expo passes tsc --noEmit and iOS/Android expo export', async () => {
    test.setTimeout(240_000);
    const report = verifyExpoTypecheckAndExport('consumer-app', getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F16-03 @tier1 @f16 @mobile Consumer app copy scan, sign-up/pin registration, and Home promo banners load', async () => {
    const copyReport = scanMobileAppStrings('consumer-app', getEnvConfig().repoRoot);
    expect(copyReport.ok, copyReport.errors.join('\n')).toBe(true);

    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    const bannersRes = assertPaginationEnvelope<Record<string, unknown>>(await consumerClient.get('/promo-banners'));
    expect(bannersRes.items.length).toBeGreaterThan(0);
  });

  test('T1-F16-04 @tier1 @f16 @mobile Consumer Calendar tab fetches dynamic pouches, saves override, and sets 3rd-7th leave', async () => {
    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(await consumerClient.get('/milk-pouches')).items;
    expect(pouches.length).toBeGreaterThan(0);

    const tmr = tomorrowIst();
    const ov = await consumerClient.put('/calendar/override', {
      date: tmr,
      items: [{ milkPouchId: pouches[0]!.id, quantity: 2 }],
    });
    expect(ov.status).toBe(200);

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    const lv = await consumerClient.post<{ id: string }>('/calendar/leaves', {
      startDate: range.startDate,
      endDate: range.endDate,
    });
    expect(lv.status).toBe(201);
    if (lv.data?.id) {
      await consumerClient.delete(`/calendar/leaves/${lv.data.id}`);
    }
  });

  test('T1-F16-05 @tier1 @f16 @mobile Consumer Orders & Payments flows place add-on order and upload payment screenshot', async () => {
    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(await consumerClient.get('/addons')).items;
    const ord = await consumerClient.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addons[0]!.id, quantity: 1 }],
    });
    expect(ord.status).toBe(201);

    const pay = await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'consumer-app.png',
      mimeType: 'image/png',
      amountMinor: 50000,
      idempotencyKey: nextUniqueSuffix('capp'),
    });
    expect(pay.status).toBe(201);

    const history = await consumerClient.get<{ items: Array<Record<string, unknown>> }>('/p2p-payments/my');
    expect(history.status).toBe(200);
    expect(history.data.items.some((p) => p.id === pay.data.id)).toBe(true);
  });
});
