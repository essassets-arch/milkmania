import { describe, expect, it } from 'vitest';
import {
  computeDeliverySalaryMinor,
  computeZeroZeroReconciliation,
  getIstDateTimeParts,
  isBeforeCutoffForDeliveryDate,
} from '../index';

describe('Phase 1 shared operational math & 7:00 PM IST cutoff', () => {
  it('enforces 7:00 PM IST cutoff for tomorrow deliveries', () => {
    // 2026-12-01 18:59 IST === 2026-12-01 13:29 UTC
    const before7pm = new Date('2026-12-01T13:29:00.000Z');
    // 2026-12-01 19:00 IST === 2026-12-01 13:30 UTC
    const at7pm = new Date('2026-12-01T13:30:00.000Z');

    expect(getIstDateTimeParts(before7pm)).toEqual({
      dateYmd: '2026-12-01',
      hour: 18,
      minute: 59,
    });
    expect(getIstDateTimeParts(at7pm)).toEqual({
      dateYmd: '2026-12-01',
      hour: 19,
      minute: 0,
    });

    // Today is locked regardless of time
    expect(isBeforeCutoffForDeliveryDate('2026-12-01', 19, 0, before7pm)).toBe(false);
    // Tomorrow is open at 18:59 IST, locked at 19:00 IST
    expect(isBeforeCutoffForDeliveryDate('2026-12-02', 19, 0, before7pm)).toBe(true);
    expect(isBeforeCutoffForDeliveryDate('2026-12-02', 19, 0, at7pm)).toBe(false);
    // Day+2 is open even after 19:00 IST
    expect(isBeforeCutoffForDeliveryDate('2026-12-03', 19, 0, at7pm)).toBe(true);
  });

  it('computes exact 0-0 pouch reconciliation variance', () => {
    const balanced = computeZeroZeroReconciliation({
      allocatedPouches: 1000,
      deliveredPouches: 985,
      approvedLeakagePouches: 5,
      pendingLeakagePouches: 0,
      returnedPouches: 10,
    });
    expect(balanced.accountedPouches).toBe(1000);
    expect(balanced.variancePouches).toBe(0);
    expect(balanced.isBalanced).toBe(true);

    const unbalanced = computeZeroZeroReconciliation({
      allocatedPouches: 1000,
      deliveredPouches: 980,
      approvedLeakagePouches: 3,
      pendingLeakagePouches: 2,
      returnedPouches: 10,
    });
    expect(unbalanced.variancePouches).toBe(7);
    expect(unbalanced.isBalanced).toBe(false);
  });

  it('computes per-litre and percentage delivery boy salary in integer paise', () => {
    // 1000 L delivered at ₹12/L (1200 paise) => ₹12,000 (1,200,000 paise)
    expect(
      computeDeliverySalaryMinor({
        salaryMode: 'PER_LITRE',
        deliveredVolumeMl: 1_000_000,
        deliveredValueMinor: 7_500_000,
        ratePerLitreMinor: 1200,
        commissionBps: 0,
      }),
    ).toBe(1_200_000);

    // 15% (1500 bps) of ₹1,00,000 (10,000,000 paise) => ₹15,000 (1,500,000 paise)
    expect(
      computeDeliverySalaryMinor({
        salaryMode: 'PERCENTAGE',
        deliveredVolumeMl: 1_000_000,
        deliveredValueMinor: 10_000_000,
        ratePerLitreMinor: 0,
        commissionBps: 1500,
      }),
    ).toBe(1_500_000);
  });
});
