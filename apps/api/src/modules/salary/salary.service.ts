import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { DeliveryStatus, SalaryStatementStatus } from '@prisma/client';
import {
  compareIstDates,
  computeDeliverySalaryMinor,
  computeSalariedPayrollMinor,
  dbDateToIstString,
  getIstMonthBounds,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

function resolveMonth(monthStr?: string): { periodMonth: string; year: number; month: number } {
  const ym = monthStr ?? getTodayIst().slice(0, 7);
  if (!MONTH_RE.test(ym)) {
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Please provide a valid month in YYYY-MM format.',
      userMessage: 'Please provide a valid month in YYYY-MM format.',
    });
  }
  const [y, m] = ym.split('-').map(Number);
  return { periodMonth: ym, year: y!, month: m! };
}

@Injectable()
export class SalaryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listSubstitutions(activeOnly = true) {
    const rows = await this.prisma.deliveryBoyLeaveSubstitution.findMany({
      where: activeOnly ? { isActive: true } : {},
      orderBy: [{ startDate: 'desc' }, { createdAt: 'desc' }],
      include: {
        absentDeliveryBoy: {
          select: { id: true, employeeCode: true, user: { select: { fullName: true, phone: true } } },
        },
        substituteDeliveryBoy: {
          select: { id: true, employeeCode: true, user: { select: { fullName: true, phone: true } } },
        },
        zone: { select: { id: true, name: true } },
      },
    });
    return {
      items: rows.map((r) => ({
        id: r.id,
        absentDeliveryBoyId: r.absentDeliveryBoyId,
        absentDeliveryBoyName: r.absentDeliveryBoy.user.fullName,
        substituteDeliveryBoyId: r.substituteDeliveryBoyId,
        substituteDeliveryBoyName: r.substituteDeliveryBoy.user.fullName,
        zoneId: r.zoneId,
        zoneName: r.zone?.name ?? null,
        startDate: dbDateToIstString(r.startDate),
        endDate: dbDateToIstString(r.endDate),
        reason: r.reason,
        isActive: r.isActive,
        createdAt: r.createdAt,
      })),
    };
  }

  async createSubstitution(
    dto: {
      absentDeliveryBoyId: string;
      substituteDeliveryBoyId: string;
      zoneId?: string;
      startDate: string;
      endDate: string;
      reason?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    if (dto.absentDeliveryBoyId === dto.substituteDeliveryBoyId) {
      throw new BadRequestException({
        code: 'SUBSTITUTE_SAME_AS_ABSENT',
        message: getPlainErrorMessage('SUBSTITUTE_SAME_AS_ABSENT'),
        userMessage: getPlainErrorMessage('SUBSTITUTE_SAME_AS_ABSENT'),
      });
    }
    if (compareIstDates(dto.startDate, dto.endDate) > 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    const startDb = istDateToDbDate(dto.startDate);
    const endDb = istDateToDbDate(dto.endDate);

    const created = await this.prisma.runInTransaction(async (tx) => {
      const boys = await tx.deliveryBoyProfile.findMany({
        where: {
          id: { in: [dto.absentDeliveryBoyId, dto.substituteDeliveryBoyId] },
          deletedAt: null,
        },
        select: { id: true },
      });
      if (boys.length !== 2) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: getPlainErrorMessage('INVALID_REFERENCE'),
          userMessage: getPlainErrorMessage('INVALID_REFERENCE'),
        });
      }

      await tx.$queryRaw`
        SELECT id FROM delivery_boy_profiles WHERE id = ${dto.absentDeliveryBoyId} FOR UPDATE
      `;

      const overlap = await tx.deliveryBoyLeaveSubstitution.findFirst({
        where: {
          absentDeliveryBoyId: dto.absentDeliveryBoyId,
          isActive: true,
          startDate: { lte: endDb },
          endDate: { gte: startDb },
        },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictException({
          code: 'OVERLAPPING_SUBSTITUTION',
          message: getPlainErrorMessage('OVERLAPPING_SUBSTITUTION'),
          userMessage: getPlainErrorMessage('OVERLAPPING_SUBSTITUTION'),
        });
      }

      const row = await tx.deliveryBoyLeaveSubstitution.create({
        data: {
          absentDeliveryBoyId: dto.absentDeliveryBoyId,
          substituteDeliveryBoyId: dto.substituteDeliveryBoyId,
          zoneId: dto.zoneId ?? null,
          startDate: startDb,
          endDate: endDb,
          reason: dto.reason?.trim() || null,
          assignedByUserId: actor.userId,
          isActive: true,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DELIVERY_LEAVE_SUBSTITUTION_CREATED',
          entityType: 'DeliveryBoyLeaveSubstitution',
          entityId: row.id,
          after: {
            absentDeliveryBoyId: dto.absentDeliveryBoyId,
            substituteDeliveryBoyId: dto.substituteDeliveryBoyId,
            startDate: dto.startDate,
            endDate: dto.endDate,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return row;
    });

    return {
      id: created.id,
      absentDeliveryBoyId: created.absentDeliveryBoyId,
      substituteDeliveryBoyId: created.substituteDeliveryBoyId,
      startDate: dbDateToIstString(created.startDate),
      endDate: dbDateToIstString(created.endDate),
      reason: created.reason,
      isActive: created.isActive,
    };
  }

  async cancelSubstitution(
    id: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.deliveryBoyLeaveSubstitution.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    await this.prisma.runInTransaction(async (tx) => {
      await tx.deliveryBoyLeaveSubstitution.update({
        where: { id },
        data: { isActive: false },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DELIVERY_LEAVE_SUBSTITUTION_CANCELLED',
          entityType: 'DeliveryBoyLeaveSubstitution',
          entityId: id,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });
    return { ok: true, id };
  }

  async getMonthlySummary(monthStr?: string, filterDeliveryBoyId?: string) {
    const { periodMonth, year, month } = resolveMonth(monthStr);
    const { startDate, endDate } = getIstMonthBounds(year, month);
    const startDb = istDateToDbDate(startDate);
    const endDb = istDateToDbDate(endDate);

    const [boys, deliveredRecords, existingStatements] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where: {
          deletedAt: null,
          ...(filterDeliveryBoyId ? { id: filterDeliveryBoyId } : {}),
        },
        orderBy: { user: { fullName: 'asc' } },
        select: {
          id: true,
          employeeCode: true,
          salaryMode: true,
          payPlanType: true,
          baseSalaryMinor: true,
          ratePerLitreMinor: true,
          commissionBps: true,
          isActive: true,
          user: { select: { fullName: true, phone: true } },
        },
      }),
      this.prisma.dailyDeliveryRecord.findMany({
        where: {
          deliveryDate: { gte: startDb, lte: endDb },
          status: DeliveryStatus.DELIVERED,
        },
        select: {
          deliveryBoyId: true,
          actualDeliveredByBoyId: true,
          quantity: true,
          volumeMlSnapshot: true,
          totalAmountMinor: true,
        },
      }),
      this.prisma.deliverySalaryStatement.findMany({
        where: {
          periodMonth,
          ...(filterDeliveryBoyId ? { deliveryBoyId: filterDeliveryBoyId } : {}),
        },
      }),
    ]);

    const statementMap = new Map(existingStatements.map((s) => [s.deliveryBoyId, s]));
    const stats = new Map<
      string,
      { ownVolumeMl: number; substituteVolumeMl: number; deliveredValueMinor: number; deliveredPouches: number }
    >();

    for (const rec of deliveredRecords) {
      const creditedBoyId = rec.actualDeliveredByBoyId ?? rec.deliveryBoyId;
      const isSub =
        rec.actualDeliveredByBoyId !== null &&
        rec.actualDeliveredByBoyId !== rec.deliveryBoyId;
      const vol = rec.volumeMlSnapshot * rec.quantity;
      const bucket = stats.get(creditedBoyId) ?? {
        ownVolumeMl: 0,
        substituteVolumeMl: 0,
        deliveredValueMinor: 0,
        deliveredPouches: 0,
      };
      if (isSub) {
        bucket.substituteVolumeMl += vol;
      } else {
        bucket.ownVolumeMl += vol;
      }
      bucket.deliveredValueMinor += rec.totalAmountMinor;
      bucket.deliveredPouches += rec.quantity;
      stats.set(creditedBoyId, bucket);
    }

    const items = boys.map((boy) => {
      const st = stats.get(boy.id) ?? {
        ownVolumeMl: 0,
        substituteVolumeMl: 0,
        deliveredValueMinor: 0,
        deliveredPouches: 0,
      };
      const totalVolumeMl = st.ownVolumeMl + st.substituteVolumeMl;
      const statement = statementMap.get(boy.id);
      const payableDays = statement?.payableDays ?? 26;
      const workingDays = statement?.workingDays ?? 26;
      const bonusMinor = statement?.bonusMinor ?? 0;
      const advanceRecoveryMinor = statement?.advanceRecoveryMinor ?? 0;
      const shortageDeductionMinor = statement?.shortageDeductionMinor ?? 0;

      const grossSalaryMinor =
        boy.payPlanType === 'SALARIED'
          ? computeSalariedPayrollMinor({
              baseSalaryMinor: boy.baseSalaryMinor,
              payableDays,
              workingDays,
              bonusMinor,
              advanceRecoveryMinor,
              shortageDeductionMinor,
            })
          : Math.max(
              0,
              computeDeliverySalaryMinor({
                salaryMode: boy.salaryMode,
                deliveredVolumeMl: totalVolumeMl,
                deliveredValueMinor: st.deliveredValueMinor,
                ratePerLitreMinor: boy.ratePerLitreMinor,
                commissionBps: boy.commissionBps,
              }) +
                bonusMinor -
                advanceRecoveryMinor -
                shortageDeductionMinor,
            );

      return {
        deliveryBoyId: boy.id,
        fullName: boy.user.fullName,
        phone: boy.user.phone,
        employeeCode: boy.employeeCode,
        salaryMode: boy.salaryMode,
        payPlanType: boy.payPlanType,
        baseSalaryMinor: boy.baseSalaryMinor,
        ratePerLitreMinor: boy.ratePerLitreMinor,
        commissionBps: boy.commissionBps,
        ownVolumeMl: st.ownVolumeMl,
        substituteVolumeMl: st.substituteVolumeMl,
        totalVolumeMl,
        totalLitres: Number((totalVolumeMl / 1000).toFixed(2)),
        deliveredPouches: st.deliveredPouches,
        deliveredValueMinor: st.deliveredValueMinor,
        payableDays,
        workingDays,
        bonusMinor,
        advanceRecoveryMinor,
        shortageDeductionMinor,
        grossSalaryMinor,
        statementId: statement?.id ?? null,
        statementStatus: statement?.status ?? null,
        paidAt: statement?.paidAt ?? null,
      };
    });

    const totalSalaryMinor = items.reduce((s, i) => s + i.grossSalaryMinor, 0);
    const totalVolumeMl = items.reduce((s, i) => s + i.totalVolumeMl, 0);

    return {
      periodMonth,
      startDate,
      endDate,
      totalLitres: Number((totalVolumeMl / 1000).toFixed(2)),
      totalSalaryMinor,
      items,
    };
  }

  async getMyEarnings(user: AuthenticatedUser, monthStr?: string) {
    if (!user.deliveryBoyProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }
    const summary = await this.getMonthlySummary(monthStr, user.deliveryBoyProfileId);
    return {
      periodMonth: summary.periodMonth,
      startDate: summary.startDate,
      endDate: summary.endDate,
      earnings: summary.items[0] ?? null,
    };
  }

  async generateStatements(
    monthStr: string | undefined,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const summary = await this.getMonthlySummary(monthStr);

    const saved = await this.prisma.runInTransaction(async (tx) => {
      const out = [];
      for (const item of summary.items) {
        const existing = await tx.deliverySalaryStatement.findUnique({
          where: {
            deliveryBoyId_periodMonth: {
              deliveryBoyId: item.deliveryBoyId,
              periodMonth: summary.periodMonth,
            },
          },
        });
        if (existing && existing.status === SalaryStatementStatus.PAID) {
          out.push(existing);
          continue;
        }
        const row = await tx.deliverySalaryStatement.upsert({
          where: {
            deliveryBoyId_periodMonth: {
              deliveryBoyId: item.deliveryBoyId,
              periodMonth: summary.periodMonth,
            },
          },
          update: {
            salaryMode: item.salaryMode,
            ratePerLitreMinor: item.ratePerLitreMinor,
            commissionBps: item.commissionBps,
            ownVolumeMl: item.ownVolumeMl,
            substituteVolumeMl: item.substituteVolumeMl,
            totalVolumeMl: item.totalVolumeMl,
            deliveredValueMinor: item.deliveredValueMinor,
            grossSalaryMinor: item.grossSalaryMinor,
            status: SalaryStatementStatus.APPROVED,
            approvedByUserId: actor.userId,
          },
          create: {
            deliveryBoyId: item.deliveryBoyId,
            periodMonth: summary.periodMonth,
            salaryMode: item.salaryMode,
            ratePerLitreMinor: item.ratePerLitreMinor,
            commissionBps: item.commissionBps,
            ownVolumeMl: item.ownVolumeMl,
            substituteVolumeMl: item.substituteVolumeMl,
            totalVolumeMl: item.totalVolumeMl,
            deliveredValueMinor: item.deliveredValueMinor,
            grossSalaryMinor: item.grossSalaryMinor,
            status: SalaryStatementStatus.APPROVED,
            approvedByUserId: actor.userId,
          },
        });
        out.push(row);
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DELIVERY_SALARY_STATEMENTS_GENERATED',
          entityType: 'DeliverySalaryStatement',
          metadata: {
            periodMonth: summary.periodMonth,
            count: out.length,
            totalSalaryMinor: summary.totalSalaryMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return out;
    });

    return {
      periodMonth: summary.periodMonth,
      generatedCount: saved.length,
      statements: saved,
    };
  }

  async markStatementPaid(
    statementId: string,
    notes: string | undefined,
    actor: AuthenticatedUser,
    req: RequestWithContext,
    idempotencyKey?: string,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM delivery_salary_statements WHERE id = ${statementId} FOR UPDATE
      `;
      const row = await tx.deliverySalaryStatement.findUnique({
        where: { id: statementId },
      });
      if (!row) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      if (row.status === SalaryStatementStatus.PAID) {
        if (idempotencyKey && row.idempotencyKey === idempotencyKey) {
          return row;
        }
        throw new ConflictException({
          code: 'INVALID_STATE_TRANSITION',
          message: 'This salary statement is already marked paid.',
          userMessage: 'This salary statement is already marked paid.',
        });
      }

      const paid = await tx.deliverySalaryStatement.update({
        where: { id: statementId },
        data: {
          status: SalaryStatementStatus.PAID,
          paidAt: new Date(),
          approvedByUserId: actor.userId,
          ...(notes ? { notes: notes.trim() } : {}),
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'DELIVERY_SALARY_MARKED_PAID',
          entityType: 'DeliverySalaryStatement',
          entityId: statementId,
          after: {
            deliveryBoyId: paid.deliveryBoyId,
            periodMonth: paid.periodMonth,
            grossSalaryMinor: paid.grossSalaryMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return paid;
    });

    return updated;
  }
}
