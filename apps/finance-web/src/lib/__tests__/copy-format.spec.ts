import { describe, expect, it } from 'vitest';
import { ApiClientError, isUnauthenticatedError } from '../api-client';
import {
  AUDIT_ACTION_LABELS,
  BANNED_UI_TERMS,
  ENTITY_TYPE_LABELS,
  LEDGER_DIRECTION_LABELS,
  formatAuditAction,
  formatAuditDetailValue,
  formatEntityType,
  sanitizePlainText,
} from '../copy';
import {
  formatBalanceLabel,
  formatLitresFromMl,
  istDateBoundsToIso,
  sanitizeNextPath,
} from '../format';

describe('finance-web plain-language copy & formatting', () => {
  it('contains zero BANNED_UI_TERMS in all local dictionaries', () => {
    const allStrings = [
      ...Object.values(AUDIT_ACTION_LABELS),
      ...Object.values(ENTITY_TYPE_LABELS),
      ...Object.values(LEDGER_DIRECTION_LABELS),
    ];

    for (const value of allStrings) {
      for (const banned of BANNED_UI_TERMS) {
        expect(value).not.toContain(banned);
      }
    }
  });

  it('formats unknown audit actions & entity types safely', () => {
    expect(formatAuditAction('PENDING_REVIEW_DONE')).not.toContain(
      'PENDING_REVIEW',
    );
    expect(formatEntityType('P2pPaymentSubmission')).toBe('Payment check');
    expect(sanitizePlainText('Error 403: Idempotency UUID')).toBe('Error :');
    expect(sanitizePlainText('HTTP 500 error in RBAC')).toBe('HTTP error in');
    expect(sanitizePlainText('code 401 PENDING_REVIEW')).toBe('code');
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
    expect(formatAuditDetailValue(403)).toBe('403');
    expect(formatAuditDetailValue('PENDING_REVIEW')).toBe('Waiting for check');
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
  });

  it('formats litres, IST ISO bounds, balances, and safe redirects', () => {
    expect(formatLitresFromMl(30000)).toBe('30 L');
    expect(formatLitresFromMl(1250)).toBe('1.25 L');
    expect(istDateBoundsToIso('2026-11-01', '2026-11-30')).toEqual({
      fromDate: '2026-11-01T00:00:00+05:30',
      toDate: '2026-11-30T23:59:59.999+05:30',
    });

    expect(formatBalanceLabel(-15000).label).toContain('Amount due');
    expect(formatBalanceLabel(15000).label).toContain('Advance');
    expect(formatBalanceLabel(0).label).toBe('Settled');

    expect(sanitizeNextPath('/payments?status=PENDING_REVIEW')).toBe(
      '/payments?status=PENDING_REVIEW',
    );
    expect(sanitizeNextPath('https://evil.example')).toBe('/');
    expect(sanitizeNextPath('//evil.example')).toBe('/');
  });
});
