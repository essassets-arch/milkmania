import { expect, test, type Cookie, type Page } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { POINT_INSIDE_ALPHA } from '../../src/fixtures/polygons.ts';
import { assertErrorEnvelope, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { auditPagePlainLanguage, assertPlainLanguageText } from '../../src/helpers/copy-audit.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniqueSuffix,
  provisionTestConsumer,
  resolveRoleCredentials,
} from '../../src/helpers/creds.ts';
import { findInteriorPointInGeoJsonPolygon, type GeoJsonPolygon } from '../../src/helpers/geo.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import { checkBrandAssets, scanMobileAppStrings } from '../../src/helpers/repo-checks.ts';
import { attachPageTelemetry, drawZonePolygon } from '../../src/helpers/web-utils.ts';

let cachedAdminCookies: Cookie[] | null = null;
let cachedFinanceCookies: Cookie[] | null = null;

function isPanelLandingUrl(url: URL): boolean {
  return url.pathname === '/' || url.pathname === '/dashboard';
}

async function loginAdminInBrowser(page: Page): Promise<void> {
  const env = getEnvConfig();
  if (cachedAdminCookies && cachedAdminCookies.length > 0) {
    await page.context().addCookies(cachedAdminCookies);
    await page.goto(`${env.adminUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForURL(isPanelLandingUrl);
    return;
  }

  const creds = resolveRoleCredentials('SUPER_ADMIN');
  await page.goto(`${env.adminUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isPanelLandingUrl);
  await page.waitForLoadState('networkidle');
  cachedAdminCookies = await page.context().cookies();
}

async function loginFinanceInBrowser(page: Page): Promise<void> {
  const env = getEnvConfig();
  if (cachedFinanceCookies && cachedFinanceCookies.length > 0) {
    await page.context().addCookies(cachedFinanceCookies);
    await page.goto(`${env.financeUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForURL(isPanelLandingUrl);
    return;
  }

  const creds = resolveRoleCredentials('FINANCE');
  await page.goto(`${env.financeUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isPanelLandingUrl);
  await page.waitForLoadState('networkidle');
  cachedFinanceCookies = await page.context().cookies();
}

test.describe('Tier 3 — Cross-Feature Finance, Commerce & Panels (T3-10..T3-18) @tier3', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T3-10 @tier3 @f10 @f11 @api Finance approve -> Admin override REJECTED posts compensating reversal restoring balance due', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const cons = await provisionTestConsumer({ adminClient: admin });
    const custId = String(cons.customer.id);

    const addons = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/addons', { query: { limit: 100 } }),
    ).items;
    const item = addons[0]!;
    const itemPrice = Number(item.priceMinor);
    await cons.client.post('/orders', { items: [{ addonProductId: item.id, quantity: 1 }] });

    const up = await cons.client.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 't3-10.png',
      mimeType: 'image/png',
      amountMinor: 100000,
    });
    const payId = String(up.data.id);

    await finance.post(`/p2p-payments/${payId}/approve`);
    const midAcc = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/accounts', { query: { limit: 100 } }),
    ).items.find((a) => a.customerId === custId);
    expect(midAcc?.totalCreditsMinor).toBe(100000);
    expect(midAcc?.balanceMinor).toBe(100000 - itemPrice);

    await admin.post(`/p2p-payments/${payId}/override`, {
      decision: 'REJECTED',
      reason: 'Duplicate receipt reversal',
    });

    const endAcc = assertPaginationEnvelope<Record<string, unknown>>(
      await finance.get('/finance/accounts', { query: { limit: 100 } }),
    ).items.find((a) => a.customerId === custId);
    expect(endAcc?.balanceMinor).toBe(-itemPrice);
    expect(Number(endAcc?.amountDueMinor ?? endAcc?.balanceDueMinor)).toBeGreaterThanOrEqual(itemPrice);
  });

  test('T3-11 @tier3 @f12 @f11 @api Add-on order revenue updates Finance summary while cancelled order is excluded', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const { client: finance } = await loginAsRole('FINANCE', 'web');
    const cons = await loginAsRole('CONSUMER', 'mobile');

    const addon = await admin.post<Record<string, unknown>>('/addons', {
      name: `T3 Ghee ${nextUniqueSuffix('g')}`,
      unitLabel: '500 g Pack',
      priceMinor: 85000,
      stockQty: 20,
    });

    const beforeSumObj = (await finance.get<Record<string, number>>('/finance/summary')).data;
    const beforeSum = beforeSumObj.addonOrdersRevenueMinor ?? beforeSumObj.addonRevenueMinor ?? 0;

    await cons.client.post('/orders', { items: [{ addonProductId: addon.data.id, quantity: 1 }] });
    const cancelledOrd = await cons.client.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: addon.data.id, quantity: 2 }],
    });
    await admin.patch(`/orders/${String(cancelledOrd.data.id)}/status`, { status: 'CANCELLED' });

    const afterSumObj = (await finance.get<Record<string, number>>('/finance/summary')).data;
    const afterSum = afterSumObj.addonOrdersRevenueMinor ?? afterSumObj.addonRevenueMinor ?? 0;
    expect(afterSum).toBe(beforeSum + 85000);
  });

  test('T3-12 @tier3 @f12 @f13 @web-admin Admin creates banner & product in UI -> Consumer orders -> Admin advances status in UI', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const suffix = nextUniqueSuffix('t312');

    await loginAdminInBrowser(page);

    await page.getByRole('link', { name: /products & banners/i }).click();
    await page.waitForURL(/\/catalog/);
    await page.getByRole('button', { name: /add extra product/i }).click();
    await page.locator('#prod-name').fill(`Ghee ${suffix}`);
    await page.locator('#prod-unit').fill('500 ml Jar');
    await page.locator('#prod-price').fill('920');
    await page.getByRole('button', { name: /^add product$/i }).click();
    await expect(page.locator('main table, main ul').getByText(`Ghee ${suffix}`)).toBeVisible();

    await page.getByRole('button', { name: /promo banners/i }).click();
    await page.getByRole('button', { name: /add promo banner/i }).click();
    await page.locator('#ban-title').fill(`Ghee Offer ${suffix}`);
    await page.getByRole('button', { name: /^add banner$/i }).click();
    await expect(page.locator('main table, main ul').getByText(`Ghee Offer ${suffix}`)).toBeVisible();

    const cons = await loginAsRole('CONSUMER', 'mobile');
    const addons = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/addons', { query: { limit: 100 } }),
    ).items;
    const createdAddon = addons.find((a) => String(a.name).includes(suffix))!;
    const ord = await cons.client.post<Record<string, unknown>>('/orders', {
      items: [{ addonProductId: createdAddon.id, quantity: 1 }],
    });
    const orderKey = String(ord.data.orderNumber ?? ord.data.id);

    await page.getByRole('link', { name: /extra orders/i }).click();
    await page.waitForURL(/\/orders/);
    const ordRow = page.locator('tr', { hasText: orderKey }).first();
    await expect(ordRow).toBeVisible();
    await ordRow.getByRole('button', { name: /^manage$/i }).click();
    await page.getByRole('button', { name: /confirm order/i }).click();
    await expect(page.locator('tr', { hasText: orderKey }).first()).toContainText(/confirmed/i);

    const my = await cons.client.get<{ items: Array<Record<string, unknown>> }>('/orders/my');
    expect(my.data.items.find((o) => o.id === ord.data.id)?.status).toBe('CONFIRMED');
    telemetry.assertClean('T3-12');
  });

  test('T3-13 @tier3 @f5 @f13 @f6 @web-admin Admin draws zone polygon in UI -> Consumer registers inside -> auto-assigned in /customers', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    const drv = await createFreshDeliveryBoy(adminApi, undefined, { skipLogin: true });
    const zoneName = `T3MapZone ${nextUniqueSuffix('tmz')}`;

    try {
      await loginAdminInBrowser(page);

      await page.getByRole('link', { name: /delivery areas/i }).click();
      await page.waitForURL(/\/zones/);
      const map = page.locator('.leaflet-container');
      await expect(map).toBeVisible();
      const box = (await map.boundingBox())!;
      await drawZonePolygon(page, box);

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

      const cons = await provisionTestConsumer({
        fullName: `MapCust ${nextUniqueSuffix('mc')}`,
        ...zonePoint,
        adminClient: adminApi,
        skipLogin: true,
      });
      expect(cons.customer.assignedDeliveryBoyId).toBe(drv.deliveryBoyId);

      await page.getByRole('link', { name: /customers/i }).click();
      await page.waitForURL(/\/customers/);
      await expect(page.getByText(String(cons.customer.fullName)).first()).toBeVisible();
      telemetry.assertClean('T3-13');
    } finally {
      const zonesRes = assertPaginationEnvelope<Record<string, unknown>>(
        await adminApi.get('/zones', { query: { limit: 100 } }),
      );
      const created = zonesRes.items.find((z) => z.name === zoneName);
      const createdId = created?.id ?? created?.zoneId;
      if (createdId) {
        await adminApi.delete(`/zones/${String(createdId)}`);
      }
    }
  });

  test('T3-14 @tier3 @f10 @f14 @f13 @web-admin @web-finance Finance rejects in :3001 -> Admin overrides in :3000 -> Finance sees badge', async ({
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

      const cons = await loginAsRole('CONSUMER', 'mobile');
      await cons.client.uploadReceipt({
        buffer: createValidPngBuffer(),
        filename: 'cross-pay.png',
        mimeType: 'image/png',
        amountMinor: 94100,
        idempotencyKey: nextUniqueSuffix('t314'),
      });

      await loginFinanceInBrowser(finPage);
      await finPage.locator('aside').getByRole('link', { name: /payment checks/i }).click();
      await finPage.waitForURL(/\/payments/);
      const finRow = finPage.locator('tr', { hasText: '₹941.00' }).first();
      await expect(finRow).toBeVisible();
      await finRow.getByRole('button', { name: /^check$/i }).click();
      await finPage.getByRole('button', { name: /^not approve$/i }).click();
      await finPage.getByLabel(/^reason/i).fill('UTR blurry');
      await finPage.getByRole('button', { name: /mark not approved/i }).click();
      await expect(finPage.locator('tr', { hasText: '₹941.00' }).first()).toContainText(/not approved/i);

      await loginAdminInBrowser(admPage);
      await admPage.locator('aside').getByRole('link', { name: /payment checks/i }).click();
      await admPage.waitForURL(/\/payments/);
      const admRow = admPage.locator('tr', { hasText: '₹941.00' }).first();
      await expect(admRow).toBeVisible();
      await admRow.getByRole('button', { name: /^inspect$/i }).click();
      await admPage.getByRole('button', { name: /override to approved/i }).click();
      await admPage.getByLabel(/override reason/i).fill('Verified on bank portal');
      await admPage.getByRole('button', { name: /confirm override/i }).click();
      const admUpdated = admPage.locator('tr', { hasText: '₹941.00' }).first();
      await expect(admUpdated).toContainText(/approved/i);
      await expect(admUpdated).toContainText(/admin updated/i);

      await finPage.reload();
      const finUpdated = finPage.locator('tr', { hasText: '₹941.00' }).first();
      await expect(finUpdated).toContainText(/approved/i);
      await expect(finUpdated).toContainText(/admin updated/i);
      finTel.assertClean('T3-14-fin');
      admTel.assertClean('T3-14-adm');
    } finally {
      await finCtx.close();
      await admCtx.close();
    }
  });

  test('T3-15 @tier3 @f4 @f13 @f14 @web-admin @web-finance Cross-panel session & RBAC isolation between Admin and Finance', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const finCreds = resolveRoleCredentials('FINANCE');

    await page.goto(`${env.adminUrl}/login`);
    await page.getByLabel(/email|phone|identifier/i).fill(finCreds.identifier);
    await page.getByLabel(/^password$/i).fill(finCreds.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(
      page.locator('[role="alert"]:not(#__next-route-announcer__)'),
    ).toContainText(/only for Super Admin|don't have access|not allowed|access/i);
  });

  test('T3-16 @tier3 @f3 @f13 @f14 @f15 @f16 @api @web-admin @mobile Cross-panel plain-language copy consistency across API, Web, and Mobile', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const errRes = await admin.post('/zones', { name: '' });
    const envObj = assertErrorEnvelope(errRes, 400, 'T3-16-api');
    assertPlainLanguageText(envObj.userMessage, 'T3-16-api');

    await loginAdminInBrowser(page);
    await auditPagePlainLanguage(page, 'T3-16-admin');

    expect(scanMobileAppStrings('delivery-app', env.repoRoot).ok).toBe(true);
    expect(scanMobileAppStrings('consumer-app', env.repoRoot).ok).toBe(true);
  });

  test('T3-17 @tier3 @f4 @f6 @f9 @api Deactivating Delivery Boy blocks their login and reassigns route cleanly to active driver', async () => {
    const { client: admin } = await loginAsRole('SUPER_ADMIN', 'web');
    const drvOld = await createFreshDeliveryBoy(admin, undefined, { skipLogin: true });
    const drvNewSession = await loginAsRole('DELIVERY_BOY', 'mobile');
    const drvNewId = String(drvNewSession.user.deliveryBoyId);

    const cons = await provisionTestConsumer({
      adminClient: admin,
      assignedDeliveryBoyId: drvOld.deliveryBoyId,
    });
    const custId = String(cons.customer.id);
    const pouches = assertPaginationEnvelope<Record<string, unknown>>(
      await cons.client.get('/milk-pouches', { query: { limit: 100 } }),
    ).items;
    await cons.client.put('/calendar/my-plan', { items: [{ milkPouchId: pouches[0]!.id, quantity: 1 }] });

    await admin.delete(`/delivery-boys/${drvOld.deliveryBoyId}`);

    const retryLogin = await drvOld.client.login(drvOld.creds.identifier, drvOld.creds.password);
    assertErrorEnvelope(retryLogin, [401, 403], 'T3-17-deactivated-login');

    await admin.patch(`/customers/${custId}`, { assignedDeliveryBoyId: drvNewId });
    const newRoute = await drvNewSession.client.get<{
      deliveries?: Array<{ customerId: string }>;
      stops?: Array<{ customerId: string }>;
    }>('/deliveries/today');
    const newStops = newRoute.data.deliveries ?? newRoute.data.stops ?? [];
    expect(newStops.some((s) => s.customerId === custId)).toBe(true);
  });

  test('T3-18 @tier3 @f1 @f13 @f14 @f15 @f16 @static @web-admin @web-finance Organic HILLS branding & motto verified across Web and Mobile assets', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const brandReport = checkBrandAssets(env.repoRoot);
    expect(brandReport.ok, brandReport.errors.join('\n')).toBe(true);

    for (const url of [`${env.adminUrl}/login`, `${env.financeUrl}/login`]) {
      await page.goto(url);
      await expect(page.getByText(/सर्वे संतु निरामया/)).toBeVisible();
      const logo = page.locator('img').first();
      await expect(logo).toBeVisible();
      expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    }
  });
});
