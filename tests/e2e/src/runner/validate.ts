import assert from 'node:assert/strict';
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createStubValidateRepo,
  removeStubValidateRepo,
  startContractStubServers,
} from '../fixtures/contract-stub.ts';
import {
  CONCAVE_INSIDE_ARM,
  CONCAVE_L_POLYGON,
  CONCAVE_OUTSIDE_NOTCH,
  POINT_INSIDE_ALPHA,
  POINT_ON_ALPHA_EDGE,
  POINT_OUTSIDE_ALL,
  TOO_FEW_VERTICES_POLYGON,
  UNCLOSED_POLYGON,
  ZONE_ALPHA_LEAFLET_RING,
  ZONE_ALPHA_POLYGON,
} from '../fixtures/polygons.ts';
import { assertPlainLanguageText, auditPlainLanguageText } from '../helpers/copy-audit.ts';
import { buildLeaveRange3rdTo7th, listDatesInRange, toIstDateString } from '../helpers/dates.ts';
import {
  findInteriorPointInGeoJsonPolygon,
  geoJsonToLeafletRing,
  isClosedPolygonRing,
  isPointInGeoJsonPolygon,
  leafletToGeoJsonPolygon,
} from '../helpers/geo.ts';
import {
  corruptPng,
  createValidJpegBuffer,
  createValidPngBuffer,
  createValidWebpBuffer,
  oversizedPng,
  spoofedExeAsPng,
  spoofedSvgAsPng,
} from '../helpers/media.ts';
import { checkSecretsAndEnvExample } from '../helpers/repo-checks.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const E2E_ROOT = join(__dirname, '..', '..');

function runUnitSelfChecks(): void {
  console.log('[validate] Step 3: Running deterministic helper unit checks...');

  // Media magic bytes & sizes
  const png = createValidPngBuffer();
  assert.equal(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), true);
  assert.equal(png.includes(Buffer.from('IHDR')), true);
  assert.equal(png.includes(Buffer.from('IEND')), true);

  const jpg = createValidJpegBuffer();
  assert.equal(jpg[0], 0xff);
  assert.equal(jpg[1], 0xd8);
  assert.equal(jpg[jpg.length - 2], 0xff);
  assert.equal(jpg[jpg.length - 1], 0xd9);

  const webp = createValidWebpBuffer();
  assert.equal(webp.subarray(0, 4).toString('ascii'), 'RIFF');
  assert.equal(webp.subarray(8, 12).toString('ascii'), 'WEBP');
  assert.equal(webp.subarray(12, 16).toString('ascii'), 'VP8L');

  assert.equal(spoofedExeAsPng().subarray(0, 2).toString('ascii'), 'MZ');
  assert.equal(spoofedSvgAsPng().toString('utf8').includes('<svg'), true);
  assert.equal(corruptPng().includes(Buffer.from('IEND')), false);
  assert.ok(oversizedPng().length > 5 * 1024 * 1024);

  // Geo conversion & ray-casting
  const converted = leafletToGeoJsonPolygon(ZONE_ALPHA_LEAFLET_RING);
  assert.equal(isClosedPolygonRing(converted), true);
  assert.equal(geoJsonToLeafletRing(converted).length, 5);
  assert.equal(isClosedPolygonRing(UNCLOSED_POLYGON), false);
  assert.equal(isClosedPolygonRing(TOO_FEW_VERTICES_POLYGON), false);
  assert.equal(isPointInGeoJsonPolygon(POINT_INSIDE_ALPHA.latitude, POINT_INSIDE_ALPHA.longitude, ZONE_ALPHA_POLYGON), true);
  assert.equal(isPointInGeoJsonPolygon(POINT_ON_ALPHA_EDGE.latitude, POINT_ON_ALPHA_EDGE.longitude, ZONE_ALPHA_POLYGON), true);
  assert.equal(isPointInGeoJsonPolygon(POINT_OUTSIDE_ALL.latitude, POINT_OUTSIDE_ALL.longitude, ZONE_ALPHA_POLYGON), false);
  assert.equal(isPointInGeoJsonPolygon(CONCAVE_INSIDE_ARM.latitude, CONCAVE_INSIDE_ARM.longitude, CONCAVE_L_POLYGON), true);
  assert.equal(isPointInGeoJsonPolygon(CONCAVE_OUTSIDE_NOTCH.latitude, CONCAVE_OUTSIDE_NOTCH.longitude, CONCAVE_L_POLYGON), false);
  const alphaInterior = findInteriorPointInGeoJsonPolygon(ZONE_ALPHA_POLYGON);
  assert.ok(alphaInterior !== null);
  assert.equal(isPointInGeoJsonPolygon(alphaInterior.latitude, alphaInterior.longitude, ZONE_ALPHA_POLYGON), true);
  const concaveInterior = findInteriorPointInGeoJsonPolygon(CONCAVE_L_POLYGON);
  assert.ok(concaveInterior !== null);
  assert.equal(isPointInGeoJsonPolygon(concaveInterior.latitude, concaveInterior.longitude, CONCAVE_L_POLYGON), true);

  // IST midnight boundary: 2026-12-01T23:45:00Z -> 2026-12-02 05:15 IST
  assert.equal(toIstDateString(new Date('2026-12-01T23:45:00.000Z')), '2026-12-02');
  const range = buildLeaveRange3rdTo7th(2026, 12);
  assert.deepEqual(listDatesInRange(range.startDate, range.endDate), [
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
    '2026-12-06',
    '2026-12-07',
  ]);

  // Plain-language copy audit (including spaced currency prefixes vs raw HTTP status codes)
  assertPlainLanguageText('Milk pack price is ₹500 for 500ml Desi Cow Ghee. Waiting for Approval.', 'valid-copy');
  assert.equal(auditPlainLanguageText('Total ₹ 500', 'unit').ok, true);
  assert.equal(auditPlainLanguageText('Total Rs. 500', 'unit').ok, true);
  assert.equal(auditPlainLanguageText('Total INR 500', 'unit').ok, true);
  assert.equal(auditPlainLanguageText('Pay Rs. 401 or ₹403 today.', 'unit').ok, true);
  assert.equal(auditPlainLanguageText('Server returned 500', 'unit').ok, false);
  for (const bad of [
    'Customer is PENDING_APPROVAL',
    'Please provide GeoJSON coordinates',
    'Error 500 occurred while saving UUID',
    'RBAC forbidden 403',
    'P2P receipt status OVERRIDE_APPROVED',
  ]) {
    const res = auditPlainLanguageText(bad, 'negative-copy');
    assert.equal(res.ok, false, `Expected copy audit failure for: ${bad}`);
  }

  // .env.example secret detection regression (placeholder DB URL must not mask private key or secondary DB secret)
  const tmpSecretsRepo = join(E2E_ROOT, `.tmp-validate-secrets-${process.pid}`);
  try {
    mkdirSync(tmpSecretsRepo, { recursive: true });
    writeFileSync(
      join(tmpSecretsRepo, '.env.example'),
      [
        'DATABASE_URL=postgresql://user:change_me@localhost:5433/milkmania',
        'REDIS_URL=redis://localhost:6379',
        'JWT_ACCESS_SECRET=replace_with_access_secret',
        'JWT_REFRESH_SECRET=replace_with_refresh_secret',
        'RSA_KEY=-----BEGIN RSA PRIVATE KEY-----',
      ].join('\n'),
    );
    const keyReport = checkSecretsAndEnvExample(tmpSecretsRepo);
    assert.equal(keyReport.ok, false, 'Expected .env.example with change_me + RSA PRIVATE KEY to fail');

    writeFileSync(
      join(tmpSecretsRepo, '.env.example'),
      [
        'DATABASE_URL=postgresql://user:change_me@localhost:5433/milkmania',
        'REPLICA_DATABASE_URL=postgresql://admin:SuperSecret99@prod.db:5432/milkmania',
        'REDIS_URL=redis://localhost:6379',
        'JWT_ACCESS_SECRET=replace_with_access_secret',
        'JWT_REFRESH_SECRET=replace_with_refresh_secret',
      ].join('\n'),
    );
    const multiDbReport = checkSecretsAndEnvExample(tmpSecretsRepo);
    assert.equal(multiDbReport.ok, false, 'Expected .env.example with change_me + real second DB password to fail');

    writeFileSync(
      join(tmpSecretsRepo, '.env.example'),
      [
        'DATABASE_URL=postgresql://user:change_me@localhost:5433/milkmania',
        'REDIS_URL=redis://localhost:6379',
        'JWT_ACCESS_SECRET=replace_with_access_secret',
        'JWT_REFRESH_SECRET=replace_with_refresh_secret',
      ].join('\n'),
    );
    const cleanEnvReport = checkSecretsAndEnvExample(tmpSecretsRepo);
    assert.equal(cleanEnvReport.ok, true, `Expected clean .env.example to pass, got: ${cleanEnvReport.errors.join(', ')}`);
  } finally {
    rmSync(tmpSecretsRepo, { recursive: true, force: true });
  }
  console.log('[validate] Step 3 passed.');
}

function runListCountGate(): void {
  console.log('[validate] Step 2: Verifying Playwright test discovery & tier counts...');
  const raw = execSync('pnpm exec playwright test --list --reporter=json', {
    cwd: E2E_ROOT,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const parsed = JSON.parse(raw) as {
    suites?: Array<{
      title?: string;
      file?: string;
      suites?: unknown[];
      specs?: Array<{ file?: string; tests?: Array<{ projectName?: string }> }>;
    }>;
  };

  let total = 0;
  const tierCounts: Record<string, number> = { tier1: 0, tier2: 0, tier3: 0, tier4: 0, tier5: 0 };

  function walk(node: {
    title?: string;
    file?: string;
    suites?: unknown[];
    specs?: Array<{ file?: string; tests?: Array<{ projectName?: string }> }>;
  }): void {
    if (Array.isArray(node.specs)) {
      for (const spec of node.specs) {
        total += 1;
        const projFromTest = spec.tests?.[0]?.projectName;
        const filePath = (spec.file ?? node.file ?? '').replace(/\\/g, '/');
        const projFromFile = ['tier1', 'tier2', 'tier3', 'tier4', 'tier5'].find((t) => filePath.includes(`${t}/`));
        const proj = projFromTest ?? projFromFile;
        if (proj && proj in tierCounts) {
          tierCounts[proj] = (tierCounts[proj] ?? 0) + 1;
        }
      }
    }
    if (Array.isArray(node.suites)) {
      for (const child of node.suites) {
        walk(child as typeof node);
      }
    }
  }

  for (const s of parsed.suites ?? []) {
    walk(s);
  }

  console.log(
    `[validate] Discovered tests -> total=${total}, tier1=${tierCounts.tier1}, tier2=${tierCounts.tier2}, tier3=${tierCounts.tier3}, tier4=${tierCounts.tier4}, tier5=${tierCounts.tier5}`,
  );
  assert.ok(tierCounts.tier1! >= 80, `Expected tier1 >= 80, got ${tierCounts.tier1}`);
  assert.ok(tierCounts.tier2! >= 80, `Expected tier2 >= 80, got ${tierCounts.tier2}`);
  assert.ok(tierCounts.tier3! >= 16, `Expected tier3 >= 16, got ${tierCounts.tier3}`);
  assert.ok(tierCounts.tier4! >= 8, `Expected tier4 >= 8, got ${tierCounts.tier4}`);
  assert.ok(tierCounts.tier5! >= 7, `Expected tier5 >= 7, got ${tierCounts.tier5}`);
  assert.ok(total >= 191, `Expected total >= 191, got ${total}`);
  console.log('[validate] Step 2 passed.');
}

async function main(): Promise<void> {
  console.log('[validate] Step 1: Running TypeScript check (tsc --noEmit)...');
  execSync('pnpm exec tsc --noEmit', { cwd: E2E_ROOT, stdio: 'inherit' });
  console.log('[validate] Step 1 passed.');

  runListCountGate();
  runUnitSelfChecks();

  console.log('[validate] Step 4: Starting ephemeral contract-stub servers & temp repo...');
  const tmpRepo = join(E2E_ROOT, `.tmp-validate-repo-${process.pid}`);
  createStubValidateRepo(tmpRepo);
  const stub = await startContractStubServers();
  console.log(
    `[validate] Contract-stub running: API=${stub.apiUrl}, Admin=${stub.adminUrl}, Finance=${stub.financeUrl}`,
  );

  let cleaned = false;
  let activeChild: ReturnType<typeof spawn> | null = null;
  const cleanup = async (): Promise<void> => {
    if (cleaned) return;
    cleaned = true;
    if (activeChild && !activeChild.killed) {
      activeChild.kill('SIGTERM');
    }
    await stub.close();
    removeStubValidateRepo(tmpRepo);
    console.log('[validate] Cleaned up ephemeral servers and .tmp-validate-repo.');
  };

  const onSignal = (signal: NodeJS.Signals): void => {
    console.warn(`[validate] Received ${signal}, cleaning up...`);
    void cleanup().finally(() => process.exit(130));
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    const extraArgs = process.argv.slice(2);
    const exitCode = await new Promise<number>((resolve, reject) => {
      const child = spawn('pnpm', ['exec', 'playwright', 'test', ...extraArgs], {
        cwd: E2E_ROOT,
        stdio: 'inherit',
        shell: process.platform === 'win32',
        env: {
          ...process.env,
          E2E_API_URL: stub.apiUrl,
          E2E_ADMIN_URL: stub.adminUrl,
          E2E_FINANCE_URL: stub.financeUrl,
          E2E_REPO_ROOT: tmpRepo,
          E2E_STUB_MODE: '1',
          E2E_MOCK_MAP_TILES: '1',
        },
      });
      activeChild = child;
      child.on('error', reject);
      child.on('close', (code) => resolve(code ?? 1));
    });
    if (exitCode !== 0) {
      throw new Error(`Playwright validation failed with exit code ${exitCode}`);
    }
    console.log('[validate] Step 4 passed: 100% of Playwright specs passed against contract-stub!');
  } finally {
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
    await cleanup();
  }
}

main().catch((err) => {
  console.error('[validate] FAILED:', err);
  process.exit(1);
});
