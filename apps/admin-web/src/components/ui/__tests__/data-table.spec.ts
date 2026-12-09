import { describe, expect, it } from 'vitest';
import { compareSortValues, normalizeSortValue } from '../DataTable';

describe('DataTable sort comparator', () => {
  it('normalizes dates, booleans, numbers, and blank strings cleanly', () => {
    expect(normalizeSortValue(null)).toBeNull();
    expect(normalizeSortValue(undefined)).toBeNull();
    expect(normalizeSortValue('   ')).toBeNull();
    expect(normalizeSortValue(Number.NaN)).toBeNull();
    expect(normalizeSortValue(true)).toBe(1);
    expect(normalizeSortValue(false)).toBe(0);
    expect(normalizeSortValue(4200)).toBe(4200);
    expect(normalizeSortValue('  Ramesh  ')).toBe('Ramesh');
    const dt = new Date('2026-12-09T06:00:00Z');
    expect(normalizeSortValue(dt)).toBe(dt.getTime());
  });

  it('sorts numeric values ascending and descending', () => {
    const nums = [5000, 1200, 9500, 0, -250];
    expect([...nums].sort((a, b) => compareSortValues(a, b, 'asc'))).toEqual([
      -250, 0, 1200, 5000, 9500,
    ]);
    expect([...nums].sort((a, b) => compareSortValues(a, b, 'desc'))).toEqual([
      9500, 5000, 1200, 0, -250,
    ]);
  });

  it('sorts strings case-insensitively with natural numeric ordering', () => {
    const labels = ['Zone 10', 'zone 2', 'Zone 1', 'Alpha'];
    expect([...labels].sort((a, b) => compareSortValues(a, b, 'asc'))).toEqual([
      'Alpha',
      'Zone 1',
      'zone 2',
      'Zone 10',
    ]);
    expect([...labels].sort((a, b) => compareSortValues(a, b, 'desc'))).toEqual([
      'Zone 10',
      'zone 2',
      'Zone 1',
      'Alpha',
    ]);
  });

  it('always pushes null, undefined, and blank values to the bottom in both asc and desc', () => {
    const values: Array<string | null | undefined> = [null, 'Beta', '', 'Alpha', undefined];
    const asc = [...values].sort((a, b) => compareSortValues(a, b, 'asc'));
    expect(asc.slice(0, 2)).toEqual(['Alpha', 'Beta']);
    expect(asc.slice(2).every((v) => !v)).toBe(true);

    const desc = [...values].sort((a, b) => compareSortValues(a, b, 'desc'));
    expect(desc.slice(0, 2)).toEqual(['Beta', 'Alpha']);
    expect(desc.slice(2).every((v) => !v)).toBe(true);
  });
});
