import { describe, expect, it } from 'vitest';
import {
  addDaysIst,
  compareIstDates,
  dbDateToIstString,
  enumerateIstDateRange,
  formatIstDate,
  getIstMonthBounds,
  isDateInRangeIst,
  isValidIstDateString,
  istDateToDbDate,
} from '../date-ist';

describe('date-ist Asia/Kolkata calendar helpers', () => {
  it('resolves UTC timestamps past 18:30Z to the next IST calendar date without UTC off-by-one', () => {
    // 2026-11-29T18:45:00Z is 2026-11-30 00:15:00 IST
    const utcMoment = new Date('2026-11-29T18:45:00.000Z');
    expect(formatIstDate(utcMoment)).toBe('2026-11-30');
  });

  it('validates leap years and rejects impossible calendar dates', () => {
    expect(isValidIstDateString('2024-02-29')).toBe(true);
    expect(isValidIstDateString('2025-02-29')).toBe(false);
    expect(isValidIstDateString('2026-02-30')).toBe(false);
    expect(isValidIstDateString('2026-13-01')).toBe(false);
  });

  it('enumerates inclusive multi-day leave ranges cleanly', () => {
    const days = enumerateIstDateRange('2026-11-03', '2026-11-07');
    expect(days).toEqual([
      '2026-11-03',
      '2026-11-04',
      '2026-11-05',
      '2026-11-06',
      '2026-11-07',
    ]);
    expect(isDateInRangeIst('2026-11-05', '2026-11-03', '2026-11-07')).toBe(true);
    expect(isDateInRangeIst('2026-11-08', '2026-11-03', '2026-11-07')).toBe(false);
  });

  it('handles month boundaries, day addition, and Prisma @db.Date round-trip', () => {
    expect(getIstMonthBounds(2024, 2)).toEqual({
      startDate: '2024-02-01',
      endDate: '2024-02-29',
      daysInMonth: 29,
    });
    expect(addDaysIst('2026-11-30', 1)).toBe('2026-12-01');
    expect(compareIstDates('2026-11-03', '2026-11-07')).toBe(-1);

    const dbDate = istDateToDbDate('2026-11-05');
    expect(dbDateToIstString(dbDate)).toBe('2026-11-05');
  });
});
