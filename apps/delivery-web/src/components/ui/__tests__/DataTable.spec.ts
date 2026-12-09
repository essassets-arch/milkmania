import { describe, expect, it } from 'vitest';
import { compareSortValues, normalizeSortValue } from '../DataTable';

describe('Delivery Portal DataTable helpers', () => {
  it('normalizes blank and nullish values to null', () => {
    expect(normalizeSortValue(null)).toBeNull();
    expect(normalizeSortValue(undefined)).toBeNull();
    expect(normalizeSortValue('   ')).toBeNull();
    expect(normalizeSortValue(Number.NaN)).toBeNull();
  });

  it('sorts stop numbers and area names cleanly in asc and desc order', () => {
    expect(compareSortValues(2, 10, 'asc')).toBeLessThan(0);
    expect(compareSortValues(2, 10, 'desc')).toBeGreaterThan(0);
    expect(compareSortValues('Ambawadi', 'Bopal', 'asc')).toBeLessThan(0);
    expect(compareSortValues('Ambawadi', 'Bopal', 'desc')).toBeGreaterThan(0);
  });

  it('places empty values at the end regardless of sort direction', () => {
    expect(compareSortValues(null, 'Delivered', 'asc')).toBeGreaterThan(0);
    expect(compareSortValues(null, 'Delivered', 'desc')).toBeGreaterThan(0);
  });
});
