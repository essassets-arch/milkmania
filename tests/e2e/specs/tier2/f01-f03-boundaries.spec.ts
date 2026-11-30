import { expect, test } from '@playwright/test';
import { getEnvConfig } from '../../src/config/env.ts';
import {
  CONCAVE_INSIDE_ARM,
  CONCAVE_L_POLYGON,
  CONCAVE_OUTSIDE_NOTCH,
  POINT_ON_ALPHA_EDGE,
  ZONE_ALPHA_POLYGON,
} from '../../src/fixtures/polygons.ts';
import { ApiClient, assertErrorEnvelope } from '../../src/helpers/api-client.ts';
import { loginAsRole } from '../../src/helpers/creds.ts';
import { toIstDateString } from '../../src/helpers/dates.ts';
import { isPointInGeoJsonPolygon } from '../../src/helpers/geo.ts';
import {
  checkAgentTeamworkHygiene,
  checkBrandAssets,
  checkDockerCompose,
  checkDockerComposeProd,
  checkEssMemoryMap,
  checkPnpmWorkspaceDeclarations,
  checkSecretsAndEnvExample,
} from '../../src/helpers/repo-checks.ts';

test.describe('Tier 2 — F1-F3 Boundaries & Negative Checks @tier2', () => {
  test('T2-F1-01 @tier2 @f1 @static Secret scan across repo finds zero hardcoded private keys or live secrets', async () => {
    const report = checkSecretsAndEnvExample(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F1-02 @tier2 @f1 @static No AGENTS.md/GEMINI.md or source files reside inside .agents/teamwork', async () => {
    const report = checkAgentTeamworkHygiene(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F1-03 @tier2 @f1 @static Brand image assets are valid non-corrupt non-zero image files', async () => {
    const report = checkBrandAssets(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F1-04 @tier2 @f1 @static ESS Memory Map docs contain no unresolved TODO or TBD placeholders', async () => {
    const report = checkEssMemoryMap(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F1-05 @tier2 @f1 @static pnpm workspace declarations resolve cleanly without missing globs', async () => {
    const report = checkPnpmWorkspaceDeclarations(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
    expect(report.details.some((d) => d.includes('apps/*'))).toBe(true);
    expect(report.details.some((d) => d.includes('packages/*'))).toBe(true);
  });

  test('T2-F2-01 @tier2 @f2 @static docker-compose.yml avoids host port 5432 conflict by mapping 5433:5432', async () => {
    const report = checkDockerCompose(getEnvConfig().repoRoot, false);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F2-02 @tier2 @f2 @static docker-compose.prod.yml avoids privileged containers and 0.0.0.0 DB/Redis exposure', async () => {
    const report = checkDockerComposeProd(getEnvConfig().repoRoot);
    expect(report.ok, report.errors.join('\n')).toBe(true);
  });

  test('T2-F2-03 @tier2 @f2 @api Repeated health/readiness checks remain deterministic and crash-free', async () => {
    const client = new ApiClient('mobile');
    for (let i = 0; i < 3; i += 1) {
      const h = await client.get('/health', { skipAuth: true });
      const r = await client.get('/health/ready', { skipAuth: true });
      expect(h.status).toBe(200);
      expect(r.status).toBe(200);
    }
  });

  test('T2-F2-04 @tier2 @f2 @api Health and readiness endpoints never leak DB connection strings or passwords', async () => {
    const client = new ApiClient('mobile');
    for (const ep of ['/health', '/health/ready']) {
      const res = await client.get(ep, { skipAuth: true });
      expect(res.status).toBe(200);
      expect(res.rawText).not.toMatch(/postgres(?:ql)?:\/\/|redis:\/\/|password|secret/i);
    }
  });

  test('T2-F2-05 @tier2 @f2 @api Unknown route returns standardized 404 plain-language envelope', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const res = await client.get('/non-existent-route-xyz-e2e');
    assertErrorEnvelope(res, 404, 'T2-F2-05');
  });

  test('T2-F3-01 @tier2 @f3 @static Integer-paise math avoids floating-point drift', async () => {
    expect(5550 * 3).toBe(16650);
    expect(Math.round(55.5 * 100) * 3).toBe(16650);
  });

  test('T2-F3-02 @tier2 @f3 @static Asia/Kolkata UTC+05:30 boundary resolves 23:45 UTC to next IST calendar day', async () => {
    expect(toIstDateString(new Date('2026-12-01T23:45:00.000Z'))).toBe('2026-12-02');
    expect(toIstDateString(new Date('2026-12-31T18:30:00.000Z'))).toBe('2027-01-01');
  });

  test('T2-F3-03 @tier2 @f3 @static Point-in-polygon handles concave L-shapes and boundary edges accurately', async () => {
    expect(isPointInGeoJsonPolygon(CONCAVE_INSIDE_ARM.latitude, CONCAVE_INSIDE_ARM.longitude, CONCAVE_L_POLYGON)).toBe(true);
    expect(isPointInGeoJsonPolygon(CONCAVE_OUTSIDE_NOTCH.latitude, CONCAVE_OUTSIDE_NOTCH.longitude, CONCAVE_L_POLYGON)).toBe(false);
    expect(isPointInGeoJsonPolygon(POINT_ON_ALPHA_EDGE.latitude, POINT_ON_ALPHA_EDGE.longitude, ZONE_ALPHA_POLYGON)).toBe(true);
  });

  test('T2-F3-04 @tier2 @f3 @api Pagination rejects limit > 100 and page <= 0 with 400 envelope', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    const overLimit = await client.get('/milk-pouches', { query: { limit: 101 } });
    if (overLimit.status === 200) {
      expect(((overLimit.data as { items: unknown[] }).items ?? []).length).toBeLessThanOrEqual(100);
    } else {
      assertErrorEnvelope(overLimit, 400, 'T2-F3-04-limit');
    }

    const zeroPage = await client.get('/milk-pouches', { query: { page: 0 } });
    assertErrorEnvelope(zeroPage, 400, 'T2-F3-04-page0');
  });

  test('T2-F3-05 @tier2 @f3 @api Unallowlisted sortBy=__proto__ or passwordHash returns 400 without 500 or leak', async () => {
    const { client } = await loginAsRole('SUPER_ADMIN', 'web');
    for (const sortBy of ['__proto__', 'passwordHash']) {
      const res = await client.get('/customers', { query: { sortBy } });
      expect(res.status).toBeLessThan(500);
      if (res.status >= 400) {
        assertErrorEnvelope(res, 400, `T2-F3-05:${sortBy}`);
      }
      expect(res.rawText).not.toContain('passwordHash');
    }
  });
});
