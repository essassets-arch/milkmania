import { resolve } from 'node:path';

export interface E2EEnvConfig {
  apiUrl: string;
  apiBaseUrl: string;
  adminUrl: string;
  financeUrl: string;
  repoRoot: string;
  stubMode: boolean;
  receiptFieldName: string;
  mockMapTiles: boolean;
}

function trimTrailingSlash(value: string): string {
  return value.replace(/\/+$/, '');
}

export function getEnvConfig(): E2EEnvConfig {
  const apiUrl = trimTrailingSlash(process.env.E2E_API_URL?.trim() || 'http://localhost:4000');
  const adminUrl = trimTrailingSlash(process.env.E2E_ADMIN_URL?.trim() || 'http://localhost:3000');
  const financeUrl = trimTrailingSlash(process.env.E2E_FINANCE_URL?.trim() || 'http://localhost:3001');
  const repoRoot = resolve(process.env.E2E_REPO_ROOT?.trim() || 'd:\\projects\\milkmania');
  const stubMode = process.env.E2E_STUB_MODE === '1';
  const receiptFieldName = process.env.E2E_RECEIPT_FIELD_NAME?.trim() || 'screenshot';
  const mockMapTiles = process.env.E2E_MOCK_MAP_TILES === '1' || stubMode;

  return {
    apiUrl,
    apiBaseUrl: apiUrl.endsWith('/api/v1') ? apiUrl : `${apiUrl}/api/v1`,
    adminUrl,
    financeUrl,
    repoRoot,
    stubMode,
    receiptFieldName,
    mockMapTiles,
  };
}
