import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CustomerApprovalStatus, Prisma } from '@prisma/client';
import {
  compareIstDates,
  dbDateToIstString,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  isBeforeCutoffForDeliveryDate,
  istDateToDbDate,
  parseIstDateParts,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import type { CreateLeaveDto } from './dto/create-leave.dto';
import type { MonthQueryDto } from './dto/month-query.dto';
import type { MilkPlanItemDto, UpdateMilkPlanDto } from './dto/update-plan.dto';
import type { UpsertOverrideDto } from './dto/upsert-override.dto';
import { EffectiveMilkResolver, resolveUnitPriceForDate } from './effective-milk.resolver';

@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly resolver: EffectiveMilkResolver,
  ) {}

  private async requireConsumerProfile(
    user: AuthenticatedUser,
    requireApproved = false,
  ) {
    if (!user.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const customer = await this.prisma.customerProfile.findFirst({
      where: {
        id: user.customerProfileId,
        deletedAt: null,
        user: { deletedAt: null, isActive: true },
      },
      select: {
        id: true,
        userId: true,
        approvalStatus: true,
        deletedAt: true,
      },
    });

    if (!customer) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    if (
      requireApproved &&
      customer.approvalStatus !== CustomerApprovalStatus.APPROVED
    ) {
      throw new ForbiddenException({
        code: 'CUSTOMER_NOT_APPROVED',
        message: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
        userMessage: getPlainErrorMessage('CUSTOMER_NOT_APPROVED'),
      });
    }

    return customer;
  }

  private async validateUniqueActivePouches(
    client: Prisma.TransactionClient | PrismaService,
    items: ReadonlyArray<MilkPlanItemDto>,
  ): Promise<void> {
    if (items.length === 0) {
      return;
    }

    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.milkPouchId)) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Each milk size can only appear once.',
          userMessage: 'Each milk size can only appear once.',
        });
      }
      seen.add(item.milkPouchId);
    }

    const pouchIds = Array.from(seen);
    const pouches = await client.milkPouch.findMany({
      where: {
        id: { in: pouchIds },
        deletedAt: null,
      },
      select: { id: true, isActive: true },
    });

    if (pouches.length !== pouchIds.length) {
      throw new BadRequestException({
        code: 'POUCH_INACTIVE',
        message: getPlainErrorMessage('POUCH_INACTIVE'),
        userMessage: getPlainErrorMessage('POUCH_INACTIVE'),
      });
    }

    const hasInactive = pouches.some((p) => !p.isActive);
    if (hasInactive) {
      throw new BadRequestException({
        code: 'POUCH_INACTIVE',
        message: getPlainErrorMessage('POUCH_INACTIVE'),
        userMessage: getPlainErrorMessage('POUCH_INACTIVE'),
      });
    }
  }

  private resolveYearMonth(query: MonthQueryDto): {
    year: number;
    month: number;
  } {
    const todayParts = parseIstDateParts(getTodayIst());
    return {
      year: query.year ?? todayParts.year,
      month: query.month ?? todayParts.month,
    };
  }

  async getMyPlan(user: AuthenticatedUser) {
    const customer = await this.requireConsumerProfile(user, false);

    const rows = await this.prisma.customerMilkPlan.findMany({
      where: {
        customerId: customer.id,
        quantity: { gt: 0 },
        milkPouch: { deletedAt: null, isActive: true },
      },
      include: {
        milkPouch: {
          select: {
            id: true,
            name: true,
            volumeMl: true,
            priceMinor: true,
            sortOrder: true,
            isActive: true,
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
          },
        },
      },
      orderBy: [
        { milkPouch: { sortOrder: 'asc' } },
        { milkPouch: { volumeMl: 'asc' } },
      ],
    });

    const todayYmd = getTodayIst();
    const items = rows.map((row) => {
      const activePriceMinor = resolveUnitPriceForDate(
        {
          id: row.milkPouch.id,
          name: row.milkPouch.name,
          volumeMl: row.milkPouch.volumeMl,
          priceMinor: row.milkPouch.priceMinor,
          isActive: row.milkPouch.isActive,
          sortOrder: row.milkPouch.sortOrder,
          deletedAt: row.milkPouch.deletedAt,
          priceHistory: (row.milkPouch.priceHistory ?? []).map((h) => ({
            effectiveFromDate: dbDateToIstString(h.effectiveFromDate),
            priceMinor: h.priceMinor,
          })),
        },
        todayYmd,
      );
      return {
        id: row.id,
        milkPouchId: row.milkPouchId,
        pouchName: row.milkPouch.name,
        volumeMl: row.milkPouch.volumeMl,
        priceMinor: activePriceMinor,
        priceFormatted: formatInrFromMinor(activePriceMinor),
        quantity: row.quantity,
        totalVolumeMl: row.milkPouch.volumeMl * row.quantity,
        frequency: row.frequency ?? 'DAILY',
        frequencyConfigJson: row.frequencyConfigJson ?? null,
      };
    });

    const primaryRow = rows[0];
    return {
      customerId: customer.id,
      approvalStatus: customer.approvalStatus,
      frequency: primaryRow?.frequency ?? 'DAILY',
      frequencyConfigJson: primaryRow?.frequencyConfigJson ?? null,
      items,
      totalPouches: items.reduce((acc, i) => acc + i.quantity, 0),
      totalLitresMl: items.reduce((acc, i) => acc + i.totalVolumeMl, 0),
    };
  }

  async updateMyPlan(
    dto: UpdateMilkPlanDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.requireConsumerProfile(user, true);

    await this.prisma.runInTransaction(async (tx) => {
      await this.validateUniqueActivePouches(tx, dto.items);

      const previous = await tx.customerMilkPlan.findMany({
        where: { customerId: customer.id },
        select: { milkPouchId: true, quantity: true },
      });

      await tx.customerMilkPlan.deleteMany({
        where: { customerId: customer.id },
      });

      const positiveItems = dto.items.filter((item) => item.quantity > 0);
      if (positiveItems.length > 0) {
        await tx.customerMilkPlan.createMany({
          data: positiveItems.map((item) => {
            const freq = item.frequency ?? dto.frequency ?? 'DAILY';
            const freqConfig =
              item.frequencyConfigJson !== undefined
                ? item.frequencyConfigJson
                : dto.frequencyConfigJson !== undefined
                  ? dto.frequencyConfigJson
                  : null;
            return {
              customerId: customer.id,
              milkPouchId: item.milkPouchId,
              quantity: item.quantity,
              frequency: freq,
              frequencyConfigJson: freqConfig
                ? (freqConfig as Prisma.InputJsonValue)
                : Prisma.JsonNull,
            };
          }),
        });
      }

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'CUSTOMER_MILK_PLAN_UPDATED',
          entityType: 'CustomerProfile',
          entityId: customer.id,
          before: { items: previous },
          after: { items: positiveItems },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return this.getMyPlan(user);
  }

  async getMyMonth(query: MonthQueryDto, user: AuthenticatedUser) {
    const customer = await this.requireConsumerProfile(user, false);
    const { year, month } = this.resolveYearMonth(query);
    return this.resolver.resolveMonthForCustomer(customer.id, year, month);
  }

  async getCustomerCalendar(customerId: string, query: MonthQueryDto) {
    const { year, month } = this.resolveYearMonth(query);
    return this.resolver.resolveMonthForCustomer(customerId, year, month);
  }

  private async assertBeforeCutoff(targetDateYmd: string): Promise<void> {
    const rule =
      typeof this.prisma.operationalRule?.findUnique === 'function'
        ? await this.prisma.operationalRule.findUnique({
            where: { id: 'default' },
            select: {
              cutoffHourIst: true,
              cutoffMinuteIst: true,
              cutoffEnabled: true,
            },
          })
        : null;
    const enabled = rule?.cutoffEnabled ?? true;
    if (!enabled) {
      return;
    }
    const cutoffHour = rule?.cutoffHourIst ?? 19;
    const cutoffMinute = rule?.cutoffMinuteIst ?? 0;
    if (!isBeforeCutoffForDeliveryDate(targetDateYmd, cutoffHour, cutoffMinute)) {
      const msg = getPlainErrorMessage('CUTOFF_PASSED');
      throw new BadRequestException({
        code: 'CUTOFF_PASSED',
        message: msg,
        userMessage: msg,
      });
    }
  }

  async upsertOverride(
    dto: UpsertOverrideDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.requireConsumerProfile(user, true);
    await this.assertBeforeCutoff(dto.date);
    const dbDate = istDateToDbDate(dto.date);

    await this.prisma.runInTransaction(async (tx) => {
      await this.validateUniqueActivePouches(tx, dto.items);

      const previous = await tx.milkCalendarOverride.findMany({
        where: { customerId: customer.id, overrideDate: dbDate },
        select: { milkPouchId: true, quantity: true },
      });

      await tx.milkCalendarOverride.deleteMany({
        where: { customerId: customer.id, overrideDate: dbDate },
      });

      if (dto.items.length > 0) {
        await tx.milkCalendarOverride.createMany({
          data: dto.items.map((item) => ({
            customerId: customer.id,
            overrideDate: dbDate,
            milkPouchId: item.milkPouchId,
            quantity: item.quantity,
          })),
        });
      }

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'MILK_CALENDAR_OVERRIDE_UPDATED',
          entityType: 'CustomerProfile',
          entityId: customer.id,
          metadata: { date: dto.date },
          before: { items: previous },
          after: { items: dto.items },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    const resolvedMap = await this.resolver.resolveForCustomersOnDate(dto.date, [
      {
        id: customer.id,
        approvalStatus: customer.approvalStatus,
        deletedAt: customer.deletedAt,
      },
    ]);

    return {
      customerId: customer.id,
      ...(resolvedMap.get(customer.id) ?? {
        date: dto.date,
        isDeliverable: false,
        onLeave: false,
        leaveRangeId: null,
        leaveReason: null,
        source: 'OVERRIDE' as const,
        items: [],
        totalPouches: 0,
        totalLitresMl: 0,
        estimatedAmountMinor: 0,
        baselinePouches: 0,
        baselineLitresMl: 0,
        deltaPouches: 0,
        deltaLitresMl: 0,
      }),
    };
  }

  async listMyLeaves(user: AuthenticatedUser) {
    const customer = await this.requireConsumerProfile(user, false);

    const rows = await this.prisma.customerLeaveRange.findMany({
      where: {
        customerId: customer.id,
        isCancelled: false,
      },
      orderBy: [{ startDate: 'asc' }, { createdAt: 'desc' }],
    });

    return {
      items: rows.map((row) => ({
        id: row.id,
        customerId: row.customerId,
        startDate: dbDateToIstString(row.startDate),
        endDate: dbDateToIstString(row.endDate),
        reason: row.reason,
        isCancelled: row.isCancelled,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      })),
    };
  }

  async createLeave(
    dto: CreateLeaveDto,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.requireConsumerProfile(user, true);

    if (compareIstDates(dto.startDate, dto.endDate) > 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    await this.assertBeforeCutoff(dto.startDate);

    const startDb = istDateToDbDate(dto.startDate);
    const endDb = istDateToDbDate(dto.endDate);
    const reason = dto.reason?.trim() || null;

    const created = await this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id
        FROM customer_profiles
        WHERE id = ${customer.id}
        FOR UPDATE
      `;

      const overlapping = await tx.customerLeaveRange.findFirst({
        where: {
          customerId: customer.id,
          isCancelled: false,
          startDate: { lte: endDb },
          endDate: { gte: startDb },
        },
        select: { id: true },
      });

      if (overlapping) {
        throw new ConflictException({
          code: 'OVERLAPPING_LEAVE',
          message: getPlainErrorMessage('OVERLAPPING_LEAVE'),
          userMessage: getPlainErrorMessage('OVERLAPPING_LEAVE'),
        });
      }

      const leave = await tx.customerLeaveRange.create({
        data: {
          customerId: customer.id,
          startDate: startDb,
          endDate: endDb,
          reason,
          isCancelled: false,
        },
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'CUSTOMER_LEAVE_CREATED',
          entityType: 'CustomerLeaveRange',
          entityId: leave.id,
          after: {
            customerId: customer.id,
            startDate: dto.startDate,
            endDate: dto.endDate,
            reason,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return leave;
    });

    return {
      id: created.id,
      customerId: created.customerId,
      startDate: dbDateToIstString(created.startDate),
      endDate: dbDateToIstString(created.endDate),
      reason: created.reason,
      isCancelled: created.isCancelled,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  async cancelLeave(
    id: string,
    user: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const customer = await this.requireConsumerProfile(user, false);

    const existing = await this.prisma.customerLeaveRange.findFirst({
      where: {
        id,
        customerId: customer.id,
        isCancelled: false,
      },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    await this.prisma.runInTransaction(async (tx) => {
      await tx.customerLeaveRange.update({
        where: { id: existing.id },
        data: { isCancelled: true },
      });

      await this.audit.log(
        {
          actorUserId: user.userId,
          actorRole: user.role,
          action: 'CUSTOMER_LEAVE_CANCELLED',
          entityType: 'CustomerLeaveRange',
          entityId: existing.id,
          before: {
            startDate: dbDateToIstString(existing.startDate),
            endDate: dbDateToIstString(existing.endDate),
            isCancelled: false,
          },
          after: {
            isCancelled: true,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return {
      id: existing.id,
      isCancelled: true,
      message: 'Leave dates cancelled.',
    };
  }
}
