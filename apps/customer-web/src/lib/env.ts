export const env = {
  apiUrl: (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
  basePath: (process.env.NEXT_PUBLIC_BASE_PATH ?? '').replace(/\/+$/, ''),
  siteUrl: (
    process.env.NEXT_PUBLIC_SITE_URL ?? 'https://organichills.info'
  ).replace(/\/+$/, ''),
} as const;

export function resolvePublicSiteBaseUrl(
  siteUrlOverride: string = env.siteUrl,
  basePathOverride: string = env.basePath,
): string {
  const cleanSite = siteUrlOverride.replace(/\/+$/, '');
  const cleanBase = basePathOverride.replace(/\/+$/, '');
  return cleanBase ? `${cleanSite}${cleanBase}` : cleanSite;
}

export function resolvePublicAsset(
  assetPath: string,
  basePathOverride: string = env.basePath,
): string {
  const normalized = assetPath.startsWith('/') ? assetPath : `/${assetPath}`;
  const cleanBase = basePathOverride.replace(/\/+$/, '');
  if (!cleanBase) return normalized;
  if (normalized.startsWith(`${cleanBase}/`)) return normalized;
  return `${cleanBase}${normalized}`;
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
