import { expect, test, type Cookie, type Page } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { assertErrorEnvelope } from '../../src/helpers/api-client.ts';
import { auditPagePlainLanguage } from '../../src/helpers/copy-audit.ts';
import {
  loginAsRole,
  nextUniqueSuffix,
  resolveRoleCredentials,
} from '../../src/helpers/creds.ts';
import { createValidPngBuffer } from '../../src/helpers/media.ts';
import { attachPageTelemetry } from '../../src/helpers/web-utils.ts';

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

test.describe('Tier 2 — F13 Super Admin Web Negative & Plain-Language Checks @tier2 @web-admin', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T2-F13-01 @tier2 @f13 @web-admin Unauthenticated visits to Super Admin routes redirect cleanly to /login', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl], {
      allowHttpStatusConsoleErrors: [401],
    });

    for (const route of ['/', '/zones', '/customers', '/payments']) {
      await page.goto(`${env.adminUrl}${route}`);
      await page.waitForURL(/\/login/);
      await expect(page.getByRole('button', { name: /sign in|log in/i })).toBeVisible();
    }
    telemetry.assertClean('T2-F13-01');
  });

  test('T2-F13-02 @tier2 @f13 @web-admin Non-Admin (FINANCE) user attempting Super Admin login is blocked with plain notice', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    const fin = resolveRoleCredentials('FINANCE');

    await page.goto(`${env.adminUrl}/login`);
    await page.getByLabel(/email|phone|identifier/i).fill(fin.identifier);
    await page.getByLabel(/^password$/i).fill(fin.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();

    await expect(
      page.locator('[role="alert"]:not(#__next-route-announcer__)'),
    ).toContainText(/only for Super Admin|don't have access|not allowed|access/i);
    await expect(page).toHaveURL(/\/login/);
    telemetry.assertClean('T2-F13-02');
  });

  test('T2-F13-03 @tier2 @f13 @web-admin Admin login form shows inline validation on empty submit and plain error on bad password', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl], {
      allowHttpStatusConsoleErrors: [401],
    });
    const admin = resolveRoleCredentials('SUPER_ADMIN');

    await page.goto(`${env.adminUrl}/login`);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    const alertBox = page.locator('[role="alert"]:not(#__next-route-announcer__)');
    await expect(alertBox).toBeVisible();
    await auditPagePlainLanguage(page, 'T2-F13-03-empty');

    await page.getByLabel(/email|phone|identifier/i).fill(admin.identifier);
    await page.getByLabel(/^password$/i).fill('WrongPassword#000');
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(alertBox).toBeVisible();
    await auditPagePlainLanguage(page, 'T2-F13-03-badpw');
    telemetry.assertClean('T2-F13-03');
  });

  test('T2-F13-04 @tier2 @f13 @web-admin /zones prevents saving incomplete polygon (< 3 corners) with plain validation alert', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    await loginAdminInBrowser(page);

    await page.locator('aside').getByRole('link', { name: /delivery areas/i }).click();
    await page.waitForURL(/\/zones/);
    await page.getByLabel(/area name/i).fill('Incomplete Zone');
    await page.getByRole('button', { name: /save delivery area/i }).click();
    await expect(
      page
        .locator('[role="alert"]:not(#__next-route-announcer__), [role="status"]')
        .filter({ hasText: /draw|boundary|area|at least 3/i })
        .first(),
    ).toBeVisible();
    telemetry.assertClean('T2-F13-04');
  });

  test('T2-F13-05 @tier2 @f13 @web-admin Full Super Admin DOM sweep passes banned jargon and raw code scan', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl]);
    await loginAdminInBrowser(page);

    for (const route of ['/', '/customers', '/zones', '/milk-pouches', '/supply', '/catalog', '/orders', '/payments']) {
      await page.goto(`${env.adminUrl}${route}`);
      await expect(page.locator('main')).toBeVisible();
      await auditPagePlainLanguage(page, `T2-F13-05:${route}`);
    }
    telemetry.assertClean('T2-F13-05');
  });

  test('T2-F13-06 @tier2 @f13 @web-admin Admin /payments requires non-empty reason when overriding a payment decision', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.adminUrl, env.apiUrl], {
      allowHttpStatusConsoleErrors: [400],
    });
    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    const { client: financeApi } = await loginAsRole('FINANCE', 'web');
    const up = await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'ovr-req.png',
      mimeType: 'image/png',
      amountMinor: 41300,
      idempotencyKey: nextUniqueSuffix('t2-ovr-req'),
    });
    const payId = String(up.data.id);
    await financeApi.post(`/p2p-payments/${payId}/reject`, { reason: 'Initial check unclear' });

    await loginAdminInBrowser(page);
    await page.locator('aside').getByRole('link', { name: /payment checks/i }).click();
    await page.waitForURL(/\/payments/);
    const row = page.locator('tr', { hasText: '₹413.00' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /^inspect$/i }).click();
    await page.getByRole('button', { name: /override to approved/i }).click();
    await page.getByRole('button', { name: /confirm override/i }).click();

    await expect(page.getByText(/at least 3 characters|reason/i).first()).toBeVisible();
    // Should stay Not approved without applying an unreasoned override
    await page.reload();
    const reloadedRow = page.locator('tr', { hasText: '₹413.00' }).first();
    await expect(reloadedRow).toContainText(/not approved/i);
    await expect(reloadedRow).not.toContainText(/admin updated/i);
    telemetry.assertClean('T2-F13-06');
  });
});

test.describe('Tier 2 — F14 Finance Web Negative & Plain-Language Checks @tier2 @web-finance', () => {
  test.beforeAll(async () => {
    if (!getEnvConfig().stubMode) {
      test.setTimeout(90_000);
      await new Promise((resolve) => setTimeout(resolve, 61_000));
    }
  });

  test('T2-F14-01 @tier2 @f14 @web-finance Unauthenticated visits to Finance routes redirect cleanly to /login', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl], {
      allowHttpStatusConsoleErrors: [401],
    });
    for (const route of ['/', '/payments', '/accounts', '/billing']) {
      await page.goto(`${env.financeUrl}${route}`);
      await page.waitForURL(/\/login/);
    }
    telemetry.assertClean('T2-F14-01');
  });

  test('T2-F14-02 @tier2 @f14 @web-finance Finance panel blocks Consumer login and exposes no Admin-only mutations', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const cons = resolveRoleCredentials('CONSUMER');

    await page.goto(`${env.financeUrl}/login`);
    await page.getByLabel(/email|phone|identifier/i).fill(cons.identifier);
    await page.getByLabel(/^password$/i).fill(cons.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await expect(
      page.locator('[role="alert"]:not(#__next-route-announcer__)'),
    ).toContainText(/only for Finance Team|don't have access|access/i);

    const fin = resolveRoleCredentials('FINANCE');
    await page.getByLabel(/email|phone|identifier/i).fill(fin.identifier);
    await page.getByLabel(/^password$/i).fill(fin.password);
    await page.getByRole('button', { name: /sign in|log in/i }).click();
    await page.waitForURL(isPanelLandingUrl);
    cachedFinanceCookies = await page.context().cookies();

    await expect(page.locator('aside').getByText(/delivery areas|milk pouches|milk packs/i)).toHaveCount(0);
    await page.goto(`${env.financeUrl}/payments`);
    await expect(page.getByRole('button', { name: /admin override|override to/i })).toHaveCount(0);
    telemetry.assertClean('T2-F14-02');
  });

  test('T2-F14-03 @tier2 @f14 @web-finance Rejecting a payment without a reason blocks inline with plain prompt', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'no-reason.png',
      mimeType: 'image/png',
      amountMinor: 42300,
      idempotencyKey: nextUniqueSuffix('t2-no-reason'),
    });

    await loginFinanceInBrowser(page);
    await page.locator('aside').getByRole('link', { name: /payment checks/i }).click();
    await page.waitForURL(/\/payments/);
    const row = page.locator('tr', { hasText: '₹423.00' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /^check$/i }).click();
    await page.getByRole('button', { name: /^not approve$/i }).click();
    await page.getByRole('button', { name: /mark not approved/i }).click();

    await expect(page.getByText(/at least 3 characters|short reason|reason/i).first()).toBeVisible();
    await auditPagePlainLanguage(page, 'T2-F14-03');
    telemetry.assertClean('T2-F14-03');
  });

  test('T2-F14-04 @tier2 @f14 @web-finance Empty search on Finance /accounts renders Clear filters CTA without crash', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    await loginFinanceInBrowser(page);

    await page.locator('aside').getByRole('link', { name: /customer accounts/i }).click();
    await page.waitForURL(/\/accounts/);
    await page.getByPlaceholder(/search by customer|search customer/i).fill('zzzz-no-match-999');
    const searchBtn = page.getByRole('button', { name: /^search$/i });
    if ((await searchBtn.count()) > 0) {
      await searchBtn.click();
    }
    await expect(page.getByRole('button', { name: /clear filters/i })).toBeVisible();
    await page.getByRole('button', { name: /clear filters/i }).click();
    await expect(page.locator('table')).toBeVisible();
    telemetry.assertClean('T2-F14-04');
  });

  test('T2-F14-05 @tier2 @f14 @web-finance Full Finance DOM sweep passes plain-language check across all pages', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    await loginFinanceInBrowser(page);

    for (const route of ['/', '/payments', '/accounts', '/billing', '/supply', '/ledger', '/activity']) {
      await page.goto(`${env.financeUrl}${route}`);
      await expect(page.locator('main')).toBeVisible();
      await auditPagePlainLanguage(page, `T2-F14-05:${route}`);
    }
    telemetry.assertClean('T2-F14-05');
  });

  test('T2-F14-06 @tier2 @f14 @web-finance Finance /payments blocks double-approving already reviewed receipt cleanly', async ({
    page,
  }) => {
    const env = getEnvConfig();
    const telemetry = await attachPageTelemetry(page, [env.financeUrl, env.apiUrl]);
    const { client: consumerClient } = await loginAsRole('CONSUMER', 'mobile');
    const before = await consumerClient.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    const prevBalance = before.data.balanceSummary.balanceMinor;

    const up = await consumerClient.uploadReceipt({
      buffer: createValidPngBuffer(),
      filename: 'dbl-web.png',
      mimeType: 'image/png',
      amountMinor: 43300,
      idempotencyKey: nextUniqueSuffix('t2-dbl-web'),
    });
    const payId = String(up.data.id);

    await loginFinanceInBrowser(page);
    await page.locator('aside').getByRole('link', { name: /payment checks/i }).click();
    await page.waitForURL(/\/payments/);
    const row = page.locator('tr', { hasText: '₹433.00' }).first();
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /^check$/i }).click();
    await page.getByRole('button', { name: /approve payment/i }).click();
    await expect(page.locator('tr', { hasText: '₹433.00' }).first()).toContainText(/approved/i);

    const openDrawer = page.locator('[role="dialog"]');
    if ((await openDrawer.count()) > 0) {
      const closeBtn = openDrawer.getByRole('button', { name: /close/i }).first();
      if ((await closeBtn.count()) > 0) {
        await closeBtn.click();
        await expect(openDrawer).toHaveCount(0);
      }
    }

    // Re-open reviewed receipt and confirm UI blocks a second approval
    await page.locator('tr', { hasText: '₹433.00' }).first().getByRole('button', { name: /^check$/i }).click();
    const approveBtn = page.getByRole('button', { name: /approve payment/i });
    const btnCount = await approveBtn.count();
    if (btnCount > 0) {
      await expect(approveBtn).toBeDisabled();
    } else {
      expect(btnCount).toBe(0);
    }

    // Also verify server-side duplicate approval returns 409 Conflict without double-crediting balance
    const { client: finApi } = await loginAsRole('FINANCE', 'web');
    const secondApprove = await finApi.post(`/p2p-payments/${payId}/approve`);
    assertErrorEnvelope(secondApprove, 409, 'T2-F14-06-dup');

    const my = await consumerClient.get<{ balanceSummary: { balanceMinor: number } }>('/p2p-payments/my');
    expect(my.data.balanceSummary.balanceMinor).toBe(prevBalance + 43300);
    telemetry.assertClean('T2-F14-06');
  });
});
