import { BadRequestException } from '@nestjs/common';
import { CustomerApprovalStatus } from '@prisma/client';
import { formatIstDate } from '@milkmania/shared';
import type { PrismaService } from '../../common/prisma/prisma.service';
import {
  EffectiveMilkResolver,
  resolveEffectiveDayFromData,
  resolveUnitPriceForDate,
  type MilkPouchInfo,
} from './effective-milk.resolver';

const pouch1L: MilkPouchInfo = {
  id: 'pouch_1l',
  name: '1 Litre Pouch',
  volumeMl: 1000,
  priceMinor: 7500,
  isActive: true,
  sortOrder: 1,
  deletedAt: null,
};

const pouch2L: MilkPouchInfo = {
  id: 'pouch_2l',
  name: '2 Litre Pouch',
  volumeMl: 2000,
  priceMinor: 14500,
  isActive: true,
  sortOrder: 2,
  deletedAt: null,
};

const inactivePouch: MilkPouchInfo = {
  id: 'pouch_inactive',
  name: 'Old 500ml Pouch',
  volumeMl: 500,
  priceMinor: 4000,
  isActive: false,
  sortOrder: 3,
  deletedAt: null,
};

describe('resolveEffectiveDayFromData', () => {
  it('returns zero items and NOT_APPROVED for unapproved or soft-deleted customers', () => {
    for (const status of [
      CustomerApprovalStatus.PENDING_APPROVAL,
      CustomerApprovalStatus.REJECTED,
    ]) {
      const res = resolveEffectiveDayFromData({
        date: '2026-12-05',
        approvalStatus: status,
        deletedAt: null,
        defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 2, milkPouch: pouch1L }],
        dateOverrides: [],
        leaves: [],
      });
      expect(res.source).toBe('NOT_APPROVED');
      expect(res.isDeliverable).toBe(false);
      expect(res.onLeave).toBe(false);
      expect(res.items).toEqual([]);
      expect(res.totalLitresMl).toBe(0);
      expect(res.estimatedAmountMinor).toBe(0);
    }

    const deletedRes = resolveEffectiveDayFromData({
      date: '2026-12-05',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: new Date(),
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L }],
      dateOverrides: [],
      leaves: [],
    });
    expect(deletedRes.source).toBe('NOT_APPROVED');
    expect(deletedRes.totalLitresMl).toBe(0);
  });

  it('returns zero items and isDeliverable=false when user isUserActive is false even if approved', () => {
    const res = resolveEffectiveDayFromData({
      date: '2026-12-05',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      isUserActive: false,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 2, milkPouch: pouch1L }],
      dateOverrides: [{ milkPouchId: 'pouch_2l', quantity: 1, milkPouch: pouch2L }],
      leaves: [],
    });
    expect(res.source).toBe('NOT_APPROVED');
    expect(res.isDeliverable).toBe(false);
    expect(res.onLeave).toBe(false);
    expect(res.items).toEqual([]);
    expect(res.totalPouches).toBe(0);
    expect(res.totalLitresMl).toBe(0);
    expect(res.estimatedAmountMinor).toBe(0);
  });

  it('resolves default plan when approved and no leave or override exists', () => {
    const res = resolveEffectiveDayFromData({
      date: '2026-12-02',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [
        { milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L },
        { milkPouchId: 'pouch_2l', quantity: 1, milkPouch: pouch2L },
      ],
      dateOverrides: [],
      leaves: [],
    });

    expect(res.source).toBe('DEFAULT_PLAN');
    expect(res.isDeliverable).toBe(true);
    expect(res.onLeave).toBe(false);
    expect(res.totalPouches).toBe(2);
    expect(res.totalLitresMl).toBe(3000);
    expect(res.estimatedAmountMinor).toBe(22000);
  });

  it('suppresses default plan and overrides across inclusive multi-day leave ranges (3rd to 7th)', () => {
    const leaves = [
      {
        id: 'leave_1',
        startDate: '2026-12-03',
        endDate: '2026-12-07',
        reason: 'Family trip',
        isCancelled: false,
      },
    ];
    const defaultPlan = [
      { milkPouchId: 'pouch_1l', quantity: 2, milkPouch: pouch1L },
    ];
    const dateOverrides = [
      { milkPouchId: 'pouch_2l', quantity: 3, milkPouch: pouch2L },
    ];

    // Day before leave -> override applies
    const day2 = resolveEffectiveDayFromData({
      date: '2026-12-02',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan,
      dateOverrides,
      leaves,
    });
    expect(day2.source).toBe('OVERRIDE');
    expect(day2.onLeave).toBe(false);
    expect(day2.totalLitresMl).toBe(6000);

    // Inclusive bounds 3rd..7th -> all LEAVE with 0 ml and 0 paise
    for (const d of [
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ]) {
      const res = resolveEffectiveDayFromData({
        date: d,
        approvalStatus: CustomerApprovalStatus.APPROVED,
        deletedAt: null,
        defaultPlan,
        dateOverrides,
        leaves,
      });
      expect(res.source).toBe('LEAVE');
      expect(res.onLeave).toBe(true);
      expect(res.isDeliverable).toBe(false);
      expect(res.leaveRangeId).toBe('leave_1');
      expect(res.totalLitresMl).toBe(0);
      expect(res.estimatedAmountMinor).toBe(0);
    }

    // Day after leave -> default plan resumes
    const day8 = resolveEffectiveDayFromData({
      date: '2026-12-08',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan,
      dateOverrides: [],
      leaves,
    });
    expect(day8.source).toBe('DEFAULT_PLAN');
    expect(day8.onLeave).toBe(false);
    expect(day8.totalLitresMl).toBe(2000);
  });

  it('ignores cancelled leaves and handles overlapping leave ranges cleanly', () => {
    const resCancelled = resolveEffectiveDayFromData({
      date: '2026-12-05',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L }],
      dateOverrides: [],
      leaves: [
        {
          id: 'leave_cancelled',
          startDate: '2026-12-03',
          endDate: '2026-12-07',
          reason: 'Cancelled',
          isCancelled: true,
        },
      ],
    });
    expect(resCancelled.source).toBe('DEFAULT_PLAN');
    expect(resCancelled.onLeave).toBe(false);
    expect(resCancelled.totalLitresMl).toBe(1000);

    const resOverlapping = resolveEffectiveDayFromData({
      date: '2026-12-05',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L }],
      dateOverrides: [],
      leaves: [
        {
          id: 'leave_a',
          startDate: '2026-12-03',
          endDate: '2026-12-06',
          reason: 'A',
          isCancelled: false,
        },
        {
          id: 'leave_b',
          startDate: '2026-12-05',
          endDate: '2026-12-08',
          reason: 'B',
          isCancelled: false,
        },
      ],
    });
    expect(resOverlapping.onLeave).toBe(true);
    expect(resOverlapping.totalLitresMl).toBe(0);
  });

  it('preserves zero-quantity override without falling back to default plan', () => {
    const res = resolveEffectiveDayFromData({
      date: '2026-12-10',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 2, milkPouch: pouch1L }],
      dateOverrides: [{ milkPouchId: 'pouch_1l', quantity: 0, milkPouch: pouch1L }],
      leaves: [],
    });

    expect(res.source).toBe('OVERRIDE');
    expect(res.isDeliverable).toBe(false);
    expect(res.items).toEqual([]);
    expect(res.totalPouches).toBe(0);
    expect(res.totalLitresMl).toBe(0);
    expect(res.estimatedAmountMinor).toBe(0);
  });

  it('excludes inactive or soft-deleted pouches from effective totals', () => {
    const res = resolveEffectiveDayFromData({
      date: '2026-12-11',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [
        { milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L },
        { milkPouchId: 'pouch_inactive', quantity: 2, milkPouch: inactivePouch },
      ],
      dateOverrides: [],
      leaves: [],
    });

    expect(res.items).toHaveLength(1);
    expect(res.items[0]?.milkPouchId).toBe('pouch_1l');
    expect(res.totalLitresMl).toBe(1000);
    expect(res.estimatedAmountMinor).toBe(7500);
  });

  it('maps IST midnight boundary (18:30Z -> next IST calendar day)', () => {
    const istDate = formatIstDate(new Date('2026-12-04T18:30:00.000Z'));
    expect(istDate).toBe('2026-12-05');
  });

  it('resolves date-effective MilkPouchPriceHistory snapshots and preserves prior prices', () => {
    const historicalPouch: MilkPouchInfo = {
      ...pouch1L,
      priceMinor: 8500,
      priceHistory: [
        { effectiveFromDate: '2026-12-01', priceMinor: 7000 },
        { effectiveFromDate: '2026-12-10', priceMinor: 8000 },
        { effectiveFromDate: '2026-12-20', priceMinor: 8500 },
      ],
    };

    expect(resolveUnitPriceForDate(historicalPouch, '2026-11-25')).toBe(7000);
    expect(resolveUnitPriceForDate(historicalPouch, '2026-12-01')).toBe(7000);
    expect(resolveUnitPriceForDate(historicalPouch, '2026-12-09')).toBe(7000);
    expect(resolveUnitPriceForDate(historicalPouch, '2026-12-10')).toBe(8000);
    expect(resolveUnitPriceForDate(historicalPouch, '2026-12-19')).toBe(8000);
    expect(resolveUnitPriceForDate(historicalPouch, '2026-12-20')).toBe(8500);

    const day9 = resolveEffectiveDayFromData({
      date: '2026-12-09',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 2, milkPouch: historicalPouch }],
      dateOverrides: [],
      leaves: [],
    });
    expect(day9.items[0]?.priceMinor).toBe(7000);
    expect(day9.estimatedAmountMinor).toBe(14000);

    const day10 = resolveEffectiveDayFromData({
      date: '2026-12-10',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan: [{ milkPouchId: 'pouch_1l', quantity: 2, milkPouch: historicalPouch }],
      dateOverrides: [],
      leaves: [],
    });
    expect(day10.items[0]?.priceMinor).toBe(8000);
    expect(day10.estimatedAmountMinor).toBe(16000);
  });

  it('computes baseline and delta pouches/litres accurately for bulk extra, reduced, zero, and leave days', () => {
    const defaultPlan = [{ milkPouchId: 'pouch_1l', quantity: 1, milkPouch: pouch1L }];

    const extraDay = resolveEffectiveDayFromData({
      date: '2026-12-09',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan,
      dateOverrides: [{ milkPouchId: 'pouch_1l', quantity: 6, milkPouch: pouch1L }],
      leaves: [],
    });
    expect(extraDay.source).toBe('OVERRIDE');
    expect(extraDay.baselinePouches).toBe(1);
    expect(extraDay.baselineLitresMl).toBe(1000);
    expect(extraDay.totalPouches).toBe(6);
    expect(extraDay.totalLitresMl).toBe(6000);
    expect(extraDay.deltaPouches).toBe(5);
    expect(extraDay.deltaLitresMl).toBe(5000);

    const zeroDay = resolveEffectiveDayFromData({
      date: '2026-12-10',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan,
      dateOverrides: [{ milkPouchId: 'pouch_1l', quantity: 0, milkPouch: pouch1L }],
      leaves: [],
    });
    expect(zeroDay.baselineLitresMl).toBe(1000);
    expect(zeroDay.totalLitresMl).toBe(0);
    expect(zeroDay.deltaLitresMl).toBe(-1000);

    const leaveDay = resolveEffectiveDayFromData({
      date: '2026-12-11',
      approvalStatus: CustomerApprovalStatus.APPROVED,
      deletedAt: null,
      defaultPlan,
      dateOverrides: [],
      leaves: [
        {
          id: 'lv_1',
          startDate: '2026-12-11',
          endDate: '2026-12-11',
          reason: 'Trip',
          isCancelled: false,
        },
      ],
    });
    expect(leaveDay.onLeave).toBe(true);
    expect(leaveDay.baselineLitresMl).toBe(1000);
    expect(leaveDay.deltaLitresMl).toBe(-1000);
  });
});

describe('EffectiveMilkResolver.resolveForCustomersInDateRange', () => {
  it('batches queries across a multi-day range and excludes leave ranges and zero overrides', async () => {
    const mockPrisma = {
      customerMilkPlan: {
        findMany: jest.fn().mockResolvedValue([
          { customerId: 'c1', milkPouchId: 'pouch_1l', quantity: 2, milkPouch: pouch1L },
        ]),
      },
      milkCalendarOverride: {
        findMany: jest.fn().mockResolvedValue([
          {
            customerId: 'c1',
            overrideDate: new Date('2026-12-02T00:00:00.000Z'),
            milkPouchId: 'pouch_1l',
            quantity: 0,
            milkPouch: pouch1L,
          },
        ]),
      },
      customerLeaveRange: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'leave_1',
            customerId: 'c1',
            startDate: new Date('2026-12-03T00:00:00.000Z'),
            endDate: new Date('2026-12-07T00:00:00.000Z'),
            reason: 'Out of town',
            isCancelled: false,
          },
        ]),
      },
    } as unknown as PrismaService;

    const resolver = new EffectiveMilkResolver(mockPrisma);
    const { dates, byCustomer } = await resolver.resolveForCustomersInDateRange(
      '2026-12-01',
      '2026-12-08',
      [
        {
          id: 'c1',
          approvalStatus: CustomerApprovalStatus.APPROVED,
          deletedAt: null,
          isUserActive: true,
        },
        {
          id: 'c2',
          approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
          deletedAt: null,
          isUserActive: true,
        },
      ],
    );

    expect(dates).toHaveLength(8);
    const c1Days = byCustomer.get('c1')!;
    // Dec 1: default 2x 1L = 2000ml, 15000 paise
    expect(c1Days[0]?.totalLitresMl).toBe(2000);
    expect(c1Days[0]?.estimatedAmountMinor).toBe(15000);
    // Dec 2: zero override = 0ml, 0 paise
    expect(c1Days[1]?.source).toBe('OVERRIDE');
    expect(c1Days[1]?.totalLitresMl).toBe(0);
    // Dec 3..7: leave = 0ml, 0 paise
    for (let i = 2; i <= 6; i++) {
      expect(c1Days[i]?.onLeave).toBe(true);
      expect(c1Days[i]?.estimatedAmountMinor).toBe(0);
    }
    // Dec 8: default resumes = 2000ml, 15000 paise
    expect(c1Days[7]?.totalLitresMl).toBe(2000);
    expect(c1Days[7]?.estimatedAmountMinor).toBe(15000);

    const c2Days = byCustomer.get('c2')!;
    expect(c2Days.every((d) => d.source === 'NOT_APPROVED' && d.estimatedAmountMinor === 0)).toBe(true);
  });

  it('rejects reversed or >366-day ranges with BadRequestException', async () => {
    const resolver = new EffectiveMilkResolver({} as PrismaService);
    await expect(
      resolver.resolveForCustomersInDateRange('2026-12-10', '2026-12-01', []),
    ).rejects.toThrow(BadRequestException);
    await expect(
      resolver.resolveForCustomersInDateRange('2025-01-01', '2026-06-01', []),
    ).rejects.toThrow(BadRequestException);
  });
});
