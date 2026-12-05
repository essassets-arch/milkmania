import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CustomerApprovalStatus, DeliveryStatus, Prisma } from '@prisma/client';
import {
  compareIstDates,
  dbDateToIstString,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
  sumMinor,
} from '@milkmania/shared';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';
import type { CreateSupplyDto } from './dto/create-supply.dto';
import type { ListSupplyDto } from './dto/list-supply.dto';
import type { UpdateSupplyDto } from './dto/update-supply.dto';

@Injectable()
export class SupplyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly resolver: EffectiveMilkResolver,
  ) {}

  private toDto(row: {
    id: string;
    supplyDate: Date;
    supplierName: string;
    volumeMl: number;
    fatPercent: Prisma.Decimal | null;
    costMinor: number;
    notes: string | null;
    recordedByUserId: string;
    createdAt: Date;
    updatedAt: Date;
    recordedByUser?: {
      id: string;
      fullName: string;
    };
  }) {
    return {
      id: row.id,
      supplyDate: dbDateToIstString(row.supplyDate),
      supplierName: row.supplierName,
      volumeMl: row.volumeMl,
      fatPercent: row.fatPercent !== null ? Number(row.fatPercent) : null,
      costMinor: row.costMinor,
      costFormatted: formatInrFromMinor(row.costMinor),
      notes: row.notes,
      recordedByUserId: row.recordedByUserId,
      recordedByUser: row.recordedByUser ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async list(query: ListSupplyDto) {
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

    const where: Prisma.IncomingMilkSupplyWhereInput = {
      deletedAt: null,
    };

    if (query.fromDate || query.toDate) {
      where.supplyDate = {
        ...(query.fromDate ? { gte: istDateToDbDate(query.fromDate) } : {}),
        ...(query.toDate ? { lte: istDateToDbDate(query.toDate) } : {}),
      };
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { supplierName: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.IncomingMilkSupplyOrderByWithRelationInput[];
    if (query.sortBy === 'volumeMl') {
      orderBy = [{ volumeMl: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'costMinor') {
      orderBy = [{ costMinor: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'createdAt') {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    } else {
      orderBy = [{ supplyDate: query.sortOrder }, { createdAt: 'desc' }, { id: 'desc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.incomingMilkSupply.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          recordedByUser: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.incomingMilkSupply.count({ where }),
    ]);

    return {
      items: rows.map((row) => this.toDto(row)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / query.limit),
      },
    };
  }

  async getById(id: string) {
    const row = await this.prisma.incomingMilkSupply.findFirst({
      where: { id, deletedAt: null },
      include: {
        recordedByUser: { select: { id: true, fullName: true } },
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(row);
  }

  async create(dto: CreateSupplyDto, req: RequestWithContext) {
    const supplierName = dto.supplierName.trim();
    if (supplierName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a supplier name with at least 2 characters.',
        userMessage: 'Please enter a supplier name with at least 2 characters.',
      });
    }

    const supplyDbDate = istDateToDbDate(dto.supplyDate);
    const fatDecimal =
      dto.fatPercent !== undefined && dto.fatPercent !== null
        ? new Prisma.Decimal(dto.fatPercent.toFixed(2))
        : null;
    const notes = dto.notes?.trim() || null;

    const created = await this.prisma.runInTransaction(async (tx) => {
      const supply = await tx.incomingMilkSupply.create({
        data: {
          supplyDate: supplyDbDate,
          supplierName,
          volumeMl: dto.volumeMl,
          fatPercent: fatDecimal,
          costMinor: dto.costMinor,
          notes,
          recordedByUserId: req.user!.userId,
        },
        include: {
          recordedByUser: { select: { id: true, fullName: true } },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'SUPPLY_CREATED',
          entityType: 'IncomingMilkSupply',
          entityId: supply.id,
          after: {
            supplyDate: dto.supplyDate,
            supplierName: supply.supplierName,
            volumeMl: supply.volumeMl,
            fatPercent:
              supply.fatPercent !== null ? Number(supply.fatPercent) : null,
            costMinor: supply.costMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return supply;
    });

    return this.toDto(created);
  }

  async update(id: string, dto: UpdateSupplyDto, req: RequestWithContext) {
    const existing = await this.prisma.incomingMilkSupply.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextSupplierName =
      dto.supplierName !== undefined ? dto.supplierName.trim() : undefined;
    if (nextSupplierName !== undefined && nextSupplierName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a supplier name with at least 2 characters.',
        userMessage: 'Please enter a supplier name with at least 2 characters.',
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const supply = await tx.incomingMilkSupply.update({
        where: { id: existing.id },
        data: {
          ...(dto.supplyDate !== undefined
            ? { supplyDate: istDateToDbDate(dto.supplyDate) }
            : {}),
          ...(nextSupplierName !== undefined
            ? { supplierName: nextSupplierName }
            : {}),
          ...(dto.volumeMl !== undefined ? { volumeMl: dto.volumeMl } : {}),
          ...(dto.fatPercent !== undefined
            ? {
                fatPercent:
                  dto.fatPercent === null
                    ? null
                    : new Prisma.Decimal(dto.fatPercent.toFixed(2)),
              }
            : {}),
          ...(dto.costMinor !== undefined ? { costMinor: dto.costMinor } : {}),
          ...(dto.notes !== undefined
            ? { notes: dto.notes?.trim() || null }
            : {}),
        },
        include: {
          recordedByUser: { select: { id: true, fullName: true } },
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'SUPPLY_UPDATED',
          entityType: 'IncomingMilkSupply',
          entityId: existing.id,
          before: {
            supplyDate: dbDateToIstString(existing.supplyDate),
            supplierName: existing.supplierName,
            volumeMl: existing.volumeMl,
            fatPercent:
              existing.fatPercent !== null ? Number(existing.fatPercent) : null,
            costMinor: existing.costMinor,
          },
          after: {
            supplyDate: dbDateToIstString(supply.supplyDate),
            supplierName: supply.supplierName,
            volumeMl: supply.volumeMl,
            fatPercent:
              supply.fatPercent !== null ? Number(supply.fatPercent) : null,
            costMinor: supply.costMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return supply;
    });

    return this.toDto(updated);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.incomingMilkSupply.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    await this.prisma.runInTransaction(async (tx) => {
      await tx.incomingMilkSupply.update({
        where: { id: existing.id },
        data: { deletedAt: new Date() },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'SUPPLY_DELETED',
          entityType: 'IncomingMilkSupply',
          entityId: existing.id,
          before: {
            supplyDate: dbDateToIstString(existing.supplyDate),
            supplierName: existing.supplierName,
            volumeMl: existing.volumeMl,
            costMinor: existing.costMinor,
          },
          after: { deleted: true },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
    });

    return {
      id: existing.id,
      deleted: true,
      message: 'Milk supply record removed.',
    };
  }

  async getReconciliation(dateYmd?: string) {
    const targetDate = dateYmd ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    const [supplies, approvedCustomers, deliveredRecords] = await Promise.all([
      this.prisma.incomingMilkSupply.findMany({
        where: {
          supplyDate: dbDate,
          deletedAt: null,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        include: {
          recordedByUser: { select: { id: true, fullName: true } },
        },
      }),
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
      this.prisma.dailyDeliveryRecord.findMany({
        where: {
          deliveryDate: dbDate,
          status: DeliveryStatus.DELIVERED,
        },
        select: {
          customerId: true,
          quantity: true,
        },
      }),
    ]);

    const resolvedMap = await this.resolver.resolveForCustomersOnDate(
      targetDate,
      approvedCustomers,
    );

    const demandByPouchMap = new Map<
      string,
      {
        milkPouchId: string;
        name: string;
        volumeMl: number;
        totalQuantity: number;
        totalVolumeMl: number;
      }
    >();

    let scheduledDemandMl = 0;
    let activeCustomerCount = 0;
    let onLeaveCustomerCount = 0;
    const customerAmounts: number[] = [];

    for (const customer of approvedCustomers) {
      const resolved = resolvedMap.get(customer.id);
      if (!resolved) continue;

      if (resolved.onLeave) {
        onLeaveCustomerCount += 1;
        continue;
      }

      if (resolved.isDeliverable) {
        activeCustomerCount += 1;
      }

      scheduledDemandMl += resolved.totalLitresMl;
      customerAmounts.push(resolved.estimatedAmountMinor);

      for (const item of resolved.items) {
        const existing = demandByPouchMap.get(item.milkPouchId);
        if (existing) {
          existing.totalQuantity += item.quantity;
          existing.totalVolumeMl += item.totalVolumeMl;
        } else {
          demandByPouchMap.set(item.milkPouchId, {
            milkPouchId: item.milkPouchId,
            name: item.pouchName,
            volumeMl: item.volumeMl,
            totalQuantity: item.quantity,
            totalVolumeMl: item.totalVolumeMl,
          });
        }
      }
    }

    const totalSupplyVolumeMl = supplies.reduce(
      (acc, s) => acc + s.volumeMl,
      0,
    );
    const totalSupplyCostMinor = sumMinor(supplies.map((s) => s.costMinor));
    const estimatedRevenueMinor = sumMinor(customerAmounts);
    const varianceMl = totalSupplyVolumeMl - scheduledDemandMl;

    const demandByPouch = Array.from(demandByPouchMap.values()).sort((a, b) => {
      if (a.volumeMl !== b.volumeMl) return a.volumeMl - b.volumeMl;
      return a.name.localeCompare(b.name);
    });
    const totalScheduledPouches = demandByPouch.reduce(
      (acc, p) => acc + p.totalQuantity,
      0,
    );
    const deliveredCustomerIds = new Set(deliveredRecords.map((r) => r.customerId));
    const deliveredCustomerCount = deliveredCustomerIds.size;
    const deliveredPouchesCount = deliveredRecords.reduce(
      (acc, r) => acc + r.quantity,
      0,
    );

    return {
      date: targetDate,
      totalSupplyVolumeMl,
      totalLitresMl: totalSupplyVolumeMl,
      scheduledDemandMl,
      totalDemandLitresMl: scheduledDemandMl,
      varianceMl,
      costMinor: totalSupplyCostMinor,
      totalSupplyCostMinor,
      costFormatted: formatInrFromMinor(totalSupplyCostMinor),
      estimatedRevenueMinor,
      estimatedRevenueFormatted: formatInrFromMinor(estimatedRevenueMinor),
      supplyEntryCount: supplies.length,
      activeCustomerCount,
      onLeaveCustomerCount,
      deliveredCustomerCount,
      deliveredPouchesCount,
      totalScheduledPouches,
      demandByPouch,
      supplies: supplies.map((s) => this.toDto(s)),
    };
  }
}
