const PRODUCTION_API_URL = 'https://organic.emperorsmartsolutions.com/api/v1';

export const env = {
  apiUrl: (
    process.env.EXPO_PUBLIC_API_URL ?? PRODUCTION_API_URL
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
