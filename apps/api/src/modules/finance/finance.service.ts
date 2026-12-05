import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AddonOrderStatus,
  CustomerApprovalStatus,
  LedgerDirection,
  LedgerEntryType,
  P2pPaymentStatus,
  Prisma,
} from '@prisma/client';
import {
  APPROVAL_STATUS_LABELS,
  compareIstDates,
  dbDateToIstString,
  enumerateIstDateRange,
  formatInrFromMinor,
  getIstMonthBounds,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
  LEDGER_TYPE_LABELS,
  sumMinor,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { istDateEndUtc, istDateStartUtc } from '../../common/utils/ist-range.util';
import { AuditService } from '../audit/audit.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import type { CreateBillingAdjustmentDto } from './dto/create-billing-adjustment.dto';
import type {
  FinanceBillingQueryDto,
  FinanceDateRangeQueryDto,
  ListFinanceAccountsDto,
  ListLedgerDto,
} from './dto/finance-query.dto';

@Injectable()
export class FinanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolver: EffectiveMilkResolver,
    private readonly audit: AuditService,
  ) {}

  private resolveDateBounds(params: {
    fromDate?: string;
    toDate?: string;
    year?: number;
    month?: number;
  }): { startDate: string; endDate: string } {
    if (params.year !== undefined || params.month !== undefined) {
      if (params.year === undefined || params.month === undefined) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Please provide both year and month together.',
          userMessage: 'Please provide both year and month together.',
        });
      }
      const bounds = getIstMonthBounds(params.year, params.month);
      return { startDate: bounds.startDate, endDate: bounds.endDate };
    }

    const today = getTodayIst();
    const currentYear = Number(today.slice(0, 4));
    const currentMonth = Number(today.slice(5, 7));
    const currentBounds = getIstMonthBounds(currentYear, currentMonth);

    let startDate: string;
    let endDate: string;

    if (params.fromDate && params.toDate) {
      startDate = params.fromDate;
      endDate = params.toDate;
    } else if (params.fromDate) {
      startDate = params.fromDate;
      const y = Number(params.fromDate.slice(0, 4));
      const m = Number(params.fromDate.slice(5, 7));
      endDate = getIstMonthBounds(y, m).endDate;
    } else if (params.toDate) {
      endDate = params.toDate;
      startDate = `${params.toDate.slice(0, 7)}-01`;
    } else {
      startDate = currentBounds.startDate;
      endDate = currentBounds.endDate;
    }

    if (compareIstDates(startDate, endDate) > 0) {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: getPlainErrorMessage('INVALID_DATE_RANGE'),
        userMessage: getPlainErrorMessage('INVALID_DATE_RANGE'),
      });
    }

    try {
      enumerateIstDateRange(startDate, endDate, 366);
    } catch {
      throw new BadRequestException({
        code: 'INVALID_DATE_RANGE',
        message: 'Please select a date range of 366 days or fewer.',
        userMessage: 'Please select a date range of 366 days or fewer.',
      });
    }

    return { startDate, endDate };
  }

  private buildBalanceSummary(balanceMinor: number) {
    const amountDueMinor = balanceMinor < 0 ? -balanceMinor : 0;
    const advanceCreditMinor = balanceMinor > 0 ? balanceMinor : 0;
    return {
      balanceMinor,
      balanceFormatted: formatInrFromMinor(balanceMinor),
      amountDueMinor,
      amountDueFormatted: formatInrFromMinor(amountDueMinor),
      advanceCreditMinor,
      advanceCreditFormatted: formatInrFromMinor(advanceCreditMinor),
    };
  }

  async getSummary(query: FinanceDateRangeQueryDto) {
    const { startDate, endDate } = this.resolveDateBounds(query);
    const startUtc = istDateStartUtc(startDate);
    const endUtc = istDateEndUtc(endDate);
    const startDb = istDateToDbDate(startDate);
    const endDb = istDateToDbDate(endDate);

    const [
      approvedCustomers,
      allActiveCustomers,
      addonOrdersAgg,
      supplyAgg,
      p2pGrouped,
    ] = await Promise.all([
      this.prisma.customerProfile.findMany({
        where: {
          approvalStatus: CustomerApprovalStatus.APPROVED,
          deletedAt: null,
          user: { isActive: true, deletedAt: null },
        },
        select: {
          id: true,
          approvalStatus: true,
          deletedAt: true,
        },
      }),
      this.prisma.customerProfile.findMany({
        where: {
          deletedAt: null,
          user: { deletedAt: null },
        },
        select: { balanceMinor: true },
      }),
      this.prisma.addonOrder.aggregate({
        where: {
          status: { not: AddonOrderStatus.CANCELLED },
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _sum: { totalAmountMinor: true },
        _count: { id: true },
      }),
      this.prisma.incomingMilkSupply.aggregate({
        where: {
          deletedAt: null,
          supplyDate: { gte: startDb, lte: endDb },
        },
        _sum: { costMinor: true, volumeMl: true },
        _count: { id: true },
      }),
      this.prisma.p2pPaymentSubmission.groupBy({
        by: ['status'],
        where: {
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _sum: { amountMinor: true },
        _count: { id: true },
      }),
    ]);

    const { byCustomer } = await this.resolver.resolveForCustomersInDateRange(
      startDate,
      endDate,
      approvedCustomers,
    );

    let milkDeliverableLitresMl = 0;
    let leaveDaysSkippedCount = 0;
    const milkAmounts: number[] = [];

    for (const days of byCustomer.values()) {
      for (const d of days) {
        if (d.onLeave) {
          leaveDaysSkippedCount += 1;
          continue;
        }
        milkDeliverableLitresMl += d.totalLitresMl;
        milkAmounts.push(d.estimatedAmountMinor);
      }
    }

    const milkBillingMinor = sumMinor(milkAmounts);
    const addonOrdersRevenueMinor = addonOrdersAgg._sum.totalAmountMinor ?? 0;
    const addonOrdersCount = addonOrdersAgg._count.id;
    const supplyCostMinor = supplyAgg._sum.costMinor ?? 0;
    const supplyVolumeMl = supplyAgg._sum.volumeMl ?? 0;

    let p2pApprovedTotalMinor = 0;
    let p2pApprovedCount = 0;
    let p2pPendingTotalMinor = 0;
    let p2pPendingCount = 0;
    let p2pRejectedTotalMinor = 0;
    let p2pRejectedCount = 0;

    for (const row of p2pGrouped) {
      const amt = row._sum.amountMinor ?? 0;
      if (row.status === P2pPaymentStatus.APPROVED) {
        p2pApprovedTotalMinor = amt;
        p2pApprovedCount = row._count.id;
      } else if (row.status === P2pPaymentStatus.PENDING_REVIEW) {
        p2pPendingTotalMinor = amt;
        p2pPendingCount = row._count.id;
      } else if (row.status === P2pPaymentStatus.REJECTED) {
        p2pRejectedTotalMinor = amt;
        p2pRejectedCount = row._count.id;
      }
    }

    let totalReceivablesMinor = 0;
    let totalAdvanceCreditMinor = 0;
    for (const c of allActiveCustomers) {
      if (c.balanceMinor < 0) {
        totalReceivablesMinor += -c.balanceMinor;
      } else if (c.balanceMinor > 0) {
        totalAdvanceCreditMinor += c.balanceMinor;
      }
    }

    const totalRevenueMinor = sumMinor([
      milkBillingMinor,
      addonOrdersRevenueMinor,
    ]);
    const netMarginMinor = totalRevenueMinor - supplyCostMinor;

    return {
      fromDate: startDate,
      toDate: endDate,
      milkBillingMinor,
      milkBillingFormatted: formatInrFromMinor(milkBillingMinor),
      milkDeliverableLitresMl,
      leaveDaysSkippedCount,
      addonOrdersRevenueMinor,
      addonOrdersRevenueFormatted: formatInrFromMinor(addonOrdersRevenueMinor),
      addonOrdersCount,
      totalRevenueMinor,
      totalRevenueFormatted: formatInrFromMinor(totalRevenueMinor),
      supplyCostMinor,
      supplyCostFormatted: formatInrFromMinor(supplyCostMinor),
      supplyVolumeMl,
      netMarginMinor,
      netMarginFormatted: formatInrFromMinor(netMarginMinor),
      p2pApprovedTotalMinor,
      p2pApprovedTotalFormatted: formatInrFromMinor(p2pApprovedTotalMinor),
      p2pApprovedCount,
      p2pPendingTotalMinor,
      p2pPendingTotalFormatted: formatInrFromMinor(p2pPendingTotalMinor),
      p2pPendingCount,
      p2pRejectedTotalMinor,
      p2pRejectedTotalFormatted: formatInrFromMinor(p2pRejectedTotalMinor),
      p2pRejectedCount,
      totalReceivablesMinor,
      totalReceivablesFormatted: formatInrFromMinor(totalReceivablesMinor),
      totalAdvanceCreditMinor,
      totalAdvanceCreditFormatted: formatInrFromMinor(totalAdvanceCreditMinor),
    };
  }

  async getBilling(query: FinanceBillingQueryDto) {
    const { startDate, endDate } = this.resolveDateBounds(query);
    const startUtc = istDateStartUtc(startDate);
    const endUtc = istDateEndUtc(endDate);

    const customerWhere: Prisma.CustomerProfileWhereInput = {
      deletedAt: null,
      approvalStatus: CustomerApprovalStatus.APPROVED,
      user: {
        deletedAt: null,
        isActive: true,
        ...(query.search && query.search.trim().length > 0
          ? {
              OR: [
                {
                  fullName: {
                    contains: query.search.trim(),
                    mode: 'insensitive',
                  },
                },
                {
                  phone: {
                    contains: query.search.trim(),
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
      },
      ...(query.customerId ? { id: query.customerId } : {}),
    };

    const customers = await this.prisma.customerProfile.findMany({
      where: customerWhere,
      select: {
        id: true,
        approvalStatus: true,
        deletedAt: true,
        balanceMinor: true,
        user: {
          select: {
            fullName: true,
            phone: true,
            isActive: true,
          },
        },
      },
      orderBy: [{ user: { fullName: 'asc' } }, { id: 'asc' }],
    });

    if (customers.length === 0) {
      return {
        fromDate: startDate,
        toDate: endDate,
        totals: {
          totalCustomers: 0,
          activeDeliveryDays: 0,
          leaveDaysExcluded: 0,
          totalMilkLitresMl: 0,
          totalMilkAmountMinor: 0,
          totalMilkAmountFormatted: formatInrFromMinor(0),
          totalAddonOrdersCount: 0,
          totalAddonAmountMinor: 0,
          totalAddonAmountFormatted: formatInrFromMinor(0),
          totalAdjustmentsNetMinor: 0,
          totalAdjustmentsNetFormatted: formatInrFromMinor(0),
          grandTotalMinor: 0,
          grandTotalFormatted: formatInrFromMinor(0),
          grandNetTotalMinor: 0,
          grandNetTotalFormatted: formatInrFromMinor(0),
        },
        items: [],
        meta: {
          page: query.page,
          limit: query.limit,
          total: 0,
          totalPages: 0,
        },
      };
    }

    const customerIds = customers.map((c) => c.id);

    const [{ byCustomer }, addonAggs, adjustmentAggs] = await Promise.all([
      this.resolver.resolveForCustomersInDateRange(
        startDate,
        endDate,
        customers.map((c) => ({
          id: c.id,
          approvalStatus: c.approvalStatus,
          deletedAt: c.deletedAt,
          isUserActive: c.user.isActive,
        })),
      ),
      this.prisma.addonOrder.groupBy({
        by: ['customerId'],
        where: {
          customerId: { in: customerIds },
          status: { not: AddonOrderStatus.CANCELLED },
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _sum: { totalAmountMinor: true },
        _count: { id: true },
      }),
      this.prisma.ledgerEntry.groupBy({
        by: ['customerId', 'direction'],
        where: {
          customerId: { in: customerIds },
          entryType: {
            in: [
              LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT,
              LedgerEntryType.MANUAL_ADJUSTMENT_DEBIT,
            ],
          },
          createdAt: { gte: startUtc, lte: endUtc },
        },
        _sum: { amountMinor: true },
      }),
    ]);

    const addonMap = new Map<
      string,
      { count: number; amountMinor: number }
    >();
    for (const row of addonAggs) {
      addonMap.set(row.customerId, {
        count: row._count.id,
        amountMinor: row._sum.totalAmountMinor ?? 0,
      });
    }

    const adjMap = new Map<string, { creditsMinor: number; debitsMinor: number }>();
    for (const row of adjustmentAggs) {
      const current = adjMap.get(row.customerId) ?? { creditsMinor: 0, debitsMinor: 0 };
      const amt = row._sum.amountMinor ?? 0;
      if (row.direction === LedgerDirection.CREDIT) {
        current.creditsMinor += amt;
      } else {
        current.debitsMinor += amt;
      }
      adjMap.set(row.customerId, current);
    }

    let grandActiveDays = 0;
    let grandLeaveDays = 0;
    let grandMilkLitresMl = 0;
    let grandAddonCount = 0;
    const grandMilkAmounts: number[] = [];
    const grandAddonAmounts: number[] = [];
    const grandAdjustmentsNet: number[] = [];

    const rows = customers.map((c) => {
      const days = byCustomer.get(c.id) ?? [];
      let activeDeliveryDays = 0;
      let leaveDaysExcluded = 0;
      let totalMilkLitresMl = 0;
      const dayAmounts: number[] = [];

      for (const d of days) {
        if (d.onLeave) {
          leaveDaysExcluded += 1;
          continue;
        }
        if (d.isDeliverable) {
          activeDeliveryDays += 1;
        }
        totalMilkLitresMl += d.totalLitresMl;
        dayAmounts.push(d.estimatedAmountMinor);
      }

      const milkAmountMinor = sumMinor(dayAmounts);
      const addon = addonMap.get(c.id) ?? { count: 0, amountMinor: 0 };
      const adj = adjMap.get(c.id) ?? { creditsMinor: 0, debitsMinor: 0 };
      const adjustmentsNetMinor = adj.debitsMinor - adj.creditsMinor;
      const totalBilledMinor = sumMinor([milkAmountMinor, addon.amountMinor]);
      const netBilledMinor = totalBilledMinor + adjustmentsNetMinor;

      grandActiveDays += activeDeliveryDays;
      grandLeaveDays += leaveDaysExcluded;
      grandMilkLitresMl += totalMilkLitresMl;
      grandAddonCount += addon.count;
      grandMilkAmounts.push(milkAmountMinor);
      grandAddonAmounts.push(addon.amountMinor);
      grandAdjustmentsNet.push(adjustmentsNetMinor);

      return {
        customerId: c.id,
        fullName: c.user.fullName,
        phone: c.user.phone,
        approvalStatus: c.approvalStatus,
        approvalStatusLabel:
          APPROVAL_STATUS_LABELS[
            c.approvalStatus as keyof typeof APPROVAL_STATUS_LABELS
          ] ?? c.approvalStatus,
        activeDeliveryDays,
        leaveDaysExcluded,
        totalMilkLitresMl,
        milkAmountMinor,
        milkAmountFormatted: formatInrFromMinor(milkAmountMinor),
        addonOrdersCount: addon.count,
        addonAmountMinor: addon.amountMinor,
        addonAmountFormatted: formatInrFromMinor(addon.amountMinor),
        adjustmentCreditsMinor: adj.creditsMinor,
        adjustmentDebitsMinor: adj.debitsMinor,
        adjustmentsNetMinor,
        adjustmentsNetFormatted: formatInrFromMinor(adjustmentsNetMinor),
        totalBilledMinor,
        totalBilledFormatted: formatInrFromMinor(totalBilledMinor),
        netBilledMinor,
        netBilledFormatted: formatInrFromMinor(netBilledMinor),
        currentBalanceMinor: c.balanceMinor,
        currentBalanceFormatted: formatInrFromMinor(c.balanceMinor),
      };
    });

    const dir = query.sortOrder === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      if (query.sortBy === 'milkAmountMinor') {
        return (a.milkAmountMinor - b.milkAmountMinor) * dir;
      }
      if (query.sortBy === 'addonAmountMinor') {
        return (a.addonAmountMinor - b.addonAmountMinor) * dir;
      }
      if (query.sortBy === 'totalBilledMinor') {
        return (a.totalBilledMinor - b.totalBilledMinor) * dir;
      }
      if (query.sortBy === 'currentBalanceMinor') {
        return (a.currentBalanceMinor - b.currentBalanceMinor) * dir;
      }
      return a.fullName.localeCompare(b.fullName) * dir;
    });

    const total = rows.length;
    const skip = (query.page - 1) * query.limit;
    const pagedItems = rows.slice(skip, skip + query.limit);

    const totalMilkAmountMinor = sumMinor(grandMilkAmounts);
    const totalAddonAmountMinor = sumMinor(grandAddonAmounts);
    const totalAdjustmentsNetMinor = grandAdjustmentsNet.reduce((acc, v) => acc + v, 0);
    const grandTotalMinor = sumMinor([
      totalMilkAmountMinor,
      totalAddonAmountMinor,
    ]);
    const grandNetTotalMinor = grandTotalMinor + totalAdjustmentsNetMinor;

    return {
      fromDate: startDate,
      toDate: endDate,
      totals: {
        totalCustomers: total,
        activeDeliveryDays: grandActiveDays,
        leaveDaysExcluded: grandLeaveDays,
        totalMilkLitresMl: grandMilkLitresMl,
        totalMilkAmountMinor,
        totalMilkAmountFormatted: formatInrFromMinor(totalMilkAmountMinor),
        totalAddonOrdersCount: grandAddonCount,
        totalAddonAmountMinor,
        totalAddonAmountFormatted: formatInrFromMinor(totalAddonAmountMinor),
        totalAdjustmentsNetMinor,
        totalAdjustmentsNetFormatted: formatInrFromMinor(totalAdjustmentsNetMinor),
        grandTotalMinor,
        grandTotalFormatted: formatInrFromMinor(grandTotalMinor),
        grandNetTotalMinor,
        grandNetTotalFormatted: formatInrFromMinor(grandNetTotalMinor),
      },
      items: pagedItems,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getAccounts(query: ListFinanceAccountsDto) {
    const where: Prisma.CustomerProfileWhereInput = {
      deletedAt: null,
      user: {
        deletedAt: null,
        ...(query.search && query.search.trim().length > 0
          ? {
              OR: [
                {
                  fullName: {
                    contains: query.search.trim(),
                    mode: 'insensitive',
                  },
                },
                {
                  phone: {
                    contains: query.search.trim(),
                    mode: 'insensitive',
                  },
                },
              ],
            }
          : {}),
      },
      ...(query.approvalStatus ? { approvalStatus: query.approvalStatus } : {}),
      ...(query.balanceFilter === 'DUE'
        ? { balanceMinor: { lt: 0 } }
        : query.balanceFilter === 'CREDIT'
          ? { balanceMinor: { gt: 0 } }
          : query.balanceFilter === 'SETTLED'
            ? { balanceMinor: 0 }
            : {}),
    };

    let orderBy: Prisma.CustomerProfileOrderByWithRelationInput[];
    if (query.sortBy === 'balanceMinor') {
      orderBy = [{ balanceMinor: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'fullName') {
      orderBy = [{ user: { fullName: query.sortOrder } }, { id: 'asc' }];
    } else {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.customerProfile.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        select: {
          id: true,
          userId: true,
          approvalStatus: true,
          balanceMinor: true,
          createdAt: true,
          user: {
            select: {
              fullName: true,
              phone: true,
              isActive: true,
            },
          },
        },
      }),
      this.prisma.customerProfile.count({ where }),
    ]);

    const pageIds = rows.map((r) => r.id);
    const ledgerStats =
      pageIds.length > 0
        ? await this.prisma.ledgerEntry.groupBy({
            by: ['customerId', 'direction'],
            where: { customerId: { in: pageIds } },
            _sum: { amountMinor: true },
            _max: { createdAt: true },
          })
        : [];

    const statsMap = new Map<
      string,
      {
        creditsMinor: number;
        debitsMinor: number;
        lastLedgerEntryAt: Date | null;
      }
    >();

    for (const s of ledgerStats) {
      const current = statsMap.get(s.customerId) ?? {
        creditsMinor: 0,
        debitsMinor: 0,
        lastLedgerEntryAt: null,
      };
      const amt = s._sum.amountMinor ?? 0;
      if (s.direction === LedgerDirection.CREDIT) {
        current.creditsMinor += amt;
      } else {
        current.debitsMinor += amt;
      }
      if (
        s._max.createdAt &&
        (!current.lastLedgerEntryAt ||
          s._max.createdAt > current.lastLedgerEntryAt)
      ) {
        current.lastLedgerEntryAt = s._max.createdAt;
      }
      statsMap.set(s.customerId, current);
    }

    const items = rows.map((r) => {
      const summary = this.buildBalanceSummary(r.balanceMinor);
      const stat = statsMap.get(r.id) ?? {
        creditsMinor: 0,
        debitsMinor: 0,
        lastLedgerEntryAt: null,
      };
      return {
        customerId: r.id,
        userId: r.userId,
        fullName: r.user.fullName,
        phone: r.user.phone,
        isActive: r.user.isActive,
        approvalStatus: r.approvalStatus,
        approvalStatusLabel:
          APPROVAL_STATUS_LABELS[
            r.approvalStatus as keyof typeof APPROVAL_STATUS_LABELS
          ] ?? r.approvalStatus,
        ...summary,
        totalCreditsMinor: stat.creditsMinor,
        totalCreditsFormatted: formatInrFromMinor(stat.creditsMinor),
        totalDebitsMinor: stat.debitsMinor,
        totalDebitsFormatted: formatInrFromMinor(stat.debitsMinor),
        lastLedgerEntryAt: stat.lastLedgerEntryAt,
      };
    });

    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  private formatLedgerRow(row: {
    id: string;
    customerId: string;
    entryType: string;
    direction: string;
    amountMinor: number;
    balanceAfterMinor: number;
    description: string;
    referenceDate: Date | null;
    p2pPaymentId: string | null;
    addonOrderId: string | null;
    dailyDeliveryRecordId: string | null;
    createdByUserId: string;
    createdAt: Date;
    customer: {
      id: string;
      user: { fullName: string; phone: string };
    };
    createdByUser: {
      id: string;
      fullName: string;
      role: string;
    };
  }) {
    return {
      id: row.id,
      customerId: row.customerId,
      customerName: row.customer.user.fullName,
      customerPhone: row.customer.user.phone,
      entryType: row.entryType,
      entryTypeLabel:
        LEDGER_TYPE_LABELS[row.entryType as keyof typeof LEDGER_TYPE_LABELS] ??
        row.entryType,
      direction: row.direction,
      amountMinor: row.amountMinor,
      amountFormatted: formatInrFromMinor(row.amountMinor),
      balanceAfterMinor: row.balanceAfterMinor,
      balanceAfterFormatted: formatInrFromMinor(row.balanceAfterMinor),
      description: row.description,
      referenceDate: row.referenceDate
        ? dbDateToIstString(row.referenceDate)
        : null,
      p2pPaymentId: row.p2pPaymentId,
      addonOrderId: row.addonOrderId,
      dailyDeliveryRecordId: row.dailyDeliveryRecordId,
      createdByUserId: row.createdByUserId,
      createdByUser: row.createdByUser,
      createdAt: row.createdAt,
    };
  }

  async getLedger(query: ListLedgerDto) {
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

    const where: Prisma.LedgerEntryWhereInput = {
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.entryType ? { entryType: query.entryType } : {}),
      ...(query.direction ? { direction: query.direction } : {}),
    };

    if (query.fromDate || query.toDate) {
      where.createdAt = {
        ...(query.fromDate ? { gte: istDateStartUtc(query.fromDate) } : {}),
        ...(query.toDate ? { lte: istDateEndUtc(query.toDate) } : {}),
      };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { description: { contains: q, mode: 'insensitive' } },
        { customer: { user: { fullName: { contains: q, mode: 'insensitive' } } } },
        { customer: { user: { phone: { contains: q, mode: 'insensitive' } } } },
      ];
    }

    const orderBy: Prisma.LedgerEntryOrderByWithRelationInput[] =
      query.sortBy === 'amountMinor'
        ? [{ amountMinor: query.sortOrder }, { id: 'desc' }]
        : [{ createdAt: query.sortOrder }, { id: 'desc' }];

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          customer: {
            select: {
              id: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          createdByUser: {
            select: { id: true, fullName: true, role: true },
          },
        },
      }),
      this.prisma.ledgerEntry.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.formatLedgerRow(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getMyLedger(query: PaginationQueryDto, user: AuthenticatedUser) {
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
      select: { id: true, balanceMinor: true },
    });

    if (!customer) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const where: Prisma.LedgerEntryWhereInput = {
      customerId: customer.id,
    };

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.ledgerEntry.findMany({
        where,
        orderBy: [{ createdAt: query.sortOrder }, { id: 'desc' }],
        skip,
        take: query.limit,
        include: {
          customer: {
            select: {
              id: true,
              user: { select: { fullName: true, phone: true } },
            },
          },
          createdByUser: {
            select: { id: true, fullName: true, role: true },
          },
        },
      }),
      this.prisma.ledgerEntry.count({ where }),
    ]);

    return {
      balanceSummary: this.buildBalanceSummary(customer.balanceMinor),
      items: rows.map((row) => this.formatLedgerRow(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async createBillingAdjustment(
    dto: CreateBillingAdjustmentDto,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    if ((dto.mode === 'CREDIT' || dto.mode === 'DEBIT') && dto.amountMinor < 1) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Adjustment amount must be greater than zero.',
        userMessage: 'Please enter an adjustment amount greater than zero.',
      });
    }

    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide a reason (at least 3 characters).',
        userMessage: 'Please provide a short reason (at least 3 characters).',
      });
    }

    const refDateYmd = dto.referenceDate ?? getTodayIst();
    const refDateDb = istDateToDbDate(refDateYmd);
    const rawIdem = req.header('idempotency-key')?.trim();
    const idempotencyKey =
      rawIdem && rawIdem.length >= 6 && rawIdem.length <= 128 ? rawIdem : null;

    return this.prisma.runInTransaction(async (tx) => {
      if (idempotencyKey) {
        const existing = await tx.ledgerEntry.findUnique({
          where: { idempotencyKey },
        });
        if (existing) {
          if (existing.customerId !== dto.customerId) {
            throw new ConflictException({
              code: 'DUPLICATE_REQUEST_CONFLICT',
              message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            });
          }
          const isCredit = existing.direction === LedgerDirection.CREDIT;
          const deltaMinor = isCredit ? existing.amountMinor : -existing.amountMinor;
          const prevBal = existing.balanceAfterMinor - deltaMinor;
          return {
            ledgerEntryId: existing.id,
            customerId: existing.customerId,
            previousBalanceMinor: prevBal,
            previousBalanceFormatted: formatInrFromMinor(prevBal),
            newBalanceMinor: existing.balanceAfterMinor,
            newBalanceFormatted: formatInrFromMinor(existing.balanceAfterMinor),
            deltaMinor,
            deltaFormatted: formatInrFromMinor(existing.amountMinor),
            direction: existing.direction,
            entryType: existing.entryType,
            referenceDate: existing.referenceDate
              ? dbDateToIstString(existing.referenceDate)
              : refDateYmd,
            message: isCredit
              ? `Credited ${formatInrFromMinor(existing.amountMinor)} to customer account.`
              : `Added ${formatInrFromMinor(existing.amountMinor)} billing charge to customer account.`,
          };
        }
      }

      const [locked] = await tx.$queryRaw<
        Array<{ id: string; balance_minor: number }>
      >`SELECT id, balance_minor FROM customer_profiles WHERE id = ${dto.customerId} AND deleted_at IS NULL FOR UPDATE`;

      if (!locked) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: 'Customer account was not found.',
        });
      }

      const previousBalanceMinor = locked.balance_minor;
      let deltaMinor = 0;

      if (dto.mode === 'CREDIT') {
        deltaMinor = dto.amountMinor;
      } else if (dto.mode === 'DEBIT') {
        deltaMinor = -dto.amountMinor;
      } else {
        deltaMinor = dto.amountMinor - previousBalanceMinor;
      }

      if (deltaMinor === 0) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'No balance change needed.',
          userMessage: "The customer's balance is already set to that exact amount.",
        });
      }

      const nextBalanceMinor = previousBalanceMinor + deltaMinor;
      const isCredit = deltaMinor > 0;
      const absDeltaMinor = Math.abs(deltaMinor);
      const direction = isCredit ? LedgerDirection.CREDIT : LedgerDirection.DEBIT;
      const entryType = isCredit
        ? LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT
        : LedgerEntryType.MANUAL_ADJUSTMENT_DEBIT;

      await tx.customerProfile.update({
        where: { id: locked.id },
        data: { balanceMinor: nextBalanceMinor },
      });

      const ledgerEntry = await tx.ledgerEntry.create({
        data: {
          customerId: locked.id,
          entryType,
          direction,
          amountMinor: absDeltaMinor,
          balanceAfterMinor: nextBalanceMinor,
          description: reason,
          referenceDate: refDateDb,
          createdByUserId: actor.userId,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'BILLING_ADJUSTMENT_CREATED',
          entityType: 'CustomerProfile',
          entityId: locked.id,
          before: { balanceMinor: previousBalanceMinor },
          after: {
            balanceMinor: nextBalanceMinor,
            deltaMinor,
            mode: dto.mode,
            entryType,
            ledgerEntryId: ledgerEntry.id,
            referenceDate: refDateYmd,
          },
          reason,
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        ledgerEntryId: ledgerEntry.id,
        customerId: locked.id,
        previousBalanceMinor,
        previousBalanceFormatted: formatInrFromMinor(previousBalanceMinor),
        newBalanceMinor: nextBalanceMinor,
        newBalanceFormatted: formatInrFromMinor(nextBalanceMinor),
        deltaMinor,
        deltaFormatted: formatInrFromMinor(absDeltaMinor),
        direction,
        entryType,
        referenceDate: refDateYmd,
        message: isCredit
          ? `Credited ${formatInrFromMinor(absDeltaMinor)} to customer account.`
          : `Added ${formatInrFromMinor(absDeltaMinor)} billing charge to customer account.`,
      };
    });
  }
}
