import type { MetadataRoute } from 'next';
import { resolvePublicSiteBaseUrl } from '../lib/env';

export default function sitemap(): MetadataRoute.Sitemap {
  const base = resolvePublicSiteBaseUrl();
  const now = new Date();
  return [
    { url: base, lastModified: now, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/shop`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/a2-ghee`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/milk-plan`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${base}/about`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/delivery-areas`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/reviews`, lastModified: now, changeFrequency: 'weekly', priority: 0.8 },
    { url: `${base}/support`, lastModified: now, changeFrequency: 'weekly', priority: 0.7 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: 'monthly', priority: 0.5 },
  ];
}
