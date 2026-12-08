import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  DeliveryStatus,
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  Prisma,
  SalaryStatementStatus,
} from '@prisma/client';
import {
  PARTNER_CASH_ENTRY_TYPE_LABELS,
  PARTNER_CASH_PAYMENT_MODE_LABELS,
  compareIstDates,
  computeDeliverySalaryMinor,
  computeSalariedPayrollMinor,
  dbDateToIstString,
  formatInrFromMinor,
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

const MANUAL_ENTRY_TYPES = new Set<PartnerCashEntryType>([
  PartnerCashEntryType.ADVANCE,
  PartnerCashEntryType.CHANGE_FLOAT,
  PartnerCashEntryType.EXPENSE_ALLOWANCE,
  PartnerCashEntryType.BONUS_HANDOUT,
  PartnerCashEntryType.REPAYMENT,
]);

function isRecoverableEntryType(entryType: PartnerCashEntryType): boolean {
  return (
    entryType === PartnerCashEntryType.ADVANCE ||
    entryType === PartnerCashEntryType.CHANGE_FLOAT
  );
}

function summarizePartnerCashEntries(
  rows: ReadonlyArray<{
    entryType: PartnerCashEntryType;
    amountMinor: number;
    isRecoverable: boolean;
    voidedAt?: Date | null;
  }>,
) {
  let recoverableGivenMinor = 0;
  let expenseMinor = 0;
  let bonusMinor = 0;
  let repaidMinor = 0;
  let salaryRecoveredMinor = 0;

  for (const row of rows) {
    if (row.voidedAt) continue;
    if (row.entryType === PartnerCashEntryType.REPAYMENT) {
      repaidMinor += row.amountMinor;
    } else if (row.entryType === PartnerCashEntryType.SALARY_DEDUCTION) {
      salaryRecoveredMinor += row.amountMinor;
    } else if (row.entryType === PartnerCashEntryType.EXPENSE_ALLOWANCE) {
      expenseMinor += row.amountMinor;
    } else if (row.entryType === PartnerCashEntryType.BONUS_HANDOUT) {
      bonusMinor += row.amountMinor;
    } else if (row.isRecoverable || isRecoverableEntryType(row.entryType)) {
      recoverableGivenMinor += row.amountMinor;
    }
  }

  const totalGivenMinor = recoverableGivenMinor + expenseMinor + bonusMinor;
  const outstandingAdvanceMinor = Math.max(
    0,
    recoverableGivenMinor - repaidMinor - salaryRecoveredMinor,
  );

  return {
    totalGivenMinor,
    recoverableGivenMinor,
    expenseMinor,
    bonusMinor,
    repaidMinor,
    salaryRecoveredMinor,
    outstandingAdvanceMinor,
  };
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

    const [boys, deliveredRecords, existingStatements, activeCashEntries] =
      await Promise.all([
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
        typeof this.prisma.deliveryPartnerCashEntry?.findMany === 'function'
          ? this.prisma.deliveryPartnerCashEntry.findMany({
              where: {
                voidedAt: null,
                ...(filterDeliveryBoyId
                  ? { deliveryBoyId: filterDeliveryBoyId }
                  : {}),
              },
              select: {
                deliveryBoyId: true,
                entryType: true,
                amountMinor: true,
                isRecoverable: true,
                entryDate: true,
              },
            })
          : Promise.resolve([]),
      ]);

    const cashByBoy = new Map<string, typeof activeCashEntries>();
    for (const entry of activeCashEntries) {
      const list = cashByBoy.get(entry.deliveryBoyId) ?? [];
      list.push(entry);
      cashByBoy.set(entry.deliveryBoyId, list);
    }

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

      const boyCashRows = cashByBoy.get(boy.id) ?? [];
      const boyCashSummary = summarizePartnerCashEntries(boyCashRows);
      const monthCashSummary = summarizePartnerCashEntries(
        boyCashRows.filter((row) => {
          const ymd = dbDateToIstString(row.entryDate);
          return ymd >= startDate && ymd <= endDate;
        }),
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
        outstandingAdvanceMinor: boyCashSummary.outstandingAdvanceMinor,
        monthCashGivenMinor: monthCashSummary.totalGivenMinor,
        grossSalaryMinor,
        statementId: statement?.id ?? null,
        statementStatus: statement?.status ?? null,
        paidAt: statement?.paidAt ?? null,
      };
    });

    const totalSalaryMinor = items.reduce((s, i) => s + i.grossSalaryMinor, 0);
    const totalVolumeMl = items.reduce((s, i) => s + i.totalVolumeMl, 0);
    const totalOutstandingAdvanceMinor = items.reduce(
      (s, i) => s + i.outstandingAdvanceMinor,
      0,
    );

    return {
      periodMonth,
      startDate,
      endDate,
      totalLitres: Number((totalVolumeMl / 1000).toFixed(2)),
      totalSalaryMinor,
      totalOutstandingAdvanceMinor,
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

      if (
        paid.advanceRecoveryMinor > 0 &&
        typeof tx.deliveryPartnerCashEntry?.findFirst === 'function'
      ) {
        const existingDeduction = await tx.deliveryPartnerCashEntry.findFirst({
          where: {
            salaryStatementId: paid.id,
            entryType: PartnerCashEntryType.SALARY_DEDUCTION,
            voidedAt: null,
          },
          select: { id: true },
        });
        if (!existingDeduction) {
          const noteSuffix = notes?.trim() ? ` — ${notes.trim()}` : '';
          await tx.deliveryPartnerCashEntry.create({
            data: {
              deliveryBoyId: paid.deliveryBoyId,
              entryType: PartnerCashEntryType.SALARY_DEDUCTION,
              paymentMode: PartnerCashPaymentMode.SALARY_DEDUCTION,
              amountMinor: paid.advanceRecoveryMinor,
              isRecoverable: false,
              entryDate: istDateToDbDate(getTodayIst()),
              referenceNo: paid.periodMonth,
              notes: `Recovered from ${paid.periodMonth} salary payout${noteSuffix}`,
              recordedByUserId: actor.userId,
              salaryStatementId: paid.id,
            },
          });
        }
      }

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
            advanceRecoveryMinor: paid.advanceRecoveryMinor,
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

  private toCashEntryDto(row: {
    id: string;
    deliveryBoyId: string;
    entryType: PartnerCashEntryType;
    paymentMode: PartnerCashPaymentMode;
    amountMinor: number;
    isRecoverable: boolean;
    entryDate: Date;
    referenceNo: string | null;
    notes: string;
    recordedByUserId: string;
    salaryStatementId: string | null;
    voidedAt: Date | null;
    voidedByUserId: string | null;
    voidReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    deliveryBoy?: {
      id: string;
      employeeCode: string | null;
      user: { fullName: string; phone: string };
    };
    recordedByUser?: { id: string; fullName: string; role: string } | null;
    voidedByUser?: { id: string; fullName: string } | null;
    salaryStatement?: { id: string; periodMonth: string; status: SalaryStatementStatus } | null;
  }) {
    return {
      id: row.id,
      deliveryBoyId: row.deliveryBoyId,
      deliveryBoyName: row.deliveryBoy?.user.fullName ?? '',
      deliveryBoyPhone: row.deliveryBoy?.user.phone ?? '',
      employeeCode: row.deliveryBoy?.employeeCode ?? null,
      entryType: row.entryType,
      entryTypeLabel:
        PARTNER_CASH_ENTRY_TYPE_LABELS[row.entryType] ?? 'Cash Entry',
      paymentMode: row.paymentMode,
      paymentModeLabel:
        PARTNER_CASH_PAYMENT_MODE_LABELS[row.paymentMode] ?? 'Cash',
      amountMinor: row.amountMinor,
      amountFormatted: formatInrFromMinor(row.amountMinor),
      isRecoverable: row.isRecoverable,
      entryDate: dbDateToIstString(row.entryDate),
      referenceNo: row.referenceNo,
      notes: row.notes,
      recordedByUserId: row.recordedByUserId,
      recordedByName: row.recordedByUser?.fullName ?? 'Admin',
      salaryStatementId: row.salaryStatementId,
      salaryStatementMonth: row.salaryStatement?.periodMonth ?? null,
      isVoided: row.voidedAt !== null,
      voidedAt: row.voidedAt,
      voidedByName: row.voidedByUser?.fullName ?? null,
      voidReason: row.voidReason,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async listCashEntries(query: {
    deliveryBoyId?: string;
    entryType?: PartnerCashEntryType;
    fromDate?: string;
    toDate?: string;
    search?: string;
    includeVoided?: boolean;
    page?: number;
    limit?: number;
  }) {
    if (
      query.fromDate &&
      query.toDate &&
      compareIstDates(query.fromDate, query.toDate) > 0
    ) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const skip = (page - 1) * limit;

    const where: Prisma.DeliveryPartnerCashEntryWhereInput = {
      ...(query.includeVoided ? {} : { voidedAt: null }),
      ...(query.deliveryBoyId ? { deliveryBoyId: query.deliveryBoyId } : {}),
      ...(query.entryType ? { entryType: query.entryType } : {}),
    };

    if (query.fromDate || query.toDate) {
      where.entryDate = {
        ...(query.fromDate ? { gte: istDateToDbDate(query.fromDate) } : {}),
        ...(query.toDate ? { lte: istDateToDbDate(query.toDate) } : {}),
      };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { notes: { contains: q, mode: 'insensitive' } },
        { referenceNo: { contains: q, mode: 'insensitive' } },
        { deliveryBoy: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
        { deliveryBoy: { user: { phone: { contains: q } } } },
      ];
    }

    const [boys, allActiveEntries, rows, total] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where: {
          deletedAt: null,
          ...(query.deliveryBoyId ? { id: query.deliveryBoyId } : {}),
        },
        orderBy: { user: { fullName: 'asc' } },
        select: {
          id: true,
          employeeCode: true,
          isActive: true,
          user: { select: { fullName: true, phone: true } },
        },
      }),
      this.prisma.deliveryPartnerCashEntry.findMany({
        where: {
          voidedAt: null,
          ...(query.deliveryBoyId ? { deliveryBoyId: query.deliveryBoyId } : {}),
        },
        select: {
          deliveryBoyId: true,
          entryType: true,
          amountMinor: true,
          isRecoverable: true,
          entryDate: true,
        },
      }),
      this.prisma.deliveryPartnerCashEntry.findMany({
        where,
        orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          deliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          recordedByUser: { select: { id: true, fullName: true, role: true } },
          voidedByUser: { select: { id: true, fullName: true } },
          salaryStatement: {
            select: { id: true, periodMonth: true, status: true },
          },
        },
      }),
      this.prisma.deliveryPartnerCashEntry.count({ where }),
    ]);

    const entriesByBoy = new Map<string, typeof allActiveEntries>();
    for (const e of allActiveEntries) {
      const list = entriesByBoy.get(e.deliveryBoyId) ?? [];
      list.push(e);
      entriesByBoy.set(e.deliveryBoyId, list);
    }

    const partnerBalances = boys
      .map((boy) => {
        const boyRows = entriesByBoy.get(boy.id) ?? [];
        const stats = summarizePartnerCashEntries(boyRows);
        let lastEntryDate: string | null = null;
        for (const r of boyRows) {
          const ymd = dbDateToIstString(r.entryDate);
          if (!lastEntryDate || ymd > lastEntryDate) {
            lastEntryDate = ymd;
          }
        }
        return {
          deliveryBoyId: boy.id,
          fullName: boy.user.fullName,
          phone: boy.user.phone,
          employeeCode: boy.employeeCode,
          isActive: boy.isActive,
          totalGivenMinor: stats.totalGivenMinor,
          totalGivenFormatted: formatInrFromMinor(stats.totalGivenMinor),
          recoverableGivenMinor: stats.recoverableGivenMinor,
          repaidMinor: stats.repaidMinor,
          salaryRecoveredMinor: stats.salaryRecoveredMinor,
          outstandingAdvanceMinor: stats.outstandingAdvanceMinor,
          outstandingAdvanceFormatted: formatInrFromMinor(
            stats.outstandingAdvanceMinor,
          ),
          expenseMinor: stats.expenseMinor,
          bonusMinor: stats.bonusMinor,
          entryCount: boyRows.length,
          lastEntryDate,
        };
      })
      .sort((a, b) => {
        if (b.outstandingAdvanceMinor !== a.outstandingAdvanceMinor) {
          return b.outstandingAdvanceMinor - a.outstandingAdvanceMinor;
        }
        if (b.totalGivenMinor !== a.totalGivenMinor) {
          return b.totalGivenMinor - a.totalGivenMinor;
        }
        return a.fullName.localeCompare(b.fullName);
      });

    // Summary respects optional date range for period flow, while outstanding advance is always live all-time
    const periodEntries =
      query.fromDate || query.toDate
        ? allActiveEntries.filter((e) => {
            const ymd = dbDateToIstString(e.entryDate);
            if (query.fromDate && ymd < query.fromDate) return false;
            if (query.toDate && ymd > query.toDate) return false;
            return true;
          })
        : allActiveEntries;
    const periodSummary = summarizePartnerCashEntries(periodEntries);
    const liveSummary = summarizePartnerCashEntries(allActiveEntries);

    return {
      summary: {
        totalGivenMinor: periodSummary.totalGivenMinor,
        totalGivenFormatted: formatInrFromMinor(periodSummary.totalGivenMinor),
        totalRecoverableGivenMinor: periodSummary.recoverableGivenMinor,
        totalRecoverableGivenFormatted: formatInrFromMinor(
          periodSummary.recoverableGivenMinor,
        ),
        totalRepaidMinor: periodSummary.repaidMinor,
        totalRepaidFormatted: formatInrFromMinor(periodSummary.repaidMinor),
        totalSalaryRecoveredMinor: periodSummary.salaryRecoveredMinor,
        totalSalaryRecoveredFormatted: formatInrFromMinor(
          periodSummary.salaryRecoveredMinor,
        ),
        totalExpenseMinor: periodSummary.expenseMinor,
        totalExpenseFormatted: formatInrFromMinor(periodSummary.expenseMinor),
        totalBonusMinor: periodSummary.bonusMinor,
        totalBonusFormatted: formatInrFromMinor(periodSummary.bonusMinor),
        totalOutstandingAdvanceMinor: liveSummary.outstandingAdvanceMinor,
        totalOutstandingAdvanceFormatted: formatInrFromMinor(
          liveSummary.outstandingAdvanceMinor,
        ),
        activeEntryCount: periodEntries.length,
      },
      partnerBalances,
      items: rows.map((row) => this.toCashEntryDto(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async createCashEntry(
    dto: {
      deliveryBoyId: string;
      entryType: PartnerCashEntryType;
      paymentMode?: PartnerCashPaymentMode;
      amountMinor: number;
      entryDate?: string;
      referenceNo?: string;
      notes: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
    idempotencyKey?: string,
  ) {
    if (!MANUAL_ENTRY_TYPES.has(dto.entryType)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please choose a valid cash payout or repayment type.',
        userMessage: 'Please choose a valid cash payout or repayment type.',
      });
    }

    const notes = dto.notes.trim();
    if (notes.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please add a short note explaining this cash amount.',
        userMessage: 'Please add a short note explaining this cash amount.',
      });
    }

    if (!Number.isInteger(dto.amountMinor) || dto.amountMinor <= 0) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Amount must be greater than ₹0.',
        userMessage: 'Amount must be greater than ₹0.',
      });
    }

    const entryDateYmd = dto.entryDate ?? getTodayIst();
    const entryDbDate = istDateToDbDate(entryDateYmd);
    const paymentMode =
      dto.paymentMode && dto.paymentMode !== PartnerCashPaymentMode.SALARY_DEDUCTION
        ? dto.paymentMode
        : PartnerCashPaymentMode.CASH;
    const referenceNo = dto.referenceNo?.trim() || null;
    const isRecoverable = isRecoverableEntryType(dto.entryType);

    return this.prisma.runInTransaction(async (tx) => {
      if (idempotencyKey) {
        const existingReplay = await tx.deliveryPartnerCashEntry.findUnique({
          where: { idempotencyKey },
          include: {
            deliveryBoy: {
              select: {
                id: true,
                employeeCode: true,
                user: { select: { fullName: true, phone: true } },
              },
            },
            recordedByUser: { select: { id: true, fullName: true, role: true } },
            voidedByUser: { select: { id: true, fullName: true } },
            salaryStatement: {
              select: { id: true, periodMonth: true, status: true },
            },
          },
        });
        if (existingReplay) {
          if (
            existingReplay.deliveryBoyId !== dto.deliveryBoyId ||
            existingReplay.entryType !== dto.entryType ||
            existingReplay.amountMinor !== dto.amountMinor
          ) {
            throw new ConflictException({
              code: 'DUPLICATE_REQUEST_CONFLICT',
              message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            });
          }
          const activeRows = await tx.deliveryPartnerCashEntry.findMany({
            where: { deliveryBoyId: dto.deliveryBoyId, voidedAt: null },
            select: { entryType: true, amountMinor: true, isRecoverable: true },
          });
          const summary = summarizePartnerCashEntries(activeRows);
          return {
            entry: this.toCashEntryDto(existingReplay),
            outstandingAdvanceMinor: summary.outstandingAdvanceMinor,
            outstandingAdvanceFormatted: formatInrFromMinor(
              summary.outstandingAdvanceMinor,
            ),
            replayed: true,
          };
        }
      }

      await tx.$queryRaw`
        SELECT id FROM delivery_boy_profiles WHERE id = ${dto.deliveryBoyId} AND deleted_at IS NULL FOR UPDATE
      `;

      const partner = await tx.deliveryBoyProfile.findFirst({
        where: { id: dto.deliveryBoyId, deletedAt: null },
        select: {
          id: true,
          user: { select: { fullName: true } },
        },
      });
      if (!partner) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const activeRows = await tx.deliveryPartnerCashEntry.findMany({
        where: { deliveryBoyId: dto.deliveryBoyId, voidedAt: null },
        select: { entryType: true, amountMinor: true, isRecoverable: true },
      });
      const currentSummary = summarizePartnerCashEntries(activeRows);

      if (
        dto.entryType === PartnerCashEntryType.REPAYMENT &&
        dto.amountMinor > currentSummary.outstandingAdvanceMinor
      ) {
        throw new BadRequestException({
          code: 'REPAYMENT_EXCEEDS_ADVANCE',
          message: `Repayment cannot exceed ${partner.user.fullName}'s current outstanding advance of ${formatInrFromMinor(currentSummary.outstandingAdvanceMinor)}.`,
          userMessage: `Repayment cannot exceed ${partner.user.fullName}'s current outstanding advance of ${formatInrFromMinor(currentSummary.outstandingAdvanceMinor)}.`,
        });
      }

      const created = await tx.deliveryPartnerCashEntry.create({
        data: {
          deliveryBoyId: dto.deliveryBoyId,
          entryType: dto.entryType,
          paymentMode,
          amountMinor: dto.amountMinor,
          isRecoverable,
          entryDate: entryDbDate,
          referenceNo,
          notes,
          recordedByUserId: actor.userId,
          idempotencyKey: idempotencyKey ?? null,
        },
        include: {
          deliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          recordedByUser: { select: { id: true, fullName: true, role: true } },
          voidedByUser: { select: { id: true, fullName: true } },
          salaryStatement: {
            select: { id: true, periodMonth: true, status: true },
          },
        },
      });

      const nextSummary = summarizePartnerCashEntries([
        ...activeRows,
        {
          entryType: created.entryType,
          amountMinor: created.amountMinor,
          isRecoverable: created.isRecoverable,
        },
      ]);

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PARTNER_CASH_ENTRY_CREATED',
          entityType: 'DeliveryPartnerCashEntry',
          entityId: created.id,
          after: {
            deliveryBoyId: created.deliveryBoyId,
            entryType: created.entryType,
            paymentMode: created.paymentMode,
            amountMinor: created.amountMinor,
            isRecoverable: created.isRecoverable,
            entryDate: entryDateYmd,
            referenceNo: created.referenceNo,
            notes: created.notes,
            outstandingAdvanceMinor: nextSummary.outstandingAdvanceMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        entry: this.toCashEntryDto(created),
        outstandingAdvanceMinor: nextSummary.outstandingAdvanceMinor,
        outstandingAdvanceFormatted: formatInrFromMinor(
          nextSummary.outstandingAdvanceMinor,
        ),
        replayed: false,
      };
    });
  }

  async updateCashEntryNote(
    id: string,
    dto: { notes: string; referenceNo?: string | null },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const notes = dto.notes.trim();
    if (notes.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a note with at least 2 characters.',
        userMessage: 'Please enter a note with at least 2 characters.',
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.deliveryPartnerCashEntry.findUnique({
        where: { id },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      if (existing.voidedAt) {
        throw new ConflictException({
          code: 'CASH_ENTRY_ALREADY_VOIDED',
          message: getPlainErrorMessage('CASH_ENTRY_ALREADY_VOIDED'),
          userMessage: getPlainErrorMessage('CASH_ENTRY_ALREADY_VOIDED'),
        });
      }

      const nextRef =
        dto.referenceNo === undefined
          ? existing.referenceNo
          : dto.referenceNo?.trim() || null;

      const updated = await tx.deliveryPartnerCashEntry.update({
        where: { id },
        data: {
          notes,
          referenceNo: nextRef,
        },
        include: {
          deliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          recordedByUser: { select: { id: true, fullName: true, role: true } },
          voidedByUser: { select: { id: true, fullName: true } },
          salaryStatement: {
            select: { id: true, periodMonth: true, status: true },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PARTNER_CASH_ENTRY_NOTE_UPDATED',
          entityType: 'DeliveryPartnerCashEntry',
          entityId: id,
          before: {
            notes: existing.notes,
            referenceNo: existing.referenceNo,
          },
          after: {
            notes: updated.notes,
            referenceNo: updated.referenceNo,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return this.toCashEntryDto(updated);
    });
  }

  async voidCashEntry(
    id: string,
    reasonRaw: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const voidReason = reasonRaw.trim();
    if (voidReason.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide a short reason for cancelling this entry.',
        userMessage: 'Please provide a short reason for cancelling this entry.',
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM delivery_partner_cash_entries WHERE id = ${id} FOR UPDATE
      `;
      const existing = await tx.deliveryPartnerCashEntry.findUnique({
        where: { id },
        include: {
          salaryStatement: { select: { id: true, status: true, periodMonth: true } },
        },
      });
      if (!existing) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      if (existing.voidedAt) {
        throw new ConflictException({
          code: 'CASH_ENTRY_ALREADY_VOIDED',
          message: getPlainErrorMessage('CASH_ENTRY_ALREADY_VOIDED'),
          userMessage: getPlainErrorMessage('CASH_ENTRY_ALREADY_VOIDED'),
        });
      }
      if (existing.salaryStatement?.status === SalaryStatementStatus.PAID) {
        throw new ConflictException({
          code: 'CASH_ENTRY_LOCKED_BY_PAYROLL',
          message: getPlainErrorMessage('CASH_ENTRY_LOCKED_BY_PAYROLL'),
          userMessage: getPlainErrorMessage('CASH_ENTRY_LOCKED_BY_PAYROLL'),
        });
      }

      const voided = await tx.deliveryPartnerCashEntry.update({
        where: { id },
        data: {
          voidedAt: new Date(),
          voidedByUserId: actor.userId,
          voidReason,
        },
        include: {
          deliveryBoy: {
            select: {
              id: true,
              employeeCode: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          recordedByUser: { select: { id: true, fullName: true, role: true } },
          voidedByUser: { select: { id: true, fullName: true } },
          salaryStatement: {
            select: { id: true, periodMonth: true, status: true },
          },
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PARTNER_CASH_ENTRY_VOIDED',
          entityType: 'DeliveryPartnerCashEntry',
          entityId: id,
          before: {
            deliveryBoyId: existing.deliveryBoyId,
            entryType: existing.entryType,
            amountMinor: existing.amountMinor,
            notes: existing.notes,
          },
          after: {
            voided: true,
            voidReason,
          },
          reason: voidReason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return this.toCashEntryDto(voided);
    });
  }

  async getMyCashEntries(user: AuthenticatedUser) {
    if (!user.deliveryBoyProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const rows = await this.prisma.deliveryPartnerCashEntry.findMany({
      where: {
        deliveryBoyId: user.deliveryBoyProfileId,
        voidedAt: null,
      },
      orderBy: [{ entryDate: 'desc' }, { createdAt: 'desc' }],
      take: 100,
      include: {
        deliveryBoy: {
          select: {
            id: true,
            employeeCode: true,
            user: { select: { fullName: true, phone: true } },
          },
        },
        recordedByUser: { select: { id: true, fullName: true, role: true } },
        voidedByUser: { select: { id: true, fullName: true } },
        salaryStatement: {
          select: { id: true, periodMonth: true, status: true },
        },
      },
    });

    const summary = summarizePartnerCashEntries(rows);
    return {
      summary: {
        totalGivenMinor: summary.totalGivenMinor,
        totalGivenFormatted: formatInrFromMinor(summary.totalGivenMinor),
        recoverableGivenMinor: summary.recoverableGivenMinor,
        repaidMinor: summary.repaidMinor,
        salaryRecoveredMinor: summary.salaryRecoveredMinor,
        expenseMinor: summary.expenseMinor,
        bonusMinor: summary.bonusMinor,
        outstandingAdvanceMinor: summary.outstandingAdvanceMinor,
        outstandingAdvanceFormatted: formatInrFromMinor(
          summary.outstandingAdvanceMinor,
        ),
      },
      items: rows.map((row) => this.toCashEntryDto(row)),
    };
  }
}
