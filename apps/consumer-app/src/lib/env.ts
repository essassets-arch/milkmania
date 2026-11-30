export const env = {
  apiUrl: (
    process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1'
  ).replace(/\/+$/, ''),
} as const;

export function resolveApiMediaUrl(pathOrUrl: string): string {
  if (/^https?:\/\//i.test(pathOrUrl)) {
    return pathOrUrl;
  }
  const baseOrigin = env.apiUrl.replace(/\/api\/v1$/i, '');
  if (pathOrUrl.startsWith('/api/')) {
    return `${baseOrigin}${pathOrUrl}`;
  }
  return `${env.apiUrl}${pathOrUrl.startsWith('/') ? pathOrUrl : `/${pathOrUrl}`}`;
}
