import {
  AUTH_COOKIES,
  getPortalCookieNames,
  resolvePortalScope,
} from './auth.constants';

describe('portal-scoped auth cookies', () => {
  it('resolves valid X-OH-Portal scopes case-insensitively', () => {
    expect(resolvePortalScope({ header: () => 'admin' })).toBe('admin');
    expect(resolvePortalScope({ header: () => 'FINANCE' })).toBe('finance');
    expect(resolvePortalScope({ header: () => ' Vendor ' })).toBe('vendor');
    expect(resolvePortalScope({ header: () => 'delivery' })).toBe('delivery');
    expect(resolvePortalScope({ header: () => 'store' })).toBe('store');
    expect(resolvePortalScope({ headers: { 'x-oh-portal': 'store' } })).toBe('store');
  });

  it('returns null for missing or unknown portal headers', () => {
    expect(resolvePortalScope(undefined)).toBeNull();
    expect(resolvePortalScope({ header: () => undefined })).toBeNull();
    expect(resolvePortalScope({ header: () => 'evil;path=/' })).toBeNull();
    expect(resolvePortalScope({ header: () => 'superadmin' })).toBeNull();
  });

  it('returns distinct isolated cookie names per portal and legacy names when unscoped', () => {
    expect(getPortalCookieNames(null)).toEqual({
      accessToken: AUTH_COOKIES.ACCESS_TOKEN,
      refreshToken: AUTH_COOKIES.REFRESH_TOKEN,
      csrfToken: AUTH_COOKIES.CSRF_TOKEN,
    });
    expect(getPortalCookieNames('admin')).toEqual({
      accessToken: 'mm_admin_access_token',
      refreshToken: 'mm_admin_refresh_token',
      csrfToken: 'mm_admin_csrf',
    });
    expect(getPortalCookieNames('store')).toEqual({
      accessToken: 'mm_store_access_token',
      refreshToken: 'mm_store_refresh_token',
      csrfToken: 'mm_store_csrf',
    });
  });
});
