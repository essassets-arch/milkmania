export const env = {
  apiUrl: (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
  basePath: (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, ''),
} as const;

export function resolvePublicAsset(assetPath: string): string {
  const normalized = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  if (!env.basePath) return normalized;
  if (normalized.startsWith(`${env.basePath}/`)) return normalized;
  return `${env.basePath}${normalized}`;
}

export function resolveStoreMediaUrl(pathOrUrl: string | null | undefined): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (/^(https?:\/\/|data:)/i.test(trimmed)) {
    return trimmed;
  }
  const baseOrigin = env.apiUrl.replace(/\/api\/v1$/i, '');
  if (trimmed.startsWith('/api/')) {
    return `${baseOrigin}${trimmed}`;
  }
  return `${env.apiUrl}${trimmed.startsWith('/') ? trimmed : `/${trimmed}`}`;
}
