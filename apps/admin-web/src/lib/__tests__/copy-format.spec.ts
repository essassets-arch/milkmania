import { describe, expect, it } from 'vitest';
import { ApiClientError, isUnauthenticatedError } from '../api-client';
import { resolveAdminAsset } from '../env';
import {
  AUDIT_ACTION_LABELS,
  BANNED_UI_TERMS,
  ENTITY_TYPE_LABELS,
  LEDGER_DIRECTION_LABELS,
  SUBMISSION_SOURCE_LABELS,
  formatAuditAction,
  formatAuditDetailValue,
  formatEntityType,
  pluralize,
  sanitizePlainText,
} from '../copy';
import {
  formatBalanceLabel,
  formatLitresFromMl,
  istDateBoundsToIso,
  paiseToRupeeInput,
  sanitizeNextPath,
} from '../format';

describe('admin-web plain-language copy & formatting', () => {
  it('contains zero BANNED_UI_TERMS in all local dictionaries', () => {
    const allStrings = [
      ...Object.values(AUDIT_ACTION_LABELS),
      ...Object.values(ENTITY_TYPE_LABELS),
      ...Object.values(SUBMISSION_SOURCE_LABELS),
      ...Object.values(LEDGER_DIRECTION_LABELS),
    ];

    for (const value of allStrings) {
      for (const banned of BANNED_UI_TERMS) {
        expect(value).not.toContain(banned);
      }
    }
  });

  it('formats unknown audit actions & entity types without leaking banned terms', () => {
    expect(formatAuditAction('PENDING_APPROVAL_UPDATED')).not.toContain(
      'PENDING_APPROVAL',
    );
    expect(formatEntityType('GeoJsonZone')).toBe('Geo Json Zone');
    expect(sanitizePlainText('Error 401: RBAC UUID')).toBe('Error :');
    expect(sanitizePlainText('HTTP 500 error in GeoJSON')).toBe('HTTP error in');
    expect(sanitizePlainText('status: 403 PENDING_APPROVAL')).toBe('status:');
  });

  it('preserves numeric quantities and amounts in sanitizePlainText and audit detail formatting', () => {
    expect(sanitizePlainText('500')).toBe('500');
    expect(sanitizePlainText('5000')).toBe('5000');
    expect(sanitizePlainText('15000')).toBe('15000');
    expect(sanitizePlainText('4010')).toBe('4010');
    expect(sanitizePlainText('500 ml pouch at 5000 paise')).toBe(
      '500 ml pouch at 5000 paise',
    );

    expect(formatAuditDetailValue(500)).toBe('500');
    expect(formatAuditDetailValue(5000)).toBe('5000');
    expect(formatAuditDetailValue(15000)).toBe('15000');
    expect(formatAuditDetailValue(401)).toBe('401');
    expect(formatAuditDetailValue('PENDING_APPROVAL')).toBe('Waiting for approval');
    expect(formatAuditDetailValue('OUT_FOR_DELIVERY')).toBe('On the way');
    expect(formatAuditDetailValue(null)).toBe('—');
  });

  it('treats only 401 ApiClientError as unauthenticated in isUnauthenticatedError', () => {
    expect(
      isUnauthenticatedError(
        new ApiClientError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          userMessage: 'Please sign in to continue.',
        }),
      ),
    ).toBe(true);

    for (const statusCode of [429, 500, 503, 0, 403]) {
      expect(
        isUnauthenticatedError(
          new ApiClientError({
            statusCode,
            code: 'TRANSIENT',
            userMessage: 'Temporary error',
          }),
        ),
      ).toBe(false);
    }

    expect(isUnauthenticatedError(new Error('Network fail'))).toBe(false);
    expect(isUnauthenticatedError(null)).toBe(false);
  });

  it('formats litres, rupee inputs, IST ISO bounds, balances, and safe redirects', () => {
    expect(formatLitresFromMl(0)).toBe('0 L');
    expect(formatLitresFromMl(1500)).toBe('1.5 L');
    expect(paiseToRupeeInput(7500)).toBe('75');
    expect(paiseToRupeeInput(7550)).toBe('75.50');

    expect(istDateBoundsToIso('2026-11-01', '2026-11-30')).toEqual({
      fromDate: '2026-11-01T00:00:00+05:30',
      toDate: '2026-11-30T23:59:59.999+05:30',
    });

    expect(formatBalanceLabel(-50000).tone).toBe('due');
    expect(formatBalanceLabel(25000).tone).toBe('credit');
    expect(formatBalanceLabel(0).label).toBe('Settled');

    expect(sanitizeNextPath('/customers?status=APPROVED')).toBe(
      '/customers?status=APPROVED',
    );
    expect(sanitizeNextPath('https://evil.example')).toBe('/');
    expect(sanitizeNextPath('//evil.example')).toBe('/');
    expect(sanitizeNextPath('/login')).toBe('/');
    expect(sanitizeNextPath('/admin/customers?status=APPROVED', '/admin')).toBe(
      '/customers?status=APPROVED',
    );
    expect(sanitizeNextPath('/admin', '/admin')).toBe('/');
    expect(sanitizeNextPath('/admin/login', '/admin')).toBe('/');
    expect(
      resolveAdminAsset('/brand/organic-hills-banner.png', '/admin'),
    ).toBe('/admin/brand/organic-hills-banner.png');
    expect(
      resolveAdminAsset('/admin/brand/organic-hills-banner.png', '/admin'),
    ).toBe('/admin/brand/organic-hills-banner.png');
    expect(resolveAdminAsset('/brand/organic-hills-banner.png', '')).toBe(
      '/brand/organic-hills-banner.png',
    );
  });

  it('pluralizes counts cleanly and maps login audit actions to plain language', () => {
    expect(pluralize(0, 'pouch', 'pouches')).toBe('0 pouches');
    expect(pluralize(1, 'pouch', 'pouches')).toBe('1 pouch');
    expect(pluralize(3, 'pouch', 'pouches')).toBe('3 pouches');
    expect(pluralize(1, 'area')).toBe('1 area');
    expect(pluralize(2, 'area')).toBe('2 areas');
    expect(pluralize(1, 'customer')).toBe('1 customer');
    expect(pluralize(0, 'customer')).toBe('0 customers');
    expect(formatAuditAction('AUTH_LOGIN_SUCCESS')).toBe('Signed in');
    expect(formatAuditAction('AUTH_OTP_LOGIN_SUCCESS')).toBe('Signed in (OTP)');
  });
});
