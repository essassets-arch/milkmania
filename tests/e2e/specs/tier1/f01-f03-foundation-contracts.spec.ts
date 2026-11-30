import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import { ZONE_ALPHA_LEAFLET_RING, ZONE_ALPHA_POLYGON, POINT_INSIDE_ALPHA } from '../../src/fixtures/polygons.ts';
import { ApiClient, assertErrorEnvelope, assertPaginationEnvelope } from '../../src/helpers/api-client.ts';
import { assertPlainLanguageText, auditPlainLanguageText } from '../../src/helpers/copy-audit.ts';
import { extractUserFromPayload, loginAsRole } from '../../src/helpers/creds.ts';
import { buildLeaveRange3rdTo7th, listDatesInRange, toIstDateString } from '../../src/helpers/dates.ts';
import { geoJsonToLeafletRing, isClosedPolygonRing, isPointInGeoJsonPolygon, leafletToGeoJsonPolygon } from '../../src/helpers/geo.ts';
import {
  checkBrandAssetFiles,
  checkBrandTokensAndMotto,
  checkDockerCompose,
  checkEssMemoryMap,
  checkMonorepoLayout,
  checkPrismaAndSeed,
  checkSecretsAndEnvExample,
  checkSharedPackageContracts,
} from '../../src/helpers/repo-checks.ts';

test.describe('Tier 1 — F1-F3 Foundation & Shared Contracts @tier1', () => {
  test('T1-F1-01 @tier1 @f1 @static Root monorepo layout exists', async () => {
    const report = checkMonorepoLayout(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F1-02 @tier1 @f1 @static Mandatory ESS Memory Map files exist and are non-empty', async () => {
    const report = checkEssMemoryMap(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F1-03 @tier1 @f1 @static Organic HILLS Gaay Mata brand assets exist and are valid images', async () => {
    const report = checkBrandAssetFiles(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
    expect(report.details.some((d) => d.includes('Valid brand asset'))).toBe(true);
  });

  test('T1-F1-04 @tier1 @f1 @static Brand tokens define Organic HILLS palette and motto', async () => {
    const report = checkBrandTokensAndMotto(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
    const joined = report.details.join('\n').toUpperCase();
    for (const hex of ['#0E7A3E', '#4A3525', '#FAF8F4']) {
      expect(joined).toContain(hex);
    }
    expect(report.details.join('\n')).toContain('सर्वे संतु निरामया');
  });

  test('T1-F1-05 @tier1 @f1 @static .env.example documents required variables without real secrets', async () => {
    const report = checkSecretsAndEnvExample(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F2-01 @tier1 @f2 @static Docker compose configures postgres 5433:5432, redis 6379, api 4000 with healthchecks', async () => {
    const report = checkDockerCompose(getEnvConfig().repoRoot, true);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F2-02 @tier1 @f2 @api GET /api/v1/health is public and returns 200 OK', async () => {
    const client = new ApiClient('mobile');
    const res = await client.get<Record<string, unknown>>('/health', { skipAuth: true });
    expect(res.status).toBe(200);
    expect(res.data).toBeTruthy();
  });

  test('T1-F2-03 @tier1 @f2 @api GET /api/v1/health/ready confirms PostgreSQL and Redis readiness', async () => {
    const client = new ApiClient('mobile');
    const res = await client.get<Record<string, unknown>>('/health/ready', { skipAuth: true });
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.data).toLowerCase()).toContain('ready');
  });

  test('T1-F2-04 @tier1 @f2 @static Prisma schema, migrations, and deterministic seed roles exist', async () => {
    const report = checkPrismaAndSeed(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T1-F2-05 @tier1 @f2 @api Seeded accounts across all 4 roles authenticate cleanly', async () => {
    for (const role of ['SUPER_ADMIN', 'FINANCE', 'DELIVERY_BOY', 'CONSUMER'] as const) {
      const session = await loginAsRole(role, role === 'SUPER_ADMIN' || role === 'FINANCE' ? 'web' : 'mobile');
      const me = await session.client.get<Record<string, unknown>>('/auth/me');
      expect(me.status).toBe(200);
      expect(extractUserFromPayload(me.data).role).toBe(role);
    }
  });

  test('T1-F3-01 @tier1 @f3 @static Shared package contracts, paise math, and IST helpers validate cleanly', async () => {
    const report = checkSharedPackageContracts(getEnvConfig().repoRoot, true);
    expect(report.ok, report.errors.join('\n')).toBe(true);
    expect(5550 * 3).toBe(16650);
    expect(toIstDateString(new Date('2026-12-01T10:00:00.000Z'))).toBe('2026-12-01');
    const range = buildLeaveRange3rdTo7th(2026, 12);
    expect(listDatesInRange(range.startDate, range.endDate)).toHaveLength(5);
  });

  test('T1-F3-02 @tier1 @f3 @static Geo converters translate Leaflet [lat,lng] and GeoJSON [lng,lat] closed rings', async () => {
    const poly = leafletToGeoJsonPolygon(ZONE_ALPHA_LEAFLET_RING);
    expect(isClosedPolygonRing(poly)).toBe(true);
    expect(isPointInGeoJsonPolygon(POINT_INSIDE_ALPHA.latitude, POINT_INSIDE_ALPHA.longitude, poly)).toBe(true);
    const back = geoJsonToLeafletRing(poly);
    expect(back[0]).toEqual(ZONE_ALPHA_LEAFLET_RING[0]);
    expect(isClosedPolygonRing(ZONE_ALPHA_POLYGON)).toBe(true);
  });

  test('T1-F3-03 @tier1 @f3 @static Plain-language copy validator passes everyday terms and rejects technical jargon', async () => {
    assertPlainLanguageText('Milk Pack Price: ₹70. Status: Waiting for Approval.', 'T1-F3-03');
    const bad = auditPlainLanguageText('Status PENDING_APPROVAL in GeoJSON UUID', 'T1-F3-03-neg');
    expect(bad.ok).toBe(false);
    expect(bad.violations.length).toBeGreaterThanOrEqual(3);
  });

  test('T1-F3-04 @tier1 @f3 @api Representative 400 API error returns standardized plain-language envelope', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await client.post('/zones', { name: '' });
    const env = assertErrorEnvelope(res, 400, 'T1-F3-04');
    expect(env.userMessage.length).toBeGreaterThan(5);
  });

  test('T1-F3-05 @tier1 @f3 @api Paginated list endpoint returns standardized items and meta envelope', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await client.get('/milk-pouches');
    const paged = assertPaginationEnvelope(res, 100, 'T1-F3-05');
    expect(paged.meta.limit).toBe(25);
    expect(paged.meta.page).toBe(1);
  });
});
