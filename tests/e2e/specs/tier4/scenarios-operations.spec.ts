import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { POINT_INSIDE_ALPHA } from '../../src/fixtures/polygons.ts';
import { ApiClient, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  provisionTestConsumer,
} from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, nextMonthYearAndMonth, tomorrowIst } from '../../src/helpers/dates.ts';
import { findInteriorPointInGeoJsonPolygon, type GeoJsonPolygon } from '../../src/helpers/geo.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import {
  attachPageTelemetry,
  drawZonePolygon,
  loginAdminInBrowser,
  loginFinanceInBrowser,
} from '../../src/helpers/web-utils.ts';

test.describe('Tier 4 — Real-World Dairy Scenarios (T4-01..T4-04) @tier4', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T4-01 @tier4 @f2 @f4 @f5 @f6 @f8 @f9 @f13 @api @web-admin Dawn Zone Setup, Consumer Onboarding & First Morning Route', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const anon = new ApiClient('mobile');
    const ready = await anon.get('/health/ready', { skipAuth: true });
    expect(ready.status).toBe(200);
    expect(JSON.stringify(ready.data).toLowerCase()).toContain('ready');

    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(adminApi, { fullName: `Ramesh ${nextUniqueSuffix('t41')}` });
    const zoneName = `DawnZone ${nextUniqueSuffix('dz')}`;

    try {
      await loginAdminInBrowser(page);

      await page.getByRole('link', { name: /delivery areas/i }).click();
      await page.waitForURL(/\/zones/);
      const map = page.locator('.leaflet-container');
      await expect(map).toBeVisible();
      await expect(page.locator('.leaflet-pm-icon-polygon')).toBeVisible();
      const box = (await map.boundingBox())!;
      await drawZonePolygon(page, box, [
        [80, 80],
        [220, 80],
        [220, 220],
        [80, 220],
      ]);
      await expect(page.locator('path.leaflet-interactive').first()).toBeVisible();
      await page.getByLabel(/area name/i).fill(zoneName);
      await page.locator('#zone-delivery-boy').selectOption(drv.deliveryBoyId);
      await page.locator('#zone-priority').fill('50');
      await page.getByRole('button', { name: /save delivery area/i }).click();
      await expect(page.locator('main [role="button"], main ul').getByText(zoneName)).toBeVisible();

      const createdZones = assertPaginationEnvelope<Record<string, unknown>>(
        await adminApi.get('/zones', { query: { limit: 100 } }),
      );
      const createdZone = createdZones.items.find((z) => z.name === zoneName);
      expect(createdZone?.id).toBeTruthy();
      const zonePoint =
        findInteriorPointInGeoJsonPolygon(createdZone?.geoJsonPolygon as GeoJsonPolygon | undefined) ??
        POINT_INSIDE_ALPHA;

      const asha = await provisionTestConsumer({
        fullName: `Asha ${nextUniqueSuffix('asha')}`,
        ...zonePoint,
        adminClient: adminApi,
      });
      expect(asha.customer.assignedDeliveryBoyId).toBe(drv.deliveryBoyId);

      const pouches = assertPaginationEnvelope<Record<string, unknown>>(
        await asha.client.get('/milk-pouches', { query: { limit: 100 } }),
      ).items;
      const p1 = pouches.find((p) => Number(p.volumeMl) === 1000) ?? pouches[0]!;
      const tmr = tomorrowIst();
      await asha.client.put('/calendar/my-plan', { items: [{ milkPouchId: p1.id, quantity: 1 }] });
      await asha.client.put('/calendar/override', { date: tmr, items: [{ milkPouchId: p1.id, quantity: 2 }] });

      const farmName = `Dawn Gaushala ${nextUniqueSuffix('dg')}`;
      await page.getByRole('link', { name: /incoming supply/i }).click();
      await page.waitForURL(/\/supply/);
      await page.getByRole('button', { name: /log milk supply/i }).click();
      await page.locator('#sup-name').fill(farmName);
      await page.locator('#sup-litres').fill('120');
      await page.locator('#sup-cost').fill('5400');
      await page.getByRole('button', { name: /save supply record/i }).click();
      await expect(page.locator('main table, main ul').getByText(farmName)).toBeVisible();

      type RouteStop = { customerId: string; totalLitresMl?: number; totalLitres?: number };
      const routeToday = await drv.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>('/deliveries/today');
      const todayStop = (routeToday.data.deliveries ?? routeToday.data.stops ?? []).find(
        (s) => s.customerId === asha.customer.id,
      );
      const todayMl =
        todayStop?.totalLitresMl ??
        (todayStop?.totalLitres !== undefined ? Math.round(todayStop.totalLitres * 1000) : undefined);
      expect(todayMl).toBe(1000);

      const routeTomorrow = await drv.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>(
        '/deliveries/route',
        { query: { date: tmr } },
      );
      const tmrStop = (routeTomorrow.data.deliveries ?? routeTomorrow.data.stops ?? []).find(
        (s) => s.customerId === asha.customer.id,
      );
      const tmrMl =
        tmrStop?.totalLitresMl ??
        (tmrStop?.totalLitres !== undefined ? Math.round(tmrStop.totalLitres * 1000) : undefined);
      expect(tmrMl).toBe(2000);
      telemetry.assertClean('T4-01');
    } finally {
      const zonesRes = assertPaginationEnvelope<Record<string, unknown>>(
        await adminApi.get('/zones', { query: { limit: 100 } }),
      );
      const created = zonesRes.items.find((z) => z.name === zoneName);
      if (created?.id) {
        await adminApi.delete(`/zones/${String(created.id)}`);
      }
    }
  });

  test('T4-02 @tier4 @f4 @f6 @f9 @f13 @f15 @api @web-admin Field Customer Acquisition by Delivery Boy & Admin Approval Gate', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(adminApi);
    const vikramName = `Vikram ${nextUniqueSuffix('vik')}`;

    const sub = await drv.client.post<Record<string, unknown>>('/customers/submit', {
      fullName: vikramName,
      phone: nextUniquePhone(),
      address: '19 Orchard Street',
      latitude: POINT_INSIDE_ALPHA.latitude,
      longitude: POINT_INSIDE_ALPHA.longitude,
    });
    const custId = String(sub.data.id);

    type RouteRes = { deliveries?: Array<{ customerId: string }>; stops?: Array<{ customerId: string }> };
    const routeBefore = await drv.client.get<RouteRes>('/deliveries/today');
    const stopsBefore = routeBefore.data.deliveries ?? routeBefore.data.stops ?? [];
    expect(stopsBefore.some((s) => s.customerId === custId)).toBe(false);

    await loginAdminInBrowser(page);

    await page.getByRole('link', { name: /customer approvals/i }).first().click();
    await page.waitForURL(/\/customers/);
    const vikramRow = page.locator('tr', { hasText: vikramName }).first();
    await expect(vikramRow).toBeVisible();
    await vikramRow.getByRole('button', { name: /^view$/i }).click();
    await page.locator('#approve-boy').selectOption(drv.deliveryBoyId);
    await page.getByRole('button', { name: /approve customer/i }).click();
    await expect(page.getByRole('button', { name: /approve customer/i })).toBeHidden();

    // Set Vikram's default daily milk plan so active deliveries appear on driver route
    const vikramEmail = `${nextUniqueSuffix('vikram')}@example.com`;
    const vikramPassword = 'ConsumerPass#2026';
    await adminApi.patch(`/customers/${custId}`, { email: vikramEmail, password: vikramPassword });
    const vikramClient = new ApiClient('mobile');
    const vikramLogin = await vikramClient.login(vikramEmail, vikramPassword);
    expect(vikramLogin.status).toBe(200);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await vikramClient.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    await vikramClient.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] });

    const routeAfter = await drv.client.get<RouteRes>('/deliveries/today');
    const stopsAfter = routeAfter.data.deliveries ?? routeAfter.data.stops ?? [];
    expect(stopsAfter.some((s) => s.customerId === custId)).toBe(true);

    const logs = assertPaginationEnvelope<Record<string, unknown>>(
      await adminApi.get('/audit-logs', { query: { limit: 100 } }),
    );
    expect(logs.items.some((l) => l.entityId === custId || l.targetId === custId)).toBe(true);
    telemetry.assertClean('T4-02');
  });

  test('T4-03 @tier4 @f8 @f9 @f11 @f13 @f14 @f16 @api @web-finance Family Vacation (3rd to 7th) & Monthly Finance Billing Reconciliation', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(adminApi);
    const cons = await provisionTestConsumer({
      fullName: `Vacay ${nextUniqueSuffix('vac')}`,
      adminClient: adminApi,
      assignedDeliveryBoyId: drv.deliveryBoyId,
    });
    const custId = String(cons.customer.id);

    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await adminApi.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    const p1 = pouches.find((p) => Number(p.volumeMl) === 1000) ?? pouches[0]!;
    const p1Price = Number(p1.priceMinor);

    const { year, month } = nextMonthYearAndMonth();
    const range = buildLeaveRange3rdTo7th(year, month);
    await cons.client.put('/calendar/my-plan', { items: [{ milkPouchId: p1.id, quantity: 2 }] });
    await cons.client.put('/calendar/override', { date: range.beforeDate, items: [{ milkPouchId: p1.id, quantity: 2 }] });
    await cons.client.put('/calendar/override', { date: range.afterDate, items: [{ milkPouchId: p1.id, quantity: 2 }] });
    await cons.client.post('/calendar/leaves', { startDate: range.startDate, endDate: range.endDate });

    type RouteStop = { customerId: string; totalLitresMl?: number; totalLitres?: number };
    for (const d of [range.startDate, range.midDate, range.endDate]) {
      const r = await drv.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>('/deliveries/route', {
        query: { date: d },
      });
      const stops = r.data.deliveries ?? r.data.stops ?? [];
      expect(stops.some((s) => s.customerId === custId)).toBe(false);
    }
    for (const d of [range.beforeDate, range.afterDate]) {
      const r = await drv.client.get<{ deliveries?: RouteStop[]; stops?: RouteStop[] }>('/deliveries/route', {
        query: { date: d },
      });
      const stop = (r.data.deliveries ?? r.data.stops ?? []).find((s) => s.customerId === custId);
      const ml =
        stop?.totalLitresMl ??
        (stop?.totalLitres !== undefined ? Math.round(stop.totalLitres * 1000) : undefined);
      expect(ml).toBe(2000);
    }

    await loginFinanceInBrowser(page);

    await page.getByRole('link', { name: /billing/i }).click();
    await page.waitForURL(/\/billing/);
    const monthSelect = page.getByLabel(/billing month/i);
    if (await monthSelect.isVisible().catch(() => false)) {
      await monthSelect.selectOption(String(month));
      await page.getByLabel(/billing year/i).fill(String(year));
    }
    const billingSearch = page.getByPlaceholder(/search customer name or phone/i);
    if (await billingSearch.isVisible().catch(() => false)) {
      await billingSearch.fill(String(cons.customer.fullName));
    }
    await expect(page.locator('tr', { hasText: String(cons.customer.fullName) }).first()).toBeVisible();

    const billRes = assertPaginationEnvelope<Record<string, unknown>>(
      await adminApi.get('/finance/billing', { query: { fromDate: range.beforeDate, toDate: range.afterDate, limit: 100 } }),
    );
    const custBill = billRes.items.find((b) => b.customerId === custId);
    // Only 2nd and 8th billed (2 pouches each = 4 * p1Price)
    expect(custBill?.milkAmountMinor ?? custBill?.milkBilledMinor).toBe(4 * p1Price);
    telemetry.assertClean('T4-03');
  });

  test('T4-04 @tier4 @f4 @f10 @f11 @f13 @f14 @f16 @api @web-admin @web-finance UPI Receipt Upload, Finance Rejection & Super Admin Override', async ({
    browser,
  }) => {
    const env = getEnvConfig();
    const finCtx = await browser.newContext();
    const admCtx = await browser.newContext();
    const finPage = await finCtx.newPage();
    const admPage = await admCtx.newPage();

    try {
      const finTel = await attachPageTelemetry(finPage, [env.financeUrl, env.apiUrl]);
      const admTel = await attachPageTelemetry(admPage, [env.adminUrl, env.apiUrl]);

      const cons = await provisionTestConsumer({ fullName: `UpiUser ${nextUniqueSuffix('uu')}` });
      await cons.client.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'upi-1500.png',
        mimeType: 'image/png',
        amountMinor: 150000,
      });

      await loginFinanceInBrowser(finPage);
      await finPage.locator('aside').getByRole('link', { name: /payment checks/i }).click();
      await finPage.waitForURL(/\/payments/);
      const finRow = finPage.locator('tr', { hasText: String(cons.customer.fullName) }).first();
      await expect(finRow).toBeVisible();
      await finRow.getByRole('button', { name: /^check$/i }).click();
      await finPage.getByRole('button', { name: /^not approve$/i }).click();
      await finPage.getByLabel(/^reason/i).fill('Reference number blurred');
      await finPage.getByRole('button', { name: /mark not approved/i }).click();
      await expect(finPage.locator('tr', { hasText: String(cons.customer.fullName) }).first()).toContainText(/not approved/i);

      await loginAdminInBrowser(admPage);
      await admPage.locator('aside').getByRole('link', { name: /payment checks/i }).click();
      await admPage.waitForURL(/\/payments/);
      const admRow = admPage.locator('tr', { hasText: String(cons.customer.fullName) }).first();
      await expect(admRow).toBeVisible();
      await admRow.getByRole('button', { name: /^inspect$/i }).click();
      await admPage.getByRole('button', { name: /override to approved/i }).click();
      await admPage.getByLabel(/override reason/i).fill('Verified directly on bank statement');
      await admPage.getByRole('button', { name: /confirm override/i }).click();
      const admUpdated = admPage.locator('tr', { hasText: String(cons.customer.fullName) }).first();
      await expect(admUpdated).toContainText(/approved/i);
      await expect(admUpdated).toContainText(/admin updated/i);

      await finPage.reload();
      const finUpdated = finPage.locator('tr', { hasText: String(cons.customer.fullName) }).first();
      await expect(finUpdated).toContainText(/approved/i);
      await expect(finUpdated).toContainText(/admin updated/i);
      const my = await cons.client.get<{
        balanceSummary: { balanceMinor?: number; approvedPaymentsMinor?: number };
      }>('/p2p-payments/my');
      expect(my.data.balanceSummary.balanceMinor ?? my.data.balanceSummary.approvedPaymentsMinor).toBe(150000);

      finTel.assertClean('T4-04-fin');
      admTel.assertClean('T4-04-adm');
    } finally {
      await finCtx.close();
      await admCtx.close();
    }
  });
});
