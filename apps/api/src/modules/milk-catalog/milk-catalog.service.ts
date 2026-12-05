import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import {
  compareIstDates,
  dbDateToIstString,
  formatInrFromMinor,
  formatIstDate,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import { resolveUnitPriceForDate } from '../calendar/effective-milk.resolver';
import type { CreateMilkPouchDto } from './dto/create-milk-pouch.dto';
import type { ListMilkPouchesDto } from './dto/list-milk-pouches.dto';
import type { UpdateMilkPouchDto } from './dto/update-milk-pouch.dto';

const PRICE_HISTORY_SELECT = {
  select: {
    effectiveFromDate: true,
    priceMinor: true,
  },
  orderBy: {
    effectiveFromDate: 'asc' as const,
  },
};

@Injectable()
export class MilkCatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toDto(pouch: {
    id: string;
    name: string;
    volumeMl: number;
    priceMinor: number;
    description: string | null;
    imageUrl?: string | null;
    isActive: boolean;
    sortOrder: number;
    deletedAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
    priceHistory?: ReadonlyArray<{
      effectiveFromDate: Date;
      priceMinor: number;
    }>;
  }) {
    const formattedHistory = (pouch.priceHistory ?? []).map((h) => ({
      effectiveFromDate: dbDateToIstString(h.effectiveFromDate),
      priceMinor: h.priceMinor,
      priceFormatted: formatInrFromMinor(h.priceMinor),
    }));

    const activePriceMinor =
      formattedHistory.length > 0
        ? resolveUnitPriceForDate(
            {
              id: pouch.id,
              name: pouch.name,
              volumeMl: pouch.volumeMl,
              priceMinor: pouch.priceMinor,
              isActive: pouch.isActive,
              sortOrder: pouch.sortOrder,
              deletedAt: pouch.deletedAt ?? null,
              priceHistory: formattedHistory.map((h) => ({
                effectiveFromDate: h.effectiveFromDate,
                priceMinor: h.priceMinor,
              })),
            },
            getTodayIst(),
          )
        : pouch.priceMinor;

    return {
      id: pouch.id,
      name: pouch.name,
      volumeMl: pouch.volumeMl,
      priceMinor: activePriceMinor,
      priceFormatted: formatInrFromMinor(activePriceMinor),
      priceHistory: formattedHistory,
      description: pouch.description,
      imageUrl: pouch.imageUrl ?? null,
      isActive: pouch.isActive,
      sortOrder: pouch.sortOrder,
      createdAt: pouch.createdAt,
      updatedAt: pouch.updatedAt,
    };
  }

  private async ensureUniqueName(
    client: Prisma.TransactionClient | PrismaService,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await client.milkPouch.findFirst({
      where: {
        deletedAt: null,
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: { id: true },
    });
    if (clash) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That milk pouch name is already in use.',
        userMessage: 'That milk pouch name is already in use.',
      });
    }
  }

  async list(query: ListMilkPouchesDto, user: AuthenticatedUser) {
    const isRestrictedViewer =
      user.role === UserRole.CONSUMER || user.role === UserRole.DELIVERY_BOY;

    const where: Prisma.MilkPouchWhereInput = {
      deletedAt: null,
    };

    if (isRestrictedViewer || query.activeOnly === 'true') {
      where.isActive = true;
    }

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.MilkPouchOrderByWithRelationInput[];
    if (query.sortBy === 'name') {
      orderBy = [{ name: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'volumeMl') {
      orderBy = [{ volumeMl: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'priceMinor') {
      orderBy = [{ priceMinor: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'createdAt') {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'sortOrder') {
      orderBy = [{ sortOrder: query.sortOrder }, { volumeMl: 'asc' }, { id: 'asc' }];
    } else {
      orderBy = [{ sortOrder: 'asc' }, { volumeMl: 'asc' }, { id: 'asc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.milkPouch.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: {
          priceHistory: PRICE_HISTORY_SELECT,
        },
      }),
      this.prisma.milkPouch.count({ where }),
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

  async getById(id: string, user: AuthenticatedUser) {
    const isRestrictedViewer =
      user.role === UserRole.CONSUMER || user.role === UserRole.DELIVERY_BOY;

    const pouch = await this.prisma.milkPouch.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isRestrictedViewer ? { isActive: true } : {}),
      },
      include: {
        priceHistory: PRICE_HISTORY_SELECT,
      },
    });

    if (!pouch) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(pouch);
  }

  async create(dto: CreateMilkPouchDto, req: RequestWithContext) {
    const name = dto.name.trim();
    if (name.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a milk pouch name with at least 2 characters.',
        userMessage:
          'Please enter a milk pouch name with at least 2 characters.',
      });
    }

    const initialEffectiveDate = dto.effectiveFromDate ?? getTodayIst();

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniqueName(tx, name);

      const pouch = await tx.milkPouch.create({
        data: {
          name,
          volumeMl: dto.volumeMl,
          priceMinor: dto.priceMinor,
          description: dto.description?.trim() || null,
          imageUrl: dto.imageUrl?.trim() || null,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
      });

      await tx.milkPouchPriceHistory.create({
        data: {
          milkPouchId: pouch.id,
          effectiveFromDate: istDateToDbDate(initialEffectiveDate),
          priceMinor: pouch.priceMinor,
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'MILK_POUCH_CREATED',
          entityType: 'MilkPouch',
          entityId: pouch.id,
          after: {
            id: pouch.id,
            name: pouch.name,
            volumeMl: pouch.volumeMl,
            priceMinor: pouch.priceMinor,
            effectiveFromDate: initialEffectiveDate,
            isActive: pouch.isActive,
            sortOrder: pouch.sortOrder,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return pouch;
    });

    return this.toDto(created);
  }

  async update(id: string, dto: UpdateMilkPouchDto, req: RequestWithContext) {
    const existing = await this.prisma.milkPouch.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextName = dto.name !== undefined ? dto.name.trim() : undefined;
    if (nextName !== undefined && nextName.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a milk pouch name with at least 2 characters.',
        userMessage:
          'Please enter a milk pouch name with at least 2 characters.',
      });
    }

    if (dto.effectiveFromDate !== undefined && dto.priceMinor === undefined) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter the new price along with the effective date.',
        userMessage: 'Please enter the new price along with the effective date.',
      });
    }

    const shouldRecordPriceHistory =
      dto.priceMinor !== undefined &&
      (dto.priceMinor !== existing.priceMinor ||
        dto.effectiveFromDate !== undefined);
    const effectiveDateYmd = dto.effectiveFromDate ?? getTodayIst();

    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (nextName !== undefined) {
        await this.ensureUniqueName(tx, nextName, existing.id);
      }

      if (shouldRecordPriceHistory && dto.priceMinor !== undefined) {
        const existingHistoryCount = await tx.milkPouchPriceHistory.count({
          where: { milkPouchId: existing.id },
        });
        if (existingHistoryCount === 0) {
          const createdIst = formatIstDate(existing.createdAt);
          const baselineDate =
            compareIstDates(createdIst, effectiveDateYmd) < 0
              ? createdIst
              : '2026-01-01';
          if (baselineDate !== effectiveDateYmd) {
            await tx.milkPouchPriceHistory.create({
              data: {
                milkPouchId: existing.id,
                effectiveFromDate: istDateToDbDate(baselineDate),
                priceMinor: existing.priceMinor,
              },
            });
          }
        }

        const effectiveDbDate = istDateToDbDate(effectiveDateYmd);
        await tx.milkPouchPriceHistory.upsert({
          where: {
            milkPouchId_effectiveFromDate: {
              milkPouchId: existing.id,
              effectiveFromDate: effectiveDbDate,
            },
          },
          update: { priceMinor: dto.priceMinor },
          create: {
            milkPouchId: existing.id,
            effectiveFromDate: effectiveDbDate,
            priceMinor: dto.priceMinor,
          },
        });
      }

      const historyRows = await tx.milkPouchPriceHistory.findMany({
        where: { milkPouchId: existing.id },
        select: { effectiveFromDate: true, priceMinor: true },
        orderBy: { effectiveFromDate: 'asc' },
      });

      const activePriceMinor =
        historyRows.length > 0
          ? resolveUnitPriceForDate(
              {
                id: existing.id,
                name: nextName ?? existing.name,
                volumeMl: dto.volumeMl ?? existing.volumeMl,
                priceMinor: existing.priceMinor,
                isActive: dto.isActive ?? existing.isActive,
                sortOrder: dto.sortOrder ?? existing.sortOrder,
                deletedAt: existing.deletedAt,
                priceHistory: historyRows.map((h) => ({
                  effectiveFromDate: dbDateToIstString(h.effectiveFromDate),
                  priceMinor: h.priceMinor,
                })),
              },
              getTodayIst(),
            )
          : (dto.priceMinor ?? existing.priceMinor);

      const pouch = await tx.milkPouch.update({
        where: { id: existing.id },
        data: {
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(dto.volumeMl !== undefined ? { volumeMl: dto.volumeMl } : {}),
          ...(shouldRecordPriceHistory || historyRows.length > 0
            ? { priceMinor: activePriceMinor }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.imageUrl !== undefined
            ? { imageUrl: dto.imageUrl?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
        },
        include: {
          priceHistory: PRICE_HISTORY_SELECT,
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'MILK_POUCH_UPDATED',
          entityType: 'MilkPouch',
          entityId: existing.id,
          before: {
            name: existing.name,
            volumeMl: existing.volumeMl,
            priceMinor: existing.priceMinor,
            isActive: existing.isActive,
            sortOrder: existing.sortOrder,
          },
          after: {
            name: pouch.name,
            volumeMl: pouch.volumeMl,
            priceMinor: pouch.priceMinor,
            ...(shouldRecordPriceHistory
              ? {
                  effectiveFromDate: effectiveDateYmd,
                  scheduledPriceMinor: dto.priceMinor,
                }
              : {}),
            isActive: pouch.isActive,
            sortOrder: pouch.sortOrder,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return pouch;
    });

    return this.toDto(updated);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.milkPouch.findFirst({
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
      await tx.milkPouch.update({
        where: { id: existing.id },
        data: {
          isActive: false,
          deletedAt: new Date(),
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'MILK_POUCH_DELETED',
          entityType: 'MilkPouch',
          entityId: existing.id,
          before: {
            name: existing.name,
            volumeMl: existing.volumeMl,
            priceMinor: existing.priceMinor,
            isActive: existing.isActive,
          },
          after: {
            isActive: false,
            deleted: true,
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
      isActive: false,
      message: 'Milk pouch removed.',
    };
  }
}
