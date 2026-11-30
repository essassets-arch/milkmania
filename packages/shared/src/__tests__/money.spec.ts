import { describe, expect, it } from 'vitest';
import {
  assertNonNegativeMinor,
  assertPositiveMinor,
  formatInrFromMinor,
  formatPaiseToInr,
  multiplyMinorByQty,
  rupeesToPaise,
  sumMinor,
} from '../money';

describe('money integer-paise helpers', () => {
  it('formats paise into Indian Rupee notation cleanly', () => {
    expect(formatInrFromMinor(7000)).toBe('₹70.00');
    expect(formatPaiseToInr(7000)).toBe('₹70.00');
    expect(formatInrFromMinor(125050)).toBe('₹1,250.50');
    expect(formatInrFromMinor(-5000)).toBe('-₹50.00');
    expect(formatInrFromMinor(7000, { omitZeroPaise: true })).toBe('₹70');
    expect(formatInrFromMinor(500, { showPlus: true })).toBe('+₹5.00');
    expect(formatInrFromMinor(0, { zeroLabel: 'Settled' })).toBe('Settled');
  });

  it('converts rupees strings and numbers to exact integer paise', () => {
    expect(rupeesToPaise(75)).toBe(7500);
    expect(rupeesToPaise('75')).toBe(7500);
    expect(rupeesToPaise('75.5')).toBe(7550);
    expect(rupeesToPaise(' 125.05 ')).toBe(12505);
    expect(rupeesToPaise('0.00')).toBe(0);
    expect(() => rupeesToPaise('')).toThrow(/required/i);
    expect(() => rupeesToPaise('-10')).toThrow(/non-negative/i);
    expect(() => rupeesToPaise('10.123')).toThrow(/2 decimal places/i);
    expect(() => rupeesToPaise('abc')).toThrow(/non-negative/i);
  });

  it('rejects floats, negative prices, and unsafe integers', () => {
    expect(() => assertNonNegativeMinor(70.5)).toThrow(/safe integer/i);
    expect(() => assertNonNegativeMinor(-1)).toThrow(/negative/i);
    expect(() => assertPositiveMinor(0)).toThrow(/greater than zero/i);
    expect(() => multiplyMinorByQty(7000, 1.5)).toThrow(/safe integer/i);
    expect(() => multiplyMinorByQty(Number.MAX_SAFE_INTEGER, 2)).toThrow(/exceeds/i);
  });

  it('multiplies and sums integer minor units accurately', () => {
    expect(multiplyMinorByQty(7000, 3)).toBe(21000);
    expect(sumMinor([7000, 13500, -5000])).toBe(15500);
  });
});
