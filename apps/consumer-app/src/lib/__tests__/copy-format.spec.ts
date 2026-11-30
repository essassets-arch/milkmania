declare const __dirname: string;
declare const require: (id: string) => unknown;

interface FsLike {
  readdirSync: (
    dir: string,
    opts: { withFileTypes: true },
  ) => Array<{ name: string; isDirectory: () => boolean }>;
  readFileSync: (file: string, encoding: 'utf8') => string;
}

interface PathLike {
  join: (...parts: string[]) => string;
  resolve: (...parts: string[]) => string;
}

const fs = require('fs') as FsLike;
const path = require('path') as PathLike;

import { ApiClientError, isUnauthenticatedError } from '../api-client';
import { BANNED_UI_TERMS, CONSUMER_COPY, sanitizePlainText } from '../copy';
import {
  formatBalanceLabel,
  formatIstDateLabel,
  formatLitresFromMl,
} from '../format';

function collectSourceFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'node_modules') {
        continue;
      }
      results.push(...collectSourceFiles(fullPath));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

describe('consumer-app plain-language copy & formatting', () => {
  it('contains zero BANNED_UI_TERMS or P2P in UI strings across src/ and App.tsx', () => {
    const appRoot = path.resolve(__dirname, '../../..');
    const files = [
      ...collectSourceFiles(path.join(appRoot, 'src')),
      path.join(appRoot, 'App.tsx'),
    ];
    const uiPropLiteralRegex =
      /\b(?:title|label|placeholder|subtitle|description|message|userMessage|emptyText|buttonText|accessibilityLabel)\s*[:=]\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1/g;
    const jsxTextRegex = />\s*([^<>{}\n]+?)\s*</g;

    const nonHttpBannedTerms = BANNED_UI_TERMS.filter(
      (term) => term !== '401' && term !== '403' && term !== '500',
    );
    const assertCleanUiText = (value: string) => {
      expect(value).not.toMatch(/\bP2P\b/i);
      expect(value).not.toMatch(/\b(?:401|403|500)\b/);
      for (const term of nonHttpBannedTerms) {
        expect(value).not.toContain(term);
      }
    };

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      let match: RegExpExecArray | null;

      while ((match = uiPropLiteralRegex.exec(content)) !== null) {
        assertCleanUiText(match[2] ?? '');
      }

      while ((match = jsxTextRegex.exec(content)) !== null) {
        const text = (match[1] ?? '').trim();
        if (!text) continue;
        assertCleanUiText(text);
      }
    }

    for (const val of Object.values(CONSUMER_COPY)) {
      assertCleanUiText(val);
    }
  });

  it('preserves numeric values in sanitizePlainText while stripping error prose and P2P', () => {
    expect(sanitizePlainText('500')).toBe('500');
    expect(sanitizePlainText('5000')).toBe('5000');
    expect(sanitizePlainText('4010')).toBe('4010');
    expect(sanitizePlainText('HTTP 500 error in GeoJSON')).toBe('HTTP error in');
    expect(sanitizePlainText('P2P payment received')).toBe(
      'Online payment received',
    );
  });

  it('formats litres, balances, IST dates, and checks 401-only unauthenticated errors', () => {
    expect(formatLitresFromMl(0)).toBe('0 L');
    expect(formatLitresFromMl(1500)).toBe('1.5 L');
    expect(formatBalanceLabel(-25000)).toEqual({
      label: 'Due ₹250.00',
      tone: 'due',
    });
    expect(formatBalanceLabel(15000)).toEqual({
      label: 'Advance ₹150.00',
      tone: 'credit',
    });
    expect(formatBalanceLabel(0)).toEqual({
      label: 'Settled',
      tone: 'settled',
    });
    expect(formatIstDateLabel('2026-11-29')).toContain('2026');

    expect(
      isUnauthenticatedError(
        new ApiClientError({
          statusCode: 401,
          code: 'UNAUTHORIZED',
          userMessage: 'Please sign in to continue.',
        }),
      ),
    ).toBe(true);
    expect(
      isUnauthenticatedError(
        new ApiClientError({
          statusCode: 429,
          code: 'RATE_LIMITED',
          userMessage: 'Too many tries',
        }),
      ),
    ).toBe(false);
  });
});
