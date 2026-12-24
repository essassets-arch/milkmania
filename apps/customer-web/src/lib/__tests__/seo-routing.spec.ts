import { describe, expect, it } from 'vitest';
import robots from '../../app/robots';
import sitemap from '../../app/sitemap';
import { resolvePublicAsset, resolvePublicSiteBaseUrl } from '../env';

describe('customer-web root storefront SEO and asset routing', () => {
  it('resolves clean root site URLs and asset paths when basePath is empty', () => {
    expect(resolvePublicSiteBaseUrl('https://organichills.info/', '')).toBe(
      'https://organichills.info',
    );
    expect(resolvePublicSiteBaseUrl('https://organichills.info/', '/store')).toBe(
      'https://organichills.info/store',
    );
    expect(resolvePublicAsset('/images/hero-farm-morning.jpg', '')).toBe(
      '/images/hero-farm-morning.jpg',
    );
    expect(resolvePublicAsset('/images/hero-farm-morning.jpg', '/store')).toBe(
      '/store/images/hero-farm-morning.jpg',
    );
  });

  it('publishes robots.txt allowing storefront and disallowing all internal panels & API', () => {
    const config = robots();
    const rules = Array.isArray(config.rules) ? config.rules[0] : config.rules;
    const disallow = Array.isArray(rules?.disallow)
      ? rules.disallow
      : rules?.disallow
        ? [rules.disallow]
        : [];

    expect(rules?.allow).toBe('/');
    expect(disallow).toEqual(
      expect.arrayContaining([
        '/admin',
        '/admin/',
        '/finance-panel',
        '/vendor',
        '/delivery',
        '/api/',
        '/login',
      ]),
    );
    expect(config.sitemap).toBe('https://organichills.info/sitemap.xml');
  });

  it('lists all 9 public storefront pages at root in sitemap.xml with zero /store or /admin URLs', () => {
    const entries = sitemap();
    const urls = entries.map((e) => e.url);

    expect(urls).toEqual([
      'https://organichills.info',
      'https://organichills.info/shop',
      'https://organichills.info/a2-ghee',
      'https://organichills.info/milk-plan',
      'https://organichills.info/about',
      'https://organichills.info/delivery-areas',
      'https://organichills.info/reviews',
      'https://organichills.info/support',
      'https://organichills.info/privacy',
    ]);
    for (const u of urls) {
      expect(u).not.toContain('/store');
      expect(u).not.toContain('/admin');
      expect(u).not.toContain('/orders');
    }
  });
});
