import type { MetadataRoute } from 'next';
import { resolvePublicSiteBaseUrl } from '../lib/env';

export default function robots(): MetadataRoute.Robots {
  const base = resolvePublicSiteBaseUrl();
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/admin',
        '/admin/',
        '/finance-panel',
        '/finance-panel/',
        '/vendor',
        '/vendor/',
        '/delivery',
        '/delivery/',
        '/api/',
        '/login',
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
