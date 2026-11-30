import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { POINT_INSIDE_ALPHA, ZONE_ALPHA_POLYGON } from '../../src/fixtures/polygons.ts';
import { ApiClient, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { auditPagePlainLanguage } from '../../src/helpers/copy-audit.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniqueSuffix,
  provisionTestConsumer,
} from '../../src/helpers/creds.ts';
import { todayIst, tomorrowIst } from '../../src/helpers/dates.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import {
  inspectExpoStoreReadiness,
  scanMobileAppStrings,
  verifyExpoTypecheckAndExport,
} from '../../src/helpers/repo-checks.ts';
import {
  attachPageTelemetry,
  loginAdminInBrowser,
  loginFinanceInBrowser,
} from '../../src/helpers/web-utils.ts';

test.describe('Tier 4 — Real-World Commerce & Resilience Scenarios (T4-05..T4-08) @tier4', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T4-05 @tier4 @f7 @f8 @f9 @f11 @f13 @f14 @api @web-admin Zero-Downtime Dynamic Milk Pack Rollout & Price Update', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: financeApi } = await loginAsRole('FINANCE', 'web');
    const drv = await createFreshDeliveryBoy(adminApi);
    const cons = await provisionTestConsumer({
      fullName: `DynPack ${nextUniqueSuffix('dp')}`,
      adminClient: adminApi,
      assignedDeliveryBoyId: drv.deliveryBoyId,
    });
    const custId = String(cons.customer.id);

    const pack1L = await adminApi.post<Record<string, unknown>>('/milk-pouches', {
      name: `T4-1L ${nextUniqueSuffix('1l')}`,
      volumeMl: 1000,
      priceMinor: 7000,
    });
    const day1 = todayIst();
    const day2 = tomorrowIst();
    await cons.client.put('/calendar/override', { date: day1, items: [{ milkPouchId: pack1L.data.id, quantity: 1 }] });

    await loginAdminInBrowser(page);

    const pack5LName = `T4-5L Family ${nextUniqueSuffix('5l')}`;
    await page.getByRole('link', { name: /milk pouches/i }).click();
    await page.waitForURL(/\/milk-pouches/);
    await page.getByRole('button', { name: /add milk size/i }).click();
    await page.locator('#pouch-name').fill(pack5LName);
    await page.locator('#pouch-vol').fill('5000');
    await page.locator('#pouch-price').fill('360');
    await page.getByRole('button', { name: /save milk size/i }).click();
    await expect(page.locator('main table, main ul').getByText(pack5LName)).toBeVisible();

    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    const pack5L = pouches.find((p) => p.name === pack5LName)!;
    await cons.client.put('/calendar/override', { date: day2, items: [{ milkPouchId: pack5L.id, quantity: 1 }] });

    const routeDay2 = await drv.client.get<{
      totalsByPouch?: Array<{ milkPouchId: string; totalQuantity: number }>;
      pouchSummary?: Array<{ milkPouchId: string; totalQuantity: number }>;
    }>('/deliveries/route', { query: { date: day2 } });
    const summaryDay2 = routeDay2.data.totalsByPouch ?? routeDay2.data.pouchSummary ?? [];
    expect(summaryDay2.some((b) => b.milkPouchId === pack5L.id && b.totalQuantity === 1)).toBe(true);

    const bill1 = assertPaginationEnvelope<Record<string, unknown>>(
      await financeApi.get('/finance/billing', { query: { fromDate: day1, toDate: day1, limit: 100 } }),
    ).items.find((b) => b.customerId === custId);
    const bill2 = assertPaginationEnvelope<Record<string, unknown>>(
      await financeApi.get('/finance/billing', { query: { fromDate: day2, toDate: day2, limit: 100 } }),
    ).items.find((b) => b.customerId === custId);

    expect(bill1?.milkAmountMinor ?? bill1?.milkBilledMinor).toBe(7000);
    expect(bill2?.milkAmountMinor ?? bill2?.milkBilledMinor).toBe(36000);
    telemetry.assertClean('T4-05');
  });

  test('T4-06 @tier4 @f11 @f12 @f13 @f14 @f16 @api @web-admin Desi Cow Ghee Promo Campaign, Order & Doorstep Fulfillment', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const suffix = nextUniqueSuffix('ghee46');

    await loginAdminInBrowser(page);

    await page.getByRole('link', { name: /products & banners/i }).click();
    await page.waitForURL(/\/catalog/);
    await page.getByRole('button', { name: /add extra product/i }).click();
    await page.locator('#prod-name').fill(`Pure A2 Ghee ${suffix}`);
    await page.locator('#prod-unit').fill('500 ml Jar');
    await page.locator('#prod-price').fill('950');
    await page.getByRole('button', { name: /^add product$/i }).click();
    await expect(page.locator('main table, main ul').getByText(`Pure A2 Ghee ${suffix}`)).toBeVisible();

    await page.getByRole('button', { name: /promo banners/i }).click();
    await page.getByRole('button', { name: /add promo banner/i }).click();
    await page.locator('#ban-title').fill(`Fresh Batch Ghee ${suffix}`);
    await page.getByRole('button', { name: /^add banner$/i }).click();
    await expect(page.locator('main table, main ul').getByText(`Fresh Batch Ghee ${suffix}`)).toBeVisible();

    const cons = await provisionTestConsumer({ fullName: `GheeBuyer ${suffix}` });
    const banners = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/promo-banners', { query: { limit: 100 } }),
    ).items;
    expect(banners.some((b) => String(b.title).includes(suffix))).toBe(true);

    const addons = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/addons', { query: { limit: 100 } }),
    ).items;
    const ghee = addons.find((a) => String(a.name).includes(suffix))!;
    const ord = await cons.client.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: ghee.id, quantity: 2 }],
    });
    const orderId = String(ord.data.id);
    const orderKey = String(ord.data.orderNumber ?? ord.data.id);
    expect(ord.data.totalAmountMinor ?? ord.data.totalMinor).toBe(190000);

    await page.getByRole('link', { name: /extra orders/i }).click();
    await page.waitForURL(/\/orders/);
    for (const step of [
      { label: /confirm order/i, expectedStatus: /confirmed/i },
      { label: /mark on the way/i, expectedStatus: /on the way/i },
      { label: /mark delivered/i, expectedStatus: /delivered/i },
    ]) {
      const row = page.locator('tr', { hasText: orderKey }).first();
      await expect(row).toBeVisible();
      const actionBtn = page.getByRole('button', { name: step.label }).first();
      if (!(await actionBtn.isVisible().catch(() => false))) {
        await row.getByRole('button', { name: /^manage$/i }).click();
      }
      await page.getByRole('button', { name: step.label }).first().click();
      await expect(page.locator('tr', { hasText: orderKey }).first()).toContainText(step.expectedStatus);
    }

    const myOrders = await cons.client.get<{ items: Array<Record<string, unknown>> }>('/orders/my');
    expect(myOrders.data.items.find((o) => o.id === orderId)?.status).toBe('DELIVERED');
    telemetry.assertClean('T4-06');
  });

  test('T4-07 @tier4 @f1 @f3 @f13 @f14 @f15 @f16 @static @web-admin @web-finance @mobile 4-Panel Branding, Responsive Visual (1440px/375px) & Plain-Language Sweep', async ({
    page,
  }) => {
    test.setTimeout(360_000);
    const env = getEnvConfig();
    const admTel = await attachPageTelemetry(page, [env.adminUrl, env.financeUrl, env.apiUrl]);

    const verifyResponsiveBrandAndCopy = async (panelLabel: string, route: string) => {
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 375, height: 812 },
      ]) {
        await page.setViewportSize(vp);
        const menuBtn = page.getByRole('button', { name: /open navigation menu/i });
        if (await menuBtn.isVisible().catch(() => false)) {
          await auditPagePlainLanguage(page, `${panelLabel}:${route}:${vp.width}`);
          await menuBtn.click();
          const drawer = page.locator('[role="dialog"][aria-label="Navigation menu"]');
          await expect(drawer).toBeVisible();
          const drawerLogo = drawer.locator('img').first();
          await expect(drawerLogo).toBeVisible();
          expect(await drawerLogo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
          await expect(drawer.getByText(/सर्वे संतु निरामया/)).toBeVisible();
          await auditPagePlainLanguage(page, `${panelLabel}:${route}:${vp.width}:drawer`);
          await drawer.getByRole('button', { name: /close navigation menu/i }).click();
          await expect(drawer).toBeHidden();
        } else {
          const logo = page.locator('img').first();
          await expect(logo).toBeVisible();
          expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
          await expect(page.getByText(/सर्वे संतु निरामया/)).toBeVisible();
          await auditPagePlainLanguage(page, `${panelLabel}:${route}:${vp.width}`);
        }
      }
    };

    // Crawl Admin Web
    await loginAdminInBrowser(page);
    for (const route of ['/', '/customers', '/zones', '/milk-pouches', '/supply', '/catalog', '/orders', '/payments']) {
      await page.goto(`${env.adminUrl}${route}`);
      await verifyResponsiveBrandAndCopy('T4-07-admin', route);
    }

    // Crawl Finance Web
    await loginFinanceInBrowser(page);
    for (const route of ['/', '/payments', '/accounts', '/billing', '/supply', '/ledger', '/activity']) {
      await page.goto(`${env.financeUrl}${route}`);
      await verifyResponsiveBrandAndCopy('T4-07-finance', route);
    }

    // Mobile store readiness, export & plain-language string scan
    for (const app of ['delivery-app', 'consumer-app'] as const) {
      expect(inspectExpoStoreReadiness(app, env.repoRoot).errors).toEqual([]);
      expect(verifyExpoTypecheckAndExport(app, env.repoRoot).ok).toBe(true);
      expect(scanMobileAppStrings(app, env.repoRoot).ok).toBe(true);
    }

    admTel.assertClean('T4-07');
  });

  test('T4-08 @tier4 @f2 @f4 @f5 @f6 @f10 @f11 @api Morning Peak Concurrency (409 Race), Idempotency & Deactivated Zone Resilience', async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
    const anon = new ApiClient('mobile');
    const ready = await anon.get('/health/ready', { skipAuth: true });
    expect(ready.status).toBe(200);

    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: fin1 } = await loginAsRole('FINANCE', 'web');
    const { client: fin2 } = await loginAsRole('FINANCE', 'web');

    const drv = await createFreshDeliveryBoy(admin);
    let zoneId = '';
    try {
      const zone = await admin.post<Record<string, unknown>>('/zones', {
        name: `PeakZone ${nextUniqueSuffix('pz')}`,
        color: '#0E7A3E',
        assignedDeliveryBoyId: drv.deliveryBoyId,
        geoJsonPolygon: ZONE_ALPHA_POLYGON,
        isActive: true,
      });
      zoneId = String(zone.data.id);

      const cons = await provisionTestConsumer({ ...POINT_INSIDE_ALPHA, adminClient: admin });
      expect(cons.customer.zoneId).toBe(zoneId);

      const key = nextUniqueSuffix('peak-idem');
      const r1 = await cons.client.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'peak1.png',
        mimeType: 'image/png',
        amountMinor: 100000,
        idempotencyKey: key,
      });
      const r2 = await cons.client.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'peak2.png',
        mimeType: 'image/png',
        amountMinor: 100000,
        idempotencyKey: key,
      });
      expect(r2.data.id).toBe(r1.data.id);

      const [a1, a2] = await Promise.all([
        fin1.post(`/p2p-payments/${String(r1.data.id)}/approve`),
        fin2.post(`/p2p-payments/${String(r1.data.id)}/approve`),
      ]);
      expect([a1.status, a2.status].sort()).toEqual([200, 409]);

      const my = await cons.client.get<{
        balanceSummary: { balanceMinor?: number; approvedPaymentsMinor?: number };
      }>('/p2p-payments/my');
      expect(my.data.balanceSummary.balanceMinor ?? my.data.balanceSummary.approvedPaymentsMinor).toBe(100000);

      // Deactivate zone: new consumer in same polygon lands safely unassigned while existing customer remains operable
      await admin.patch(`/zones/${zoneId}`, { isActive: false });
      const laterCons = await provisionTestConsumer({
        ...POINT_INSIDE_ALPHA,
        adminClient: admin,
        skipLogin: true,
      });
      expect(laterCons.customer.zoneId).toBeNull();

      const route = await drv.client.get<{
        deliveries?: Array<{ customerId: string }>;
        stops?: Array<{ customerId: string }>;
      }>('/deliveries/today');
      expect(route.status).toBe(200);
    } finally {
      if (zoneId) await admin.delete(`/zones/${zoneId}`);
    }
  });
});
