import { describe, expect, it } from 'vitest';
import { compareSortValues, normalizeSortValue } from '../DataTable';
import { shiftDateRange } from '../DateRangeControl';
import { stepNumberValue } from '../NumberStepper';

describe('Vendor Portal UI Helpers', () => {
  describe('DataTable sorting helpers', () => {
    it('normalizes nullish and empty values to null', () => {
      expect(normalizeSortValue(null)).toBeNull();
      expect(normalizeSortValue(undefined)).toBeNull();
      expect(normalizeSortValue('')).toBeNull();
      expect(normalizeSortValue('   ')).toBeNull();
      expect(normalizeSortValue(Number.NaN)).toBeNull();
    });

    it('sorts strings case-insensitively and numerically', () => {
      expect(compareSortValues('Zone 2', 'Zone 10', 'asc')).toBeLessThan(0);
      expect(compareSortValues('alpha', 'Beta', 'asc')).toBeLessThan(0);
      expect(compareSortValues('alpha', 'Beta', 'desc')).toBeGreaterThan(0);
    });

    it('keeps empty values at the bottom in both asc and desc order', () => {
      expect(compareSortValues(null, 'Ahmedabad', 'asc')).toBeGreaterThan(0);
      expect(compareSortValues(null, 'Ahmedabad', 'desc')).toBeGreaterThan(0);
      expect(compareSortValues('Ahmedabad', null, 'desc')).toBeLessThan(0);
    });
  });

  describe('NumberStepper stepNumberValue', () => {
    it('increments and decrements integers cleanly within bounds', () => {
      expect(stepNumberValue('10', 1, { min: 0, max: 50, decimals: 0 })).toBe('11');
      expect(stepNumberValue('0', -1, { min: 0, max: 50, decimals: 0 })).toBe('0');
      expect(stepNumberValue('50', 5, { min: 0, max: 50, decimals: 0 })).toBe('50');
    });

    it('handles decimal litre increments cleanly without floating point noise', () => {
      expect(stepNumberValue('10', 0.5, { min: 0, decimals: 2 })).toBe('10.5');
      expect(stepNumberValue('10.5', 0.5, { min: 0, decimals: 2 })).toBe('11');
      expect(stepNumberValue('0.2', -0.5, { min: 0, decimals: 2 })).toBe('0');
      expect(stepNumberValue('', 1, { min: 0, decimals: 0 })).toBe('1');
    });
  });

  describe('DateRangeControl shiftDateRange', () => {
    it('steps a single day backwards and forwards by 1 day', () => {
      expect(shiftDateRange('2026-12-09', '2026-12-09', -1)).toEqual({
        fromDate: '2026-12-08',
        toDate: '2026-12-08',
      });
      expect(shiftDateRange('2026-12-09', '2026-12-09', 1)).toEqual({
        fromDate: '2026-12-10',
        toDate: '2026-12-10',
      });
    });

    it('shifts a multi-day range by its exact span length', () => {
      // 7-day range: Dec 3 -> Dec 9 (span = 7 days)
      expect(shiftDateRange('2026-12-03', '2026-12-09', -1)).toEqual({
        fromDate: '2026-11-26',
        toDate: '2026-12-02',
      });
      expect(shiftDateRange('2026-12-03', '2026-12-09', 1)).toEqual({
        fromDate: '2026-12-10',
        toDate: '2026-12-16',
      });
    });
  });
});
