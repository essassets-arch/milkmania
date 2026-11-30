import type { Cookie, Page } from '@playwright/test';
import { getEnvConfig } from '../config/env.ts';
import { resolveRoleCredentials } from './creds.ts';
import { createValidPngBuffer } from './media.ts';

export interface PageTelemetry {
  consoleErrors: string[];
  pageErrors: string[];
  sameOrigin5xx: string[];
  assertClean: (context: string) => void;
}

export interface PageTelemetryOptions {
  allowHttpStatusConsoleErrors?: number[];
}

export async function attachPageTelemetry(
  page: Page,
  ownOrigins: string[],
  options: PageTelemetryOptions = {},
): Promise<PageTelemetry> {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  const sameOrigin5xx: string[] = [];
  const env = getEnvConfig();
  const allowedStatuses = new Set(options.allowHttpStatusConsoleErrors ?? []);

  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore third-party OSM tile noise if external tiles are blocked offline
      if (/tile\.openstreetmap\.org/i.test(txt)) {
        return;
      }
      if (allowedStatuses.size > 0) {
        const statusMatch = /Failed to load resource:\s+the server responded with a status of\s+(\d{3})\b/i.exec(txt);
        if (statusMatch && allowedStatuses.has(Number(statusMatch[1]))) {
          return;
        }
      }
      consoleErrors.push(txt);
    }
  });

  page.on('pageerror', (err) => {
    pageErrors.push(err.message);
  });

  page.on('response', (res) => {
    const url = res.url();
    const isOwn = ownOrigins.some((origin) => url.startsWith(origin));
    if (isOwn && res.status() >= 500) {
      sameOrigin5xx.push(`${res.status()} ${url}`);
    }
  });

  if (env.mockMapTiles) {
    const tilePng = createValidPngBuffer();
    await page.route('**/*tile.openstreetmap.org/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'image/png',
        body: tilePng,
      });
    });
  }

  return {
    consoleErrors,
    pageErrors,
    sameOrigin5xx,
    assertClean(context: string) {
      const issues: string[] = [];
      if (consoleErrors.length > 0) {
        issues.push(`Console errors: ${consoleErrors.join(' | ')}`);
      }
      if (pageErrors.length > 0) {
        issues.push(`Page errors: ${pageErrors.join(' | ')}`);
      }
      if (sameOrigin5xx.length > 0) {
        issues.push(`Same-origin 5xx responses: ${sameOrigin5xx.join(' | ')}`);
      }
      if (issues.length > 0) {
        throw new Error(`[${context}] Browser health check failed:\n${issues.join('\n')}`);
      }
    },
  };
}

export async function drawZonePolygon(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  offsets: Array<[number, number]> = [
    [80, 80],
    [200, 80],
    [200, 200],
    [80, 200],
  ],
): Promise<void> {
  await page.locator('.leaflet-pm-icon-polygon').click();
  for (const [dx, dy] of offsets) {
    await page.mouse.click(box.x + dx, box.y + dy);
  }
  const [firstDx, firstDy] = offsets[0]!;
  await page.mouse.click(box.x + firstDx, box.y + firstDy);
  const finishBtn = page
    .locator('.leaflet-pm-action-finish, .leaflet-pm-actions-container a:has-text("Finish")')
    .first();
  if (await finishBtn.isVisible().catch(() => false)) {
    await finishBtn.click();
  }
}

const adminCookieCache = new Map<string, Cookie[]>();
const financeCookieCache = new Map<string, Cookie[]>();

export function isPanelLandingUrl(url: URL): boolean {
  return url.pathname === '/' || url.pathname === '/dashboard';
}

export async function loginAdminInBrowser(page: Page): Promise<void> {
  const env = getEnvConfig();
  const cached = adminCookieCache.get(env.adminUrl);
  if (cached && cached.length > 0) {
    await page.context().clearCookies();
    await page.context().addCookies(cached);
    await page.goto(`${env.adminUrl}/`, { waitUntil: 'networkidle' });
    if (isPanelLandingUrl(new URL(page.url()))) {
      return;
    }
    adminCookieCache.delete(env.adminUrl);
  }

  await page.context().clearCookies();
  const creds = resolveRoleCredentials('SUPER_ADMIN');
  await page.goto(`${env.adminUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isPanelLandingUrl);
  await page.waitForLoadState('networkidle');
  adminCookieCache.set(env.adminUrl, await page.context().cookies());
}

export async function loginFinanceInBrowser(page: Page): Promise<void> {
  const env = getEnvConfig();
  const cached = financeCookieCache.get(env.financeUrl);
  if (cached && cached.length > 0) {
    await page.context().clearCookies();
    await page.context().addCookies(cached);
    await page.goto(`${env.financeUrl}/`, { waitUntil: 'networkidle' });
    if (isPanelLandingUrl(new URL(page.url()))) {
      return;
    }
    financeCookieCache.delete(env.financeUrl);
  }

  await page.context().clearCookies();
  const creds = resolveRoleCredentials('FINANCE');
  await page.goto(`${env.financeUrl}/login`);
  await page.getByLabel(/email|phone|identifier/i).fill(creds.identifier);
  await page.getByLabel(/^password$/i).fill(creds.password);
  await page.getByRole('button', { name: /sign in|log in/i }).click();
  await page.waitForURL(isPanelLandingUrl);
  await page.waitForLoadState('networkidle');
  financeCookieCache.set(env.financeUrl, await page.context().cookies());
}
