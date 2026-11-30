import { expect, test, type Cookie } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { auditPagePlainLanguage } from '../../src/helpers/copy-audit.ts';
import {
  createFreshDeliveryBoy,
  loginAsRole,
  nextUniquePhone,
  nextUniqueSuffix,
  resolveRoleCredentials,
} from '../../src/helpers/creds.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import { attachPageTelemetry, drawZonePolygon } from '../../src/helpers/web-utils.ts';

let cachedAdminCookies: Cookie[] | null = null;

function isAdminLandingUrl(url: URL): boolean {
  return url.pathname === '/' || url.pathname === '/dashboard';
}

async function loginAdminInBrowser(page: import('@playwright/test').Page): Promise<void> {
  const env = getEnvConfig();
  if (cachedAdminCookies && cachedAdminCookies.length > 0) {
    await page.context().addCookies(cachedAdminCookies);
    await page.goto(`${env.adminUrl}/`);
    await page.waitForURL(isAdminLandingUrl);
    return;
  }

  const creds = resolveRoleCredentials('SUPER_ADMIN');
  await page.goto(`${env.adminUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isAdminLandingUrl);
  cachedAdminCookies = await page.context().cookies();
}

test.describe('Tier 1 — F13 Super Admin Web Panel @tier1 @web-admin', () => {
  test.beforeAll(async () => {
    // Allow Redis 60s apiUserLimiter / apiPublicIpLimiter windows to replenish before browser suite.
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T1-F13-01 @tier1 @f13 @web-admin Login renders Gaay Mata logo, motto, eye toggle, and authenticates cleanly', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);

    await page.goto(`${env.adminUrl}/login`);
    const logo = page.locator('img').first();
    await expect(logo).toBeVisible();
    const naturalWidth = await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(naturalWidth).toBeGreaterThan(0);

    await expect(page.getByText(/सर्वे संतु निरामया/)).toBeVisible();

    const pwInput = page.getByLabel(/^password$/i);
    await expect(pwInput).toHaveAttribute('type', 'password');
    const toggleBtn = page.getByRole('button', { name: /show password/i });
    await toggleBtn.click();
    await expect(pwInput).toHaveAttribute('type', 'text');

    const creds = resolveRoleCredentials('SUPER_ADMIN');
    await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
    await pwInput.fill(creds.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await page.waitForURL(isAdminLandingUrl);
    cachedAdminCookies = await page.context().cookies();

    telemetry.assertClean('T1-F13-01');
  });

  test('T1-F13-02 @tier1 @f13 @web-admin Dashboard displays 4-zone sidebar and clickable KPIs without CRUD tables', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    await loginAdminInBrowser(page);

    for (const zone of ['Core', 'Management', 'Insights', 'System']) {
      await expect(page.locator('aside').getByText(zone, { exact: true })).toBeVisible();
    }
    await expect(page.locator('main table')).toHaveCount(0);

    await page.getByRole('link', { name: /customer approvals/i }).click();
    await page.waitForURL(/\/customers/);
    telemetry.assertClean('T1-F13-02');
  });

  test('T1-F13-03 @tier1 @f13 @web-admin /zones renders interactive map, draws & saves polygon, and persists on reload', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    await createFreshDeliveryBoy(adminApi, undefined, { skipLogin: true });

    const zoneName = `WebZone ${nextUniqueSuffix('wz')}`;
    try {
      await loginAdminInBrowser(page);
      await page.getByRole('link', { name: /delivery areas/i }).click();
      await page.waitForURL(/\/zones/);

      const map = page.locator('.leaflet-container');
      await expect(map).toBeVisible();
      const box = await map.boundingBox();
      expect(box).toBeTruthy();
      expect(box!.width).toBeGreaterThanOrEqual(300);
      expect(box!.height).toBeGreaterThanOrEqual(300);

      await drawZonePolygon(page, box!);

      await expect(page.locator('path.leaflet-interactive').first()).toBeVisible();

      await page.getByLabel(/area name/i).fill(zoneName);
      await page.getByRole('button', { name: /save delivery area/i }).click();

      await expect(page.locator('main [role="button"], main ul').getByText(zoneName)).toBeVisible();
      await page.reload();
      await expect(page.locator('main [role="button"], main ul').getByText(zoneName)).toBeVisible();

      telemetry.assertClean('T1-F13-03');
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

  test('T1-F13-04 @tier1 @f13 @web-admin /customers opens drawer and approves pending delivery-boy submission', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: drvClient } = await loginAsRole('DELIVERY_BOY', 'mobile');
    const pendingName = `PendingWeb ${nextUniqueSuffix('pw')}`;
    await drvClient.post('/customers/submit', {
      fullName: pendingName,
      phone: nextUniquePhone(),
      address: '22 Rose Lane',
    });

    await loginAdminInBrowser(page);
    await page.goto(`${env.adminUrl}/customers?approvalStatus=PENDING_APPROVAL`);
    await expect(page.getByText(pendingName)).toBeVisible();

    const row = page.locator('tr', { hasText: pendingName }).first();
    await row.getByRole('button', { name: /^view$/i }).click();
    await Promise.all([
      page.waitForResponse(
        (res) => res.url().includes('/approve') && res.request().method() === 'POST' && res.status() < 300,
      ),
      page.getByRole('button', { name: /approve customer/i }).click(),
    ]);

    await page.goto(`${env.adminUrl}/customers`);
    await expect(page.locator('tr', { hasText: pendingName }).first()).toContainText(/active/i);
    telemetry.assertClean('T1-F13-04');
  });

  test('T1-F13-05 @tier1 @f13 @web-admin Milk pouches, milk supply, products, and orders pages complete mutations cleanly', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    await loginAdminInBrowser(page);

    const pouchName = `WebPack ${nextUniqueSuffix('wp')}`;
    await page.getByRole('link', { name: /milk pouches/i }).click();
    await page.getByRole('button', { name: /add milk size/i }).click();
    await page.locator('#pouch-name').fill(pouchName);
    await page.locator('#pouch-vol').fill('4000');
    await page.locator('#pouch-price').fill('280');
    await page.getByRole('button', { name: /save milk size/i }).click();
    await expect(page.locator('main table, main ul').getByText(pouchName)).toBeVisible();

    const farmName = `WebFarm ${nextUniqueSuffix('wf')}`;
    await page.getByRole('link', { name: /incoming supply/i }).click();
    await page.getByRole('button', { name: /log milk supply/i }).click();
    await page.locator('#sup-name').fill(farmName);
    await page.locator('#sup-litres').fill('120');
    await page.locator('#sup-cost').fill('5400');
    await page.getByRole('button', { name: /save supply record/i }).click();
    await expect(page.locator('main table, main ul').getByText(farmName)).toBeVisible();

    const prodName = `WebGhee ${nextUniqueSuffix('wg')}`;
    await page.getByRole('link', { name: /products & banners/i }).click();
    await page.getByRole('button', { name: /add extra product/i }).click();
    await page.locator('#prod-name').fill(prodName);
    await page.locator('#prod-unit').fill('500 ml Jar');
    await page.locator('#prod-price').fill('950');
    await page.getByRole('button', { name: /^add product$/i }).click();
    await expect(page.locator('main table, main ul').getByText(prodName)).toBeVisible();

    await page.getByRole('link', { name: /extra orders/i }).click();
    await expect(page.getByRole('heading', { name: /extra orders/i })).toBeVisible();
    telemetry.assertClean('T1-F13-05');
  });

  test('T1-F13-06 @tier1 @f13 @web-admin /payments completes Admin Override and DOM passes plain-language check on desktop & mobile', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const { client: consumerClient, user: consumerUser } = await loginAsRole('CONSUMER', 'mobile');
    const { client: financeApi } = await loginAsRole('FINANCE', 'web');
    const up = await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'admin-ovr.png',
      mimeType: 'image/png',
      amountMinor: 50000,
      idempotencyKey: nextUniqueSuffix('ao'),
    });
    const payId = String(up.data.id);
    await financeApi.post(`/p2p-payments/${payId}/reject`, { reason: 'Initial check unclear' });

    await loginAdminInBrowser(page);
    await page.getByRole('link', { name: /payment checks/i }).click();
    const consumerName = String(consumerUser.fullName ?? 'Anita Sharma');
    const row = page.locator('tr', { hasText: consumerName }).first();
    await row.getByRole('button', { name: /^inspect$/i }).click();
    await page.getByRole('button', { name: /override to approved/i }).click();
    await page.getByLabel(/override reason/i).fill('Verified bank transfer manually');
    await page.getByRole('button', { name: /confirm override/i }).click();

    const updatedRow = page.locator('tr', { hasText: consumerName }).first();
    await expect(updatedRow).toContainText(/approved/i);
    await expect(updatedRow).toContainText(/admin updated/i);

    for (const vp of [
      { width: 1440, height: 900 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp);
      await auditPagePlainLanguage(page, `T1-F13-06-${vp.width}`);
    }
    telemetry.assertClean('T1-F13-06');
  });
});
