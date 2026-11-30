import { expect, test, type Cookie } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { auditPagePlainLanguage } from '../../src/helpers/copy-audit.ts';
import { loginAsRole, nextUniqueSuffix, resolveRoleCredentials } from '../../src/helpers/creds.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import { attachPageTelemetry } from '../../src/helpers/web-utils.ts';

let cachedFinanceCookies: Cookie[] | null = null;

function isFinanceLandingUrl(url: URL): boolean {
  return url.pathname === '/' || url.pathname === '/dashboard';
}

async function loginFinanceInBrowser(page: import('@playwright/test').Page): Promise<void> {
  const env = getEnvConfig();
  if (cachedFinanceCookies && cachedFinanceCookies.length > 0) {
    await page.context().addCookies(cachedFinanceCookies);
    await page.goto(`${env.financeUrl}/`);
    await page.waitForURL(isFinanceLandingUrl);
    return;
  }

  const creds = resolveRoleCredentials('FINANCE');
  await page.goto(`${env.financeUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isFinanceLandingUrl);
  cachedFinanceCookies = await page.context().cookies();
}

test.describe('Tier 1 — F14 Dedicated Finance Web Panel @tier1 @web-finance', () => {
  test.beforeAll(async () => {
    // Allow Redis 60s apiUserLimiter / apiPublicIpLimiter windows to replenish after F13 admin-web suite.
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T1-F14-01 @tier1 @f14 @web-finance Separate Finance web app renders Gaay Mata branding, motto, eye toggle, and logs in', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);

    await page.goto(`${env.financeUrl}/login`);
    const logo = page.locator('img').first();
    await expect(logo).toBeVisible();
    expect(await logo.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(page.getByText(/सर्वे संतु निरामया/)).toBeVisible();

    const pw = page.getByLabel(/^password$/i);
    await expect(pw).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: /show password/i }).click();
    await expect(pw).toHaveAttribute('type', 'text');

    const creds = resolveRoleCredentials('FINANCE');
    await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
    await pw.fill(creds.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await page.waitForURL(isFinanceLandingUrl);
    cachedFinanceCookies = await page.context().cookies();
    telemetry.assertClean('T1-F14-01');
  });

  test('T1-F14-02 @tier1 @f14 @web-finance Finance 4-zone sidebar and clickable KPIs navigate across all modules', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    await loginFinanceInBrowser(page);

    for (const zone of ['Core', 'Management', 'Insights', 'System']) {
      await expect(page.locator('aside').getByText(zone, { exact: true })).toBeVisible();
    }

    await page.getByRole('link', { name: /waiting payment checks/i }).click();
    await page.waitForURL(/\/payments/);
    await page.getByRole('link', { name: /customer accounts/i }).click();
    await page.waitForURL(/\/accounts/);
    await page.getByRole('link', { name: /billing calculator/i }).click();
    await page.waitForURL(/\/billing/);
    await page.getByRole('link', { name: /supply costs/i }).click();
    await page.waitForURL(/\/supply/);
    telemetry.assertClean('T1-F14-02');
  });

  test('T1-F14-03 @tier1 @f14 @web-finance /payments opens Verification Drawer with screenshot and approves payment', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const { client: consumerClient, user: consumerUser } = await loginAsRole('CONSUMER', 'mobile');
    await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'fin-app.png',
      mimeType: 'image/png',
      amountMinor: 60000,
      idempotencyKey: nextUniqueSuffix('fa'),
    });

    await loginFinanceInBrowser(page);
    await page.locator('aside').getByRole('link', { name: /payment checks/i }).click();

    const consumerName = String(consumerUser.fullName ?? 'Anita Sharma');
    const row = page.locator('tr', { hasText: consumerName }).first();
    await row.getByRole('button', { name: /^check$/i }).click();

    const img = page.locator('#receipt-img, [role="dialog"] img').first();
    await expect(img).toBeVisible();
    expect(await img.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

    await page.getByRole('button', { name: /approve payment/i }).click();
    await expect(page.locator('tr', { hasText: consumerName }).first()).toContainText(/approved/i);
    telemetry.assertClean('T1-F14-03');
  });

  test('T1-F14-04 @tier1 @f14 @web-finance /payments rejects receipt and displays Admin Override status and reason', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const { client: consumerClient, user: consumerUser } = await loginAsRole('CONSUMER', 'mobile');
    const up = await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'fin-rej.png',
      mimeType: 'image/png',
      amountMinor: 45000,
      idempotencyKey: nextUniqueSuffix('fr'),
    });
    const payId = String(up.data.id);

    await loginFinanceInBrowser(page);
    await page.locator('aside').getByRole('link', { name: /payment checks/i }).click();

    const consumerName = String(consumerUser.fullName ?? 'Anita Sharma');
    const row = page.locator('tr', { hasText: consumerName }).first();
    await row.getByRole('button', { name: /^check$/i }).click();
    await page.getByRole('button', { name: /^not approve$/i }).click();
    await page.getByLabel(/^reason/i).fill('Image blurry');
    await page.getByRole('button', { name: /mark not approved/i }).click();
    await expect(page.locator('tr', { hasText: consumerName }).first()).toContainText(/not approved/i);

    const { client: adminApi } = await loginAsRole('SUPER_ADMIN', 'web');
    await adminApi.post(`/p2p-payments/${payId}/override`, {
      decision: 'APPROVED',
      reason: 'Bank statement verified',
    });

    await page.reload();
    const updatedRow = page.locator('tr', { hasText: consumerName }).first();
    await expect(updatedRow).toContainText(/approved/i);
    await expect(updatedRow).toContainText(/admin updated/i);
    await updatedRow.getByRole('button', { name: /^check$/i }).click();
    await expect(page.getByText(/bank statement verified/i)).toBeVisible();
    telemetry.assertClean('T1-F14-04');
  });

  test('T1-F14-05 @tier1 @f14 @web-finance /billing, /accounts, and /supply render clean INR tables across desktop & mobile', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    await loginFinanceInBrowser(page);

    for (const route of ['/billing', '/accounts', '/supply']) {
      await page.goto(`${env.financeUrl}${route}`);
      for (const vp of [
        { width: 1440, height: 900 },
        { width: 375, height: 812 },
      ]) {
        await page.setViewportSize(vp);
        await auditPagePlainLanguage(page, `T1-F14-05:${route}:${vp.width}`);
      }
    }
    telemetry.assertClean('T1-F14-05');
  });

  test('T1-F14-06 @tier1 @f14 @web-finance /, /ledger, and /activity display financial totals and activity log in plain language', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    await loginFinanceInBrowser(page);

    await page.goto(`${env.financeUrl}/`);
    await expect(page.getByText(/milk billing/i).first()).toBeVisible();
    await auditPagePlainLanguage(page, 'T1-F14-06:/');

    await page.goto(`${env.financeUrl}/ledger`);
    await expect(page.getByRole('heading', { name: /full ledger/i })).toBeVisible();
    await auditPagePlainLanguage(page, 'T1-F14-06:/ledger');

    await page.goto(`${env.financeUrl}/activity`);
    await expect(page.getByRole('heading', { name: /activity log/i })).toBeVisible();
    await auditPagePlainLanguage(page, 'T1-F14-06:/activity');
    telemetry.assertClean('T1-F14-06');
  });
});
