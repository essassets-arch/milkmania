import type { Page } from '@playwright/test';

export const BANNED_TECHNICAL_TERMS = [
  'GeoJSON',
  'Point-in-Polygon',
  'UUID',
  'CRUD',
  'RBAC',
  'Idempotency',
  'P2P',
] as const;

export const BANNED_RAW_ENUM_CODES = [
  'PENDING_APPROVAL',
  'PENDING_REVIEW',
  'REJECTED_BY_FINANCE',
  'OVERRIDE_APPROVED',
  'OUT_FOR_DELIVERY',
  'VALIDATION_ERROR',
  'INTERNAL_SERVER_ERROR',
] as const;

export const BANNED_STACK_LEAKS = [
  'PrismaClientKnownRequestError',
  'P2002',
  'at Object.<anonymous>',
  'TypeError:',
  'SyntaxError:',
  'ReferenceError:',
  'postgres://',
  'postgresql://',
  'redis://',
] as const;

export interface CopyAuditResult {
  ok: boolean;
  violations: string[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function auditPlainLanguageText(text: string, context = 'text'): CopyAuditResult {
  const violations: string[] = [];
  const normalized = text ?? '';

  for (const term of BANNED_TECHNICAL_TERMS) {
    const pattern = new RegExp(`\\b${escapeRegex(term)}\\b`, 'i');
    if (pattern.test(normalized)) {
      violations.push(`[${context}] contains banned technical term "${term}"`);
    }
  }

  for (const code of BANNED_RAW_ENUM_CODES) {
    const pattern = new RegExp(`\\b${escapeRegex(code)}\\b`);
    if (pattern.test(normalized)) {
      violations.push(`[${context}] contains raw internal code "${code}"`);
    }
  }

  for (const leak of BANNED_STACK_LEAKS) {
    if (normalized.includes(leak)) {
      violations.push(`[${context}] leaks internal error/connection detail "${leak}"`);
    }
  }

  // Detect raw HTTP status codes (401, 403, 500) in copy while avoiding currency/measure numbers like ₹500 or 500ml.
  const httpCodeRegex = /(?:^|[\s(:,[{])(401|403|500)(?=$|[\s).,;:\]}!?])/g;
  let match: RegExpExecArray | null = httpCodeRegex.exec(normalized);
  while (match !== null) {
    const index = match.index;
    const prefixSlice = normalized.slice(Math.max(0, index - 8), index + match[0].length - (match[1]?.length ?? 0));
    const suffixSlice = normalized.slice(
      index + match[0].length,
      Math.min(normalized.length, index + match[0].length + 6),
    );
    const looksLikeMoneyOrUnit =
      /(?:₹|Rs\.?|INR)\s*[\d,]*$/i.test(prefixSlice) || /^\s*(?:ml|g|kg|l|paise|%)/i.test(suffixSlice);
    if (!looksLikeMoneyOrUnit) {
      violations.push(`[${context}] contains raw HTTP status code "${match[1]}"`);
    }
    match = httpCodeRegex.exec(normalized);
  }

  if (/\bstatusCode\b/i.test(normalized)) {
    violations.push(`[${context}] contains raw field name "statusCode"`);
  }

  return {
    ok: violations.length === 0,
    violations,
  };
}

export function assertPlainLanguageText(text: string, context = 'text'): void {
  const result = auditPlainLanguageText(text, context);
  if (!result.ok) {
    throw new Error(`Plain-language copy audit failed:\n${result.violations.join('\n')}`);
  }
}

export function assertPlainLanguageUserMessage(payload: unknown, context = 'api.userMessage'): string {
  if (!payload || typeof payload !== 'object') {
    throw new Error(`[${context}] Expected JSON object error payload`);
  }
  const obj = payload as Record<string, unknown>;
  const userMessage = typeof obj.userMessage === 'string' ? obj.userMessage : '';
  if (!userMessage.trim()) {
    throw new Error(`[${context}] Missing non-empty plain-language userMessage in ${JSON.stringify(payload)}`);
  }
  assertPlainLanguageText(userMessage, context);
  return userMessage;
}

export async function auditPagePlainLanguage(page: Page, context: string): Promise<void> {
  await page.locator('main, form').first().waitFor({ state: 'visible', timeout: 10_000 });
  await page.waitForFunction(
    () => (document.body?.innerText ?? '').trim().length > 0,
    undefined,
    { timeout: 10_000 },
  );
  const visibleText = await page.evaluate(() => document.body?.innerText ?? '');
  if (!visibleText.trim()) {
    throw new Error(`[${context}] Page rendered empty visible text`);
  }
  assertPlainLanguageText(visibleText, context);
}
