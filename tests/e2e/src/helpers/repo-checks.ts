import { execSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { getEnvConfig } from '../config/env.ts';
import { auditPlainLanguageText } from './copy-audit.ts';

export interface CheckReport {
  ok: boolean;
  errors: string[];
  details: string[];
}

function readIfExists(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : '';
}

function walkFiles(dir: string, exts: Set<string>, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git' || entry.name === '.next' || entry.name === 'dist') {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, exts, out);
    } else if (exts.has(extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

export function checkMonorepoLayout(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const requiredPaths = [
    'AGENTS.md',
    'package.json',
    'pnpm-workspace.yaml',
    'turbo.json',
    '.env.example',
    'packages/shared',
    'apps/api',
    'apps/admin-web',
    'apps/finance-web',
    'apps/delivery-app',
    'apps/consumer-app',
    'infra',
  ];

  for (const rel of requiredPaths) {
    const abs = join(repoRoot, rel);
    if (!existsSync(abs)) {
      errors.push(`Missing required monorepo path: ${rel}`);
    } else {
      details.push(`Found ${rel}`);
    }
  }

  return { ok: errors.length === 0, errors, details };
}

export function checkEssMemoryMap(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const docs = [
    'docs/00-MEMORY-MAP.md',
    'docs/01-SCOPE-AND-SOP.md',
    'docs/02-ARCHITECTURE-AND-DATA.md',
    'docs/03-DESIGN-AND-GEOMETRY.md',
    'docs/04-DECISIONS-AND-FIX-LOG.md',
  ];

  for (const doc of docs) {
    const abs = join(repoRoot, doc);
    if (!existsSync(abs)) {
      errors.push(`Missing ESS Memory Map file: ${doc}`);
      continue;
    }
    const content = readFileSync(abs, 'utf8').trim();
    if (content.length < 40) {
      errors.push(`ESS Memory Map file is too short/empty: ${doc}`);
    }
    if (/\b(?:TODO|TBD)\b/.test(content)) {
      errors.push(`Unresolved TODO/TBD found in ${doc}`);
    }
    details.push(`Verified ${doc} (${content.length} chars)`);
  }

  const auditsDir = join(repoRoot, 'docs/audits');
  if (!existsSync(auditsDir)) {
    errors.push('Missing docs/audits directory');
  }

  return { ok: errors.length === 0, errors, details };
}

function isValidImageHeader(filePath: string): boolean {
  const stat = statSync(filePath);
  if (stat.size < 24) return false;
  const buf = readFileSync(filePath);
  const ext = extname(filePath).toLowerCase();
  if (ext === '.png') {
    return buf.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  }
  if (ext === '.jpg' || ext === '.jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8;
  }
  if (ext === '.webp') {
    return buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP';
  }
  if (ext === '.svg') {
    return buf.toString('utf8').includes('<svg');
  }
  return false;
}

export function checkBrandAssetFiles(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];

  const assetDirs = [
    'apps/admin-web/public',
    'apps/finance-web/public',
    'apps/delivery-app/assets',
    'apps/consumer-app/assets',
  ];

  const imgExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);
  for (const dir of assetDirs) {
    const abs = join(repoRoot, dir);
    if (!existsSync(abs)) {
      errors.push(`Missing brand asset directory: ${dir}`);
      continue;
    }
    const imgs = walkFiles(abs, imgExts);
    if (imgs.length === 0) {
      errors.push(`No image assets found inside ${dir}`);
      continue;
    }
    for (const img of imgs) {
      if (!isValidImageHeader(img)) {
        errors.push(`Corrupt or zero-byte brand image asset: ${img}`);
      } else {
        details.push(`Valid brand asset: ${img}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, details };
}

export function checkBrandTokensAndMotto(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];

  const sharedFiles = walkFiles(join(repoRoot, 'packages/shared'), new Set(['.ts', '.tsx', '.json']));
  const designDoc = readIfExists(join(repoRoot, 'docs/03-DESIGN-AND-GEOMETRY.md'));
  const combinedBrandText =
    designDoc + '\n' + sharedFiles.map((f) => readFileSync(f, 'utf8')).join('\n');

  const requiredTokens = ['#0E7A3E', '#4A3525', '#FAF8F4', '#FFFFFF', '#C88A2B'];
  for (const token of requiredTokens) {
    if (!combinedBrandText.toUpperCase().includes(token)) {
      errors.push(`Missing Organic HILLS™ palette token ${token} in packages/shared or design doc`);
    } else {
      details.push(`Verified brand token ${token}`);
    }
  }
  if (!combinedBrandText.includes('सर्वे संतु निरामया')) {
    errors.push('Missing Organic HILLS™ motto "|| सर्वे संतु निरामया ||" in shared tokens or design doc');
  } else {
    details.push('Verified Organic HILLS™ motto "|| सर्वे संतु निरामया ||"');
  }

  return { ok: errors.length === 0, errors, details };
}

export function checkBrandAssets(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const filesReport = checkBrandAssetFiles(repoRoot);
  const tokensReport = checkBrandTokensAndMotto(repoRoot);
  const errors = [...filesReport.errors, ...tokensReport.errors];
  const details = [...filesReport.details, ...tokensReport.details];
  return { ok: errors.length === 0, errors, details };
}

export function checkSecretsAndEnvExample(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];

  const envExamplePath = join(repoRoot, '.env.example');
  if (!existsSync(envExamplePath)) {
    errors.push('Missing .env.example');
  } else {
    const envEx = readFileSync(envExamplePath, 'utf8');
    for (const key of ['DATABASE_URL', 'REDIS_URL']) {
      if (!envEx.includes(key)) {
        errors.push(`.env.example missing documented variable ${key}`);
      }
    }
    const hasJwtSingle = envEx.includes('JWT_SECRET');
    const hasJwtSplit = envEx.includes('JWT_ACCESS_SECRET') && envEx.includes('JWT_REFRESH_SECRET');
    if (!hasJwtSingle && !hasJwtSplit) {
      errors.push('.env.example missing documented JWT secret variables (JWT_SECRET or JWT_ACCESS_SECRET + JWT_REFRESH_SECRET)');
    }
    if (/BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/.test(envEx) || /\bsk_live_[A-Za-z0-9]{16,}\b/.test(envEx)) {
      errors.push('.env.example appears to contain a real private key or live API secret');
    }
    const dbUrlRegex = /postgres(?:ql)?:\/\/[^:\s]+:([^@<\s{]+)@/gi;
    let dbMatch: RegExpExecArray | null = dbUrlRegex.exec(envEx);
    while (dbMatch !== null) {
      const password = dbMatch[1] ?? '';
      if (!/change_me|example|placeholder/i.test(password)) {
        errors.push('.env.example appears to contain a real database credential');
        break;
      }
      dbMatch = dbUrlRegex.exec(envEx);
    }
    details.push('Verified .env.example');
  }

  const scanDirs = ['docs', 'packages', 'apps'];
  const textExts = new Set(['.ts', '.tsx', '.js', '.json', '.md', '.yml', '.yaml', '.prisma']);
  for (const dir of scanDirs) {
    const files = walkFiles(join(repoRoot, dir), textExts);
    for (const f of files) {
      const content = readFileSync(f, 'utf8');
      if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/.test(content)) {
        errors.push(`Private key found in tracked source file: ${f}`);
      }
      if (/\bsk_live_[A-Za-z0-9]{16,}\b/.test(content)) {
        errors.push(`Live API secret key found in ${f}`);
      }
    }
  }

  return { ok: errors.length === 0, errors, details };
}

export function checkAgentTeamworkHygiene(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];

  // Ensure no AGENTS.md or GEMINI.md exists inside .agents/teamwork or tests/e2e
  const agentsDir = join(repoRoot, '.agents/teamwork');
  if (existsSync(agentsDir)) {
    const forbidden = walkFiles(agentsDir, new Set(['.md', '.ts', '.tsx', '.js']));
    for (const file of forbidden) {
      if (file.endsWith('AGENTS.md') || file.endsWith('GEMINI.md')) {
        errors.push(`Forbidden rule filename inside .agents/teamwork: ${file}`);
      }
      if (!file.endsWith('.md')) {
        errors.push(`Source/test file placed inside .agents/teamwork: ${file}`);
      }
    }
  }
  const e2eAgents = join(repoRoot, 'tests/e2e/AGENTS.md');
  const e2eGemini = join(repoRoot, 'tests/e2e/GEMINI.md');
  if (existsSync(e2eAgents) || existsSync(e2eGemini)) {
    errors.push('Forbidden AGENTS.md/GEMINI.md inside tests/e2e');
  }
  details.push('Verified .agents/teamwork and tests/e2e rule filename hygiene');
  return { ok: errors.length === 0, errors, details };
}

export function checkPnpmWorkspaceDeclarations(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];

  const workspaceYaml = readIfExists(join(repoRoot, 'pnpm-workspace.yaml'));
  if (!workspaceYaml.includes('apps/*') || !workspaceYaml.includes('packages/*')) {
    errors.push('pnpm-workspace.yaml must declare apps/* and packages/*');
  }
  for (const dir of ['apps', 'packages']) {
    const abs = join(repoRoot, dir);
    if (!existsSync(abs)) {
      errors.push(`Missing workspace directory: ${dir}`);
      continue;
    }
    const entries = readdirSync(abs, { withFileTypes: true }).filter((e) => e.isDirectory());
    if (entries.length === 0) {
      errors.push(`Workspace glob ${dir}/* has no packages`);
    } else {
      details.push(`Resolved ${entries.length} workspace entries in ${dir}/*`);
    }
  }
  return { ok: errors.length === 0, errors, details };
}

export function checkWorkspaceAndAgentHygiene(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const a = checkAgentTeamworkHygiene(repoRoot);
  const b = checkPnpmWorkspaceDeclarations(repoRoot);
  const errors = [...a.errors, ...b.errors];
  const details = [...a.details, ...b.details];
  return { ok: errors.length === 0, errors, details };
}

export function checkDockerComposeProd(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const prodPath = join(repoRoot, 'infra/docker-compose.prod.yml');
  if (!existsSync(prodPath)) {
    errors.push('Missing infra/docker-compose.prod.yml');
    return { ok: false, errors, details };
  }
  const prodYml = readFileSync(prodPath, 'utf8');
  if (/privileged:\s*true/i.test(prodYml)) {
    errors.push('infra/docker-compose.prod.yml must not enable privileged: true');
  }
  if (/0\.0\.0\.0:5432|0\.0\.0\.0:6379/.test(prodYml)) {
    errors.push('infra/docker-compose.prod.yml must not expose DB/Redis on 0.0.0.0');
  }
  details.push('Verified infra/docker-compose.prod.yml hardening');
  return { ok: errors.length === 0, errors, details };
}

export function checkDockerCompose(repoRoot = getEnvConfig().repoRoot, runCli = true): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const composePath = join(repoRoot, 'infra/docker-compose.yml');
  if (!existsSync(composePath)) {
    errors.push('Missing infra/docker-compose.yml');
    return { ok: false, errors, details };
  }
  const yml = readFileSync(composePath, 'utf8');
  const hasSafe5433 = /(?:POSTGRES_HOST_PORT:-5433\}?:5432|5433:5432)/.test(yml);
  if (/(?:^|[\s"':])5432:5432(?:$|[\s"'])/.test(yml)) {
    errors.push('infra/docker-compose.yml hardcodes 5432:5432 instead of avoiding host PostgreSQL via 5433:5432');
  }
  if (!hasSafe5433) {
    errors.push('infra/docker-compose.yml must map PostgreSQL host port 5433:5432 (or ${POSTGRES_HOST_PORT:-5433}:5432)');
  }
  if (!yml.includes('6379')) {
    errors.push('infra/docker-compose.yml must configure Redis port 6379');
  }
  if (!yml.includes('4000')) {
    errors.push('infra/docker-compose.yml must configure API port 4000');
  }
  if (!yml.includes('healthcheck')) {
    errors.push('infra/docker-compose.yml must define service healthchecks');
  }

  const prodCheck = checkDockerComposeProd(repoRoot);
  if (!prodCheck.ok) {
    errors.push(...prodCheck.errors);
  }

  if (runCli && !getEnvConfig().stubMode) {
    try {
      execSync(`docker compose -f "${composePath}" config`, { cwd: repoRoot, stdio: 'pipe' });
      details.push('docker compose config exited 0');
    } catch (err) {
      errors.push(`docker compose config failed: ${(err as Error).message}`);
    }
  }

  return { ok: errors.length === 0, errors, details };
}

export function checkPrismaAndSeed(repoRoot = getEnvConfig().repoRoot): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const schemaPath = join(repoRoot, 'apps/api/prisma/schema.prisma');
  const seedPath = join(repoRoot, 'apps/api/prisma/seed.ts');
  const migrationsDir = join(repoRoot, 'apps/api/prisma/migrations');

  if (!existsSync(schemaPath)) errors.push('Missing apps/api/prisma/schema.prisma');
  if (!existsSync(migrationsDir)) errors.push('Missing apps/api/prisma/migrations directory');
  if (!existsSync(seedPath)) {
    errors.push('Missing apps/api/prisma/seed.ts');
  } else {
    const seed = readFileSync(seedPath, 'utf8');
    for (const role of ['SUPER_ADMIN', 'FINANCE', 'DELIVERY_BOY', 'CONSUMER']) {
      if (!seed.includes(role)) {
        errors.push(`seed.ts missing seeded role ${role}`);
      }
    }
    details.push('Verified prisma schema, migrations, and seed roles');
  }
  return { ok: errors.length === 0, errors, details };
}

export function checkSharedPackageContracts(repoRoot = getEnvConfig().repoRoot, runTsc = true): CheckReport {
  const errors: string[] = [];
  const details: string[] = [];
  const sharedDir = join(repoRoot, 'packages/shared');
  if (!existsSync(sharedDir)) {
    errors.push('Missing packages/shared');
    return { ok: false, errors, details };
  }

  const tsFiles = walkFiles(sharedDir, new Set(['.ts', '.tsx']));
  if (tsFiles.length === 0) {
    errors.push('No TypeScript files found in packages/shared');
    return { ok: false, errors, details };
  }

  const combined = tsFiles.map((f) => readFileSync(f, 'utf8')).join('\n');
  if (!/SUPER_ADMIN/.test(combined) || !/FINANCE/.test(combined) || !/DELIVERY_BOY/.test(combined) || !/CONSUMER/.test(combined)) {
    errors.push('packages/shared missing role definitions');
  }
  if (!/Kolkata|330|05:30/i.test(combined)) {
    errors.push('packages/shared missing Asia/Kolkata date helpers');
  }
  if (!/Polygon|pointInPolygon|isPointIn/i.test(combined)) {
    errors.push('packages/shared missing geo polygon helpers');
  }

  if (runTsc && !getEnvConfig().stubMode) {
    try {
      execSync('pnpm exec tsc --noEmit', { cwd: sharedDir, stdio: 'pipe' });
      details.push('packages/shared tsc --noEmit exited 0');
    } catch (err) {
      errors.push(`packages/shared tsc --noEmit failed: ${(err as Error).message}`);
    }
  }

  return { ok: errors.length === 0, errors, details };
}

export interface ExpoConfigInspection {
  appJson: Record<string, unknown>;
  easJson: Record<string, unknown>;
  errors: string[];
  bundleIdentifier: string;
  androidPackage: string;
}

export function inspectExpoStoreReadiness(
  appName: 'delivery-app' | 'consumer-app',
  repoRoot = getEnvConfig().repoRoot,
): ExpoConfigInspection {
  const appDir = join(repoRoot, 'apps', appName);
  const errors: string[] = [];

  const appJsonPath = join(appDir, 'app.json');
  const appConfigTsPath = join(appDir, 'app.config.ts');
  const appConfigJsPath = join(appDir, 'app.config.js');
  const easJsonPath = join(appDir, 'eas.json');

  let appJson: Record<string, unknown> = {};
  if (existsSync(appJsonPath)) {
    const parsed = JSON.parse(readFileSync(appJsonPath, 'utf8')) as Record<string, unknown>;
    appJson = (parsed.expo as Record<string, unknown>) ?? parsed;
  } else if (existsSync(appConfigTsPath) || existsSync(appConfigJsPath)) {
    const raw = readIfExists(appConfigTsPath) || readIfExists(appConfigJsPath);
    if (!raw.includes('usesNonExemptEncryption')) {
      errors.push(`${appName} app.config missing usesNonExemptEncryption`);
    }
  } else {
    errors.push(`Missing ${appName}/app.json or app.config.ts`);
  }

  let easJson: Record<string, unknown> = {};
  if (!existsSync(easJsonPath)) {
    errors.push(`Missing ${appName}/eas.json`);
  } else {
    easJson = JSON.parse(readFileSync(easJsonPath, 'utf8')) as Record<string, unknown>;
    const cli = (easJson.cli as Record<string, unknown>) ?? {};
    if (cli.appVersionSource !== 'remote') {
      errors.push(`${appName}/eas.json cli.appVersionSource should be "remote"`);
    }
    const build = (easJson.build as Record<string, unknown>) ?? {};
    for (const profile of ['development', 'preview', 'production']) {
      if (!build[profile]) {
        errors.push(`${appName}/eas.json missing build.${profile} profile`);
      }
    }
    if (!easJson.submit) {
      errors.push(`${appName}/eas.json missing submit configuration`);
    }
  }

  const ios = (appJson.ios as Record<string, unknown>) ?? {};
  const android = (appJson.android as Record<string, unknown>) ?? {};
  const iosConfig = (ios.config as Record<string, unknown>) ?? {};
  const infoPlist = (ios.infoPlist as Record<string, unknown>) ?? {};
  const splash = (appJson.splash as Record<string, unknown>) ?? {};
  const adaptiveIcon = (android.adaptiveIcon as Record<string, unknown>) ?? {};

  const bundleIdentifier = String(ios.bundleIdentifier ?? '');
  const androidPackage = String(android.package ?? '');

  if (!bundleIdentifier || /anonymous|host\.exp\.exponent/i.test(bundleIdentifier)) {
    errors.push(`${appName} has missing or template ios.bundleIdentifier: "${bundleIdentifier}"`);
  }
  if (!androidPackage || /anonymous|host\.exp\.exponent/i.test(androidPackage)) {
    errors.push(`${appName} has missing or template android.package: "${androidPackage}"`);
  }
  if (iosConfig.usesNonExemptEncryption !== false) {
    errors.push(`${appName} ios.config.usesNonExemptEncryption must be explicitly false`);
  }
  if (
    typeof infoPlist.NSLocationWhenInUseUsageDescription !== 'string' ||
    infoPlist.NSLocationWhenInUseUsageDescription.trim().length < 8
  ) {
    errors.push(`${appName} missing plain-language NSLocationWhenInUseUsageDescription`);
  }

  if (appName === 'consumer-app') {
    for (const key of ['NSPhotoLibraryUsageDescription', 'NSCameraUsageDescription']) {
      if (typeof infoPlist[key] !== 'string' || String(infoPlist[key]).trim().length < 8) {
        errors.push(`${appName} missing plain-language ${key}`);
      }
    }
  } else {
    // Delivery boy app should not request unused contacts permission
    if (infoPlist.NSContactsUsageDescription) {
      errors.push('delivery-app should not include unused NSContactsUsageDescription');
    }
  }

  if (!adaptiveIcon.foregroundImage) {
    errors.push(`${appName} missing android.adaptiveIcon.foregroundImage`);
  }
  if (String(splash.backgroundColor ?? '').toUpperCase() !== '#FFFFFF') {
    errors.push(`${appName} splash.backgroundColor must be #FFFFFF`);
  }

  return { appJson, easJson, errors, bundleIdentifier, androidPackage };
}

export function verifyExpoTypecheckAndExport(
  appName: 'delivery-app' | 'consumer-app',
  repoRoot = getEnvConfig().repoRoot,
): CheckReport {
  const env = getEnvConfig();
  const appDir = join(repoRoot, 'apps', appName);
  const errors: string[] = [];
  const details: string[] = [];

  if (!existsSync(appDir)) {
    errors.push(`Missing mobile app directory: apps/${appName}`);
    return { ok: false, errors, details };
  }

  if (env.stubMode) {
    // In stub validation mode, verify files exist cleanly without requiring full RN node_modules inside stub repo
    const pkgPath = join(appDir, 'package.json');
    if (!existsSync(pkgPath)) {
      errors.push(`Missing apps/${appName}/package.json`);
    } else {
      details.push(`Stub verified ${appName} package.json`);
    }
    return { ok: errors.length === 0, errors, details };
  }

  try {
    execSync('pnpm exec tsc --noEmit', { cwd: appDir, stdio: 'pipe' });
    details.push(`${appName} tsc --noEmit passed`);
  } catch (err) {
    errors.push(`${appName} tsc --noEmit failed: ${(err as Error).message}`);
  }

  const tmpExportBase = join(env.repoRoot, 'tests', 'e2e', `.tmp-export-${appName}-${Date.now()}`);
  mkdirSync(tmpExportBase, { recursive: true });
  try {
    for (const platform of ['ios', 'android'] as const) {
      const outDir = join(tmpExportBase, platform);
      execSync(`npx expo export --platform ${platform} --output-dir "${outDir}"`, {
        cwd: appDir,
        stdio: 'pipe',
        timeout: 180_000,
      });
      if (!existsSync(outDir)) {
        errors.push(`${appName} expo export --platform ${platform} produced no output`);
      } else {
        details.push(`${appName} expo export --platform ${platform} succeeded`);
      }
    }
  } catch (err) {
    errors.push(`${appName} expo export failed: ${(err as Error).message}`);
  } finally {
    rmSync(tmpExportBase, { recursive: true, force: true });
  }

  return { ok: errors.length === 0, errors, details };
}

export function scanMobileAppStrings(
  appName: 'delivery-app' | 'consumer-app',
  repoRoot = getEnvConfig().repoRoot,
): CheckReport {
  const appDir = join(repoRoot, 'apps', appName);
  const errors: string[] = [];
  const details: string[] = [];

  const candidateDirs = ['src', 'app'].map((d) => join(appDir, d)).filter((d) => existsSync(d));
  const files = candidateDirs.flatMap((d) => walkFiles(d, new Set(['.ts', '.tsx', '.js', '.jsx'])));

  if (files.length === 0) {
    errors.push(`No mobile source files found under apps/${appName}/{src,app}`);
    return { ok: false, errors, details };
  }

  const literalRegex = /(['"`])((?:\\.|(?!\1)[^\\]){4,240})\1/g;
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    // Extract JSX text and UI copy literals, skipping API paths and enum identifiers
    const jsxTextRegex = />\s*([^<>{}\n]{3,160})\s*</g;
    let m: RegExpExecArray | null = jsxTextRegex.exec(content);
    while (m !== null) {
      const text = (m[1] ?? '').trim();
      if (text && !text.startsWith('//') && !text.startsWith('/*')) {
        const audit = auditPlainLanguageText(text, `${appName}:${file}`);
        if (!audit.ok) {
          errors.push(...audit.violations);
        }
      }
      m = jsxTextRegex.exec(content);
    }

    // Check explicit user-facing label/title/message/placeholder/error string literals
    let lm: RegExpExecArray | null = literalRegex.exec(content);
    while (lm !== null) {
      const str = lm[2] ?? '';
      const prefix = content.slice(Math.max(0, lm.index - 40), lm.index);
      if (/(?:title|label|placeholder|subtitle|description|message|userMessage|emptyText|buttonText)\s*[:=]\s*$/i.test(prefix)) {
        const audit = auditPlainLanguageText(str, `${appName}:${file}`);
        if (!audit.ok) {
          errors.push(...audit.violations);
        }
      }
      lm = literalRegex.exec(content);
    }
  }

  details.push(`Scanned ${files.length} files in apps/${appName}`);
  return { ok: errors.length === 0, errors, details };
}
