import { describe, expect, it } from 'vitest';
import {
  computeDiscountPercent,
  computePrepaidPackMetrics,
  computeSalariedPayrollMinor,
  isDeliveryScheduledByFrequency,
} from '../v3-commerce';

describe('v3-commerce shared helpers', () => {
  it('computes 30L prepaid pack savings accurately (₹4,500 -> ₹4,200 = Save ₹300, ₹140/L)', () => {
    const res = computePrepaidPackMetrics({
      litresIncluded: 30,
      unitPriceMinor: 15000,
      offerPriceMinor: 420000,
    });
    expect(res.regularPriceMinor).toBe(450000);
    expect(res.offerPriceMinor).toBe(420000);
    expect(res.savingsMinor).toBe(30000);
    expect(res.effectiveUnitPriceMinor).toBe(14000);
    expect(res.discountPercent).toBe(7);
  });

  it('evaluates subscription frequencies cleanly', () => {
    expect(isDeliveryScheduledByFrequency('2026-12-01', 'DAILY')).toBe(true);
    expect(
      isDeliveryScheduledByFrequency('2026-12-01', 'ALTERNATE_DAYS', {
        anchorDate: '2026-12-01',
      }),
    ).toBe(true);
    expect(
      isDeliveryScheduledByFrequency('2026-12-02', 'ALTERNATE_DAYS', {
        anchorDate: '2026-12-01',
      }),
    ).toBe(false);
    expect(
      isDeliveryScheduledByFrequency('2026-12-04', 'EVERY_N_DAYS', {
        anchorDate: '2026-12-01',
        intervalDays: 3,
      }),
    ).toBe(true);
    expect(
      isDeliveryScheduledByFrequency('2026-12-05', 'CUSTOM_DATES', {
        datesOfMonth: [1, 5, 15],
      }),
    ).toBe(true);
  });

  it('computes salaried rider payroll with adjustments', () => {
    // ₹15,000 base, 26/30 days = ₹13,000 + ₹500 bonus - ₹1,000 advance - ₹200 shortage = ₹12,300
    const net = computeSalariedPayrollMinor({
      baseSalaryMinor: 1500000,
      payableDays: 26,
      workingDays: 30,
      bonusMinor: 50000,
      advanceRecoveryMinor: 100000,
      shortageDeductionMinor: 20000,
    });
    expect(net).toBe(1230000);
  });

  it('computes MRP discount percent', () => {
    expect(computeDiscountPercent(100000, 85000)).toBe(15);
    expect(computeDiscountPercent(85000, 85000)).toBe(0);
  });
});
