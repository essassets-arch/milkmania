export const env = {
  apiUrl: (
    process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
  mapTileUrl:
    process.env.NEXT_PUBLIC_MAP_TILE_URL ??
    'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
} as const;

export function resolveAdminMediaUrl(pathOrUrl: string | null | undefined): string | null {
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
