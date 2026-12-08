import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerApprovalStatus, Prisma } from '@prisma/client';
import {
  compareIstDates,
  dbDateToIstString,
  enumerateIstDateRange,
  getIstMonthBounds,
  getPlainErrorMessage,
  getTodayIst,
  isDeliveryScheduledByFrequency,
  istDateToDbDate,
  multiplyMinorByQty,
  sumMinor,
  type FrequencyConfig,
  type SubscriptionFrequency,
} from '@milkmania/shared';
import { PrismaService } from '../../common/prisma/prisma.service';

export type EffectiveMilkSource =
  | 'NOT_APPROVED'
  | 'LEAVE'
  | 'OVERRIDE'
  | 'DEFAULT_PLAN';

export interface MilkPouchPriceHistoryEntry {
  effectiveFromDate: string; // YYYY-MM-DD (IST)
  priceMinor: number;
}

export interface MilkPouchInfo {
  id: string;
  name: string;
  volumeMl: number;
  priceMinor: number;
  isActive: boolean;
  sortOrder: number;
  deletedAt: Date | null;
  priceHistory?: ReadonlyArray<MilkPouchPriceHistoryEntry>;
}

export function resolveUnitPriceForDate(
  pouch: MilkPouchInfo,
  dateYmd: string,
): number {
  const history = pouch.priceHistory;
  if (!history || history.length === 0) {
    return pouch.priceMinor;
  }

  let best: MilkPouchPriceHistoryEntry | null = null;
  let earliest: MilkPouchPriceHistoryEntry | null = null;
  for (const entry of history) {
    if (!earliest || entry.effectiveFromDate < earliest.effectiveFromDate) {
      earliest = entry;
    }
    if (
      entry.effectiveFromDate <= dateYmd &&
      (!best || entry.effectiveFromDate > best.effectiveFromDate)
    ) {
      best = entry;
    }
  }

  if (best) {
    return best.priceMinor;
  }
  return earliest ? earliest.priceMinor : pouch.priceMinor;
}

export interface PlanOrOverrideRow {
  milkPouchId: string;
  quantity: number;
  milkPouch: MilkPouchInfo;
  frequency?: string | null;
  frequencyConfigJson?: unknown;
}

export interface LeaveRangeRow {
  id: string;
  startDate: string; // YYYY-MM-DD (IST)
  endDate: string; // YYYY-MM-DD (IST)
  reason: string | null;
  isCancelled: boolean;
}

export interface EffectiveMilkItem {
  milkPouchId: string;
  pouchName: string;
  volumeMl: number;
  priceMinor: number;
  quantity: number;
  totalVolumeMl: number;
  lineAmountMinor: number;
}

export interface EffectiveCustomerDay {
  date: string;
  isDeliverable: boolean;
  onLeave: boolean;
  leaveRangeId: string | null;
  leaveReason: string | null;
  source: EffectiveMilkSource;
  items: EffectiveMilkItem[];
  totalPouches: number;
  totalLitresMl: number;
  estimatedAmountMinor: number;
  baselinePouches: number;
  baselineLitresMl: number;
  deltaPouches: number;
  deltaLitresMl: number;
}

export interface ResolveDayInput {
  date: string;
  approvalStatus: CustomerApprovalStatus | string;
  deletedAt: Date | null;
  isUserActive?: boolean;
  defaultPlan: ReadonlyArray<PlanOrOverrideRow>;
  dateOverrides: ReadonlyArray<PlanOrOverrideRow>;
  leaves: ReadonlyArray<LeaveRangeRow>;
}

export function resolveEffectiveDayFromData(
  input: ResolveDayInput,
): EffectiveCustomerDay {
  const {
    date,
    approvalStatus,
    deletedAt,
    isUserActive = true,
    defaultPlan,
    dateOverrides,
    leaves,
  } = input;

  if (
    approvalStatus !== 'APPROVED' ||
    deletedAt !== null ||
    isUserActive === false
  ) {
    return {
      date,
      isDeliverable: false,
      onLeave: false,
      leaveRangeId: null,
      leaveReason: null,
      source: 'NOT_APPROVED',
      items: [],
      totalPouches: 0,
      totalLitresMl: 0,
      estimatedAmountMinor: 0,
      baselinePouches: 0,
      baselineLitresMl: 0,
      deltaPouches: 0,
      deltaLitresMl: 0,
    };
  }

  const baselineScheduledRows = defaultPlan.filter((row) =>
    isDeliveryScheduledByFrequency(
      date,
      ((row.frequency as SubscriptionFrequency | null | undefined) ?? 'DAILY'),
      (row.frequencyConfigJson as FrequencyConfig | null | undefined) ?? null,
    ),
  );
  const baselineActiveRows = baselineScheduledRows.filter(
    (row) =>
      row.quantity > 0 &&
      row.milkPouch.deletedAt === null &&
      row.milkPouch.isActive === true,
  );
  const baselinePouches = baselineActiveRows.reduce(
    (acc, row) => acc + row.quantity,
    0,
  );
  const baselineLitresMl = baselineActiveRows.reduce(
    (acc, row) => acc + row.milkPouch.volumeMl * row.quantity,
    0,
  );

  const activeLeave = leaves.find(
    (leave) =>
      !leave.isCancelled &&
      leave.startDate <= date &&
      date <= leave.endDate,
  );

  if (activeLeave) {
    return {
      date,
      isDeliverable: false,
      onLeave: true,
      leaveRangeId: activeLeave.id,
      leaveReason: activeLeave.reason,
      source: 'LEAVE',
      items: [],
      totalPouches: 0,
      totalLitresMl: 0,
      estimatedAmountMinor: 0,
      baselinePouches,
      baselineLitresMl,
      deltaPouches: -baselinePouches,
      deltaLitresMl: -baselineLitresMl,
    };
  }

  const hasOverride = dateOverrides.length > 0;
  const rawRows = hasOverride ? dateOverrides : baselineScheduledRows;
  const source: EffectiveMilkSource = hasOverride ? 'OVERRIDE' : 'DEFAULT_PLAN';

  const activeItems = rawRows
    .filter(
      (row) =>
        row.quantity > 0 &&
        row.milkPouch.deletedAt === null &&
        row.milkPouch.isActive === true,
    )
    .sort((a, b) => {
      if (a.milkPouch.sortOrder !== b.milkPouch.sortOrder) {
        return a.milkPouch.sortOrder - b.milkPouch.sortOrder;
      }
      if (a.milkPouch.volumeMl !== b.milkPouch.volumeMl) {
        return a.milkPouch.volumeMl - b.milkPouch.volumeMl;
      }
      return a.milkPouch.id.localeCompare(b.milkPouch.id);
    })
    .map<EffectiveMilkItem>((row) => {
      const unitPriceMinor = resolveUnitPriceForDate(row.milkPouch, date);
      return {
        milkPouchId: row.milkPouch.id,
        pouchName: row.milkPouch.name,
        volumeMl: row.milkPouch.volumeMl,
        priceMinor: unitPriceMinor,
        quantity: row.quantity,
        totalVolumeMl: row.milkPouch.volumeMl * row.quantity,
        lineAmountMinor: multiplyMinorByQty(unitPriceMinor, row.quantity),
      };
    });

  const totalPouches = activeItems.reduce((acc, item) => acc + item.quantity, 0);
  const totalLitresMl = activeItems.reduce(
    (acc, item) => acc + item.totalVolumeMl,
    0,
  );
  const estimatedAmountMinor = sumMinor(
    activeItems.map((item) => item.lineAmountMinor),
  );

  return {
    date,
    isDeliverable: totalPouches > 0,
    onLeave: false,
    leaveRangeId: null,
    leaveReason: null,
    source,
    items: activeItems,
    totalPouches,
    totalLitresMl,
    estimatedAmountMinor,
    baselinePouches,
    baselineLitresMl,
    deltaPouches: totalPouches - baselinePouches,
    deltaLitresMl: totalLitresMl - baselineLitresMl,
  };
}

const POUCH_SELECT = {
  id: true,
  name: true,
  volumeMl: true,
  priceMinor: true,
  isActive: true,
  sortOrder: true,
  deletedAt: true,
  priceHistory: {
    select: {
      effectiveFromDate: true,
      priceMinor: true,
    },
    orderBy: {
      effectiveFromDate: 'asc',
    },
  },
} satisfies Prisma.MilkPouchSelect;

type RawPouchRow = Prisma.MilkPouchGetPayload<{ select: typeof POUCH_SELECT }>;

function mapMilkPouchRow(raw: RawPouchRow): MilkPouchInfo {
  return {
    id: raw.id,
    name: raw.name,
    volumeMl: raw.volumeMl,
    priceMinor: raw.priceMinor,
    isActive: raw.isActive,
    sortOrder: raw.sortOrder,
    deletedAt: raw.deletedAt,
    priceHistory: (raw.priceHistory ?? []).map((h) => ({
      effectiveFromDate: dbDateToIstString(h.effectiveFromDate),
      priceMinor: h.priceMinor,
    })),
  };
}

@Injectable()
export class EffectiveMilkResolver {
  constructor(private readonly prisma: PrismaService) {}

  async resolveForCustomersOnDate(
    dateYmd: string,
    customers: ReadonlyArray<{
      id: string;
      approvalStatus: CustomerApprovalStatus;
      deletedAt: Date | null;
      isUserActive?: boolean;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<Map<string, EffectiveCustomerDay>> {
    const result = new Map<string, EffectiveCustomerDay>();
    if (customers.length === 0) {
      return result;
    }

    const eligibleIds: string[] = [];
    for (const c of customers) {
      if (
        c.approvalStatus !== CustomerApprovalStatus.APPROVED ||
        c.deletedAt !== null ||
        c.isUserActive === false
      ) {
        result.set(
          c.id,
          resolveEffectiveDayFromData({
            date: dateYmd,
            approvalStatus: c.approvalStatus,
            deletedAt: c.deletedAt,
            isUserActive: c.isUserActive ?? true,
            defaultPlan: [],
            dateOverrides: [],
            leaves: [],
          }),
        );
      } else {
        eligibleIds.push(c.id);
      }
    }

    if (eligibleIds.length === 0) {
      return result;
    }

    const client = tx ?? this.prisma;
    const dbDate = istDateToDbDate(dateYmd);

    const [plans, overrides, leaves] = await Promise.all([
      client.customerMilkPlan.findMany({
        where: { customerId: { in: eligibleIds } },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      client.milkCalendarOverride.findMany({
        where: { customerId: { in: eligibleIds }, overrideDate: dbDate },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      client.customerLeaveRange.findMany({
        where: {
          customerId: { in: eligibleIds },
          isCancelled: false,
          startDate: { lte: dbDate },
          endDate: { gte: dbDate },
        },
      }),
    ]);

    const plansByCust = new Map<string, PlanOrOverrideRow[]>();
    for (const p of plans) {
      const list = plansByCust.get(p.customerId) ?? [];
      list.push({
        milkPouchId: p.milkPouchId,
        quantity: p.quantity,
        milkPouch: mapMilkPouchRow(p.milkPouch),
        frequency: p.frequency,
        frequencyConfigJson: p.frequencyConfigJson,
      });
      plansByCust.set(p.customerId, list);
    }

    const overridesByCust = new Map<string, PlanOrOverrideRow[]>();
    for (const o of overrides) {
      const list = overridesByCust.get(o.customerId) ?? [];
      list.push({
        milkPouchId: o.milkPouchId,
        quantity: o.quantity,
        milkPouch: mapMilkPouchRow(o.milkPouch),
      });
      overridesByCust.set(o.customerId, list);
    }

    const leavesByCust = new Map<string, LeaveRangeRow[]>();
    for (const l of leaves) {
      const list = leavesByCust.get(l.customerId) ?? [];
      list.push({
        id: l.id,
        startDate: dbDateToIstString(l.startDate),
        endDate: dbDateToIstString(l.endDate),
        reason: l.reason,
        isCancelled: l.isCancelled,
      });
      leavesByCust.set(l.customerId, list);
    }

    for (const c of customers) {
      if (result.has(c.id)) {
        continue;
      }
      result.set(
        c.id,
        resolveEffectiveDayFromData({
          date: dateYmd,
          approvalStatus: c.approvalStatus,
          deletedAt: c.deletedAt,
          isUserActive: c.isUserActive ?? true,
          defaultPlan: plansByCust.get(c.id) ?? [],
          dateOverrides: overridesByCust.get(c.id) ?? [],
          leaves: leavesByCust.get(c.id) ?? [],
        }),
      );
    }

    return result;
  }

  async resolveForCustomersInDateRange(
    startDateYmd: string,
    endDateYmd: string,
    customers: ReadonlyArray<{
      id: string;
      approvalStatus: CustomerApprovalStatus;
      deletedAt: Date | null;
      isUserActive?: boolean;
    }>,
    tx?: Prisma.TransactionClient,
  ): Promise<{
    dates: string[];
    byCustomer: Map<string, EffectiveCustomerDay[]>;
  }> {
    if (compareIstDates(startDateYmd, endDateYmd) > 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    let dates: string[];
    try {
      dates = enumerateIstDateRange(startDateYmd, endDateYmd, 366);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'Please select a date range of 366 days or fewer.',
        userMessage: 'Please select a date range of 366 days or fewer.',
      });
    }

    const byCustomer = new Map<string, EffectiveCustomerDay[]>();
    if (customers.length === 0) {
      return { dates, byCustomer };
    }

    const eligibleIds: string[] = [];
    for (const c of customers) {
      if (
        c.approvalStatus !== CustomerApprovalStatus.APPROVED ||
        c.deletedAt !== null ||
        c.isUserActive === false
      ) {
        byCustomer.set(
          c.id,
          dates.map((date) =>
            resolveEffectiveDayFromData({
              date,
              approvalStatus: c.approvalStatus,
              deletedAt: c.deletedAt,
              isUserActive: c.isUserActive ?? true,
              defaultPlan: [],
              dateOverrides: [],
              leaves: [],
            }),
          ),
        );
      } else {
        eligibleIds.push(c.id);
      }
    }

    if (eligibleIds.length === 0) {
      return { dates, byCustomer };
    }

    const client = tx ?? this.prisma;
    const startDb = istDateToDbDate(startDateYmd);
    const endDb = istDateToDbDate(endDateYmd);

    const [plans, overrides, leaves] = await Promise.all([
      client.customerMilkPlan.findMany({
        where: { customerId: { in: eligibleIds } },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      client.milkCalendarOverride.findMany({
        where: {
          customerId: { in: eligibleIds },
          overrideDate: { gte: startDb, lte: endDb },
        },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      client.customerLeaveRange.findMany({
        where: {
          customerId: { in: eligibleIds },
          isCancelled: false,
          startDate: { lte: endDb },
          endDate: { gte: startDb },
        },
      }),
    ]);

    const plansByCust = new Map<string, PlanOrOverrideRow[]>();
    for (const p of plans) {
      const list = plansByCust.get(p.customerId) ?? [];
      list.push({
        milkPouchId: p.milkPouchId,
        quantity: p.quantity,
        milkPouch: mapMilkPouchRow(p.milkPouch),
        frequency: p.frequency,
        frequencyConfigJson: p.frequencyConfigJson,
      });
      plansByCust.set(p.customerId, list);
    }

    const overridesByCustDate = new Map<string, PlanOrOverrideRow[]>();
    for (const o of overrides) {
      const key = `${o.customerId}:${dbDateToIstString(o.overrideDate)}`;
      const list = overridesByCustDate.get(key) ?? [];
      list.push({
        milkPouchId: o.milkPouchId,
        quantity: o.quantity,
        milkPouch: mapMilkPouchRow(o.milkPouch),
      });
      overridesByCustDate.set(key, list);
    }

    const leavesByCust = new Map<string, LeaveRangeRow[]>();
    for (const l of leaves) {
      const list = leavesByCust.get(l.customerId) ?? [];
      list.push({
        id: l.id,
        startDate: dbDateToIstString(l.startDate),
        endDate: dbDateToIstString(l.endDate),
        reason: l.reason,
        isCancelled: l.isCancelled,
      });
      leavesByCust.set(l.customerId, list);
    }

    for (const c of customers) {
      if (byCustomer.has(c.id)) {
        continue;
      }
      const defaultPlan = plansByCust.get(c.id) ?? [];
      const custLeaves = leavesByCust.get(c.id) ?? [];
      byCustomer.set(
        c.id,
        dates.map((date) =>
          resolveEffectiveDayFromData({
            date,
            approvalStatus: c.approvalStatus,
            deletedAt: c.deletedAt,
            isUserActive: c.isUserActive ?? true,
            defaultPlan,
            dateOverrides: overridesByCustDate.get(`${c.id}:${date}`) ?? [],
            leaves: custLeaves,
          }),
        ),
      );
    }

    return { dates, byCustomer };
  }

  async resolveMonthForCustomer(
    customerId: string,
    year: number,
    month: number,
  ) {
    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: customerId,
        deletedAt: null,
        user: { deletedAt: null },
      },
      select: {
        id: true,
        approvalStatus: true,
        deletedAt: true,
        user: {
          select: {
            fullName: true,
            isActive: true,
          },
        },
      },
    });

    if (!customer) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const bounds = getIstMonthBounds(year, month);
    const startDb = istDateToDbDate(bounds.startDate);
    const endDb = istDateToDbDate(bounds.endDate);

    const [plans, overrides, leaves] = await Promise.all([
      this.prisma.customerMilkPlan.findMany({
        where: { customerId: customer.id },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      this.prisma.milkCalendarOverride.findMany({
        where: {
          customerId: customer.id,
          overrideDate: { gte: startDb, lte: endDb },
        },
        include: { milkPouch: { select: POUCH_SELECT } },
      }),
      this.prisma.customerLeaveRange.findMany({
        where: {
          customerId: customer.id,
          isCancelled: false,
          startDate: { lte: endDb },
          endDate: { gte: startDb },
        },
        orderBy: [{ startDate: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const defaultPlanRows: PlanOrOverrideRow[] = plans.map((p) => ({
      milkPouchId: p.milkPouchId,
      quantity: p.quantity,
      milkPouch: mapMilkPouchRow(p.milkPouch),
      frequency: p.frequency,
      frequencyConfigJson: p.frequencyConfigJson,
    }));

    const overridesByDate = new Map<string, PlanOrOverrideRow[]>();
    for (const o of overrides) {
      const ymd = dbDateToIstString(o.overrideDate);
      const list = overridesByDate.get(ymd) ?? [];
      list.push({
        milkPouchId: o.milkPouchId,
        quantity: o.quantity,
        milkPouch: mapMilkPouchRow(o.milkPouch),
      });
      overridesByDate.set(ymd, list);
    }

    const leaveRows: LeaveRangeRow[] = leaves.map((l) => ({
      id: l.id,
      startDate: dbDateToIstString(l.startDate),
      endDate: dbDateToIstString(l.endDate),
      reason: l.reason,
      isCancelled: l.isCancelled,
    }));

    const dates = enumerateIstDateRange(bounds.startDate, bounds.endDate);
    const days = dates.map((date) =>
      resolveEffectiveDayFromData({
        date,
        approvalStatus: customer.approvalStatus,
        deletedAt: customer.deletedAt,
        isUserActive: customer.user.isActive,
        defaultPlan: defaultPlanRows,
        dateOverrides: overridesByDate.get(date) ?? [],
        leaves: leaveRows,
      }),
    );

    const totalLitresMl = days.reduce((acc, d) => acc + d.totalLitresMl, 0);
    const totalEstimatedAmountMinor = sumMinor(
      days.map((d) => d.estimatedAmountMinor),
    );
    const activeDeliveryDays = days.filter((d) => d.isDeliverable).length;
    const leaveDaysCount = days.filter((d) => d.onLeave).length;
    const overrideDaysCount = days.filter((d) => d.source === 'OVERRIDE').length;

    const todayYmd = getTodayIst();
    return {
      customerId: customer.id,
      customerName: customer.user.fullName,
      approvalStatus: customer.approvalStatus,
      year,
      month,
      startDate: bounds.startDate,
      endDate: bounds.endDate,
      daysInMonth: bounds.daysInMonth,
      defaultPlan: defaultPlanRows
        .filter((r) => r.quantity > 0 && r.milkPouch.deletedAt === null && r.milkPouch.isActive)
        .map((r) => ({
          milkPouchId: r.milkPouch.id,
          pouchName: r.milkPouch.name,
          volumeMl: r.milkPouch.volumeMl,
          priceMinor: resolveUnitPriceForDate(r.milkPouch, todayYmd),
          quantity: r.quantity,
        })),
      leaves: leaveRows,
      days,
      summary: {
        totalLitresMl,
        totalEstimatedAmountMinor,
        activeDeliveryDays,
        leaveDaysCount,
        overrideDaysCount,
      },
    };
  }
}
