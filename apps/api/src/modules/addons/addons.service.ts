import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { formatInrFromMinor, getPlainErrorMessage } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import type {
  CreateAddonDto,
  ListAddonsDto,
  UpdateAddonDto,
} from './dto/addons.dto';

@Injectable()
export class AddonsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toDto(row: {
    id: string;
    name: string;
    sku?: string | null;
    barcode?: string | null;
    category?: string;
    unitLabel: string;
    description: string | null;
    nutritionInfo?: string | null;
    shelfLifeDays?: number | null;
    isSubscriptionEligible?: boolean;
    homeSection?: string;
    mrpMinor?: number;
    costPriceMinor?: number;
    priceMinor: number;
    stockQty: number;
    allowCod?: boolean;
    allowPartialCod?: boolean;
    partialCodBps?: number;
    minOrderQty?: number;
    minOrderAmountMinor?: number;
    imageUrl: string | null;
    isActive: boolean;
    sortOrder: number;
    createdAt: Date;
    updatedAt: Date;
  }) {
    return {
      id: row.id,
      name: row.name,
      sku: row.sku ?? null,
      barcode: row.barcode ?? null,
      category: row.category ?? 'DAIRY',
      unitLabel: row.unitLabel,
      description: row.description,
      nutritionInfo: row.nutritionInfo ?? null,
      shelfLifeDays: row.shelfLifeDays ?? null,
      isSubscriptionEligible: row.isSubscriptionEligible ?? false,
      homeSection: row.homeSection ?? 'NONE',
      mrpMinor: row.mrpMinor ?? 0,
      costPriceMinor: row.costPriceMinor ?? 0,
      priceMinor: row.priceMinor,
      priceFormatted: formatInrFromMinor(row.priceMinor),
      stockQty: row.stockQty,
      allowCod: row.allowCod ?? true,
      allowPartialCod: row.allowPartialCod ?? false,
      partialCodBps: row.partialCodBps ?? 2000,
      minOrderQty: row.minOrderQty ?? 1,
      minOrderAmountMinor: row.minOrderAmountMinor ?? 0,
      imageUrl: row.imageUrl,
      isActive: row.isActive,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async ensureUniqueName(
    client: Prisma.TransactionClient | PrismaService,
    name: string,
    excludeId?: string,
  ): Promise<void> {
    const clash = await client.addonProduct.findFirst({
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
        message: 'That product name is already in use.',
        userMessage: 'That product name is already in use.',
      });
    }
  }

  async list(query: ListAddonsDto, user: AuthenticatedUser) {
    const isRestrictedViewer =
      user.role === UserRole.CONSUMER || user.role === UserRole.DELIVERY_BOY;

    const where: Prisma.AddonProductWhereInput = {
      deletedAt: null,
      ...(isRestrictedViewer || query.activeOnly === 'true'
        ? { isActive: true }
        : {}),
    };

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { name: { contains: q, mode: 'insensitive' } },
        { unitLabel: { contains: q, mode: 'insensitive' } },
        { description: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.AddonProductOrderByWithRelationInput[];
    if (query.sortBy === 'name') {
      orderBy = [{ name: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'priceMinor') {
      orderBy = [{ priceMinor: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'stockQty') {
      orderBy = [{ stockQty: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'createdAt') {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'sortOrder') {
      orderBy = [{ sortOrder: query.sortOrder }, { name: 'asc' }, { id: 'asc' }];
    } else {
      orderBy = [{ sortOrder: 'asc' }, { name: 'asc' }, { id: 'asc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.addonProduct.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
      }),
      this.prisma.addonProduct.count({ where }),
    ]);

    return {
      items: rows.map((r) => this.toDto(r)),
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

    const product = await this.prisma.addonProduct.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isRestrictedViewer ? { isActive: true } : {}),
      },
    });

    if (!product) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(product);
  }

  async create(dto: CreateAddonDto, req: RequestWithContext) {
    const name = dto.name.trim();
    const unitLabel = dto.unitLabel.trim();
    if (name.length < 2 || unitLabel.length < 1) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }

    const mrpMinor = dto.mrpMinor ?? 0;
    if (mrpMinor > 0 && dto.priceMinor > mrpMinor) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Selling price cannot be higher than MRP.',
        userMessage: 'Selling price cannot be higher than MRP.',
      });
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      await this.ensureUniqueName(tx, name);

      const product = await tx.addonProduct.create({
        data: {
          name,
          sku: dto.sku?.trim() || null,
          barcode: dto.barcode?.trim() || null,
          category: dto.category ?? 'DAIRY',
          unitLabel,
          description: dto.description?.trim() || null,
          nutritionInfo: dto.nutritionInfo?.trim() || null,
          shelfLifeDays: dto.shelfLifeDays ?? null,
          isSubscriptionEligible: dto.isSubscriptionEligible ?? false,
          homeSection: dto.homeSection ?? 'NONE',
          mrpMinor,
          costPriceMinor: dto.costPriceMinor ?? 0,
          priceMinor: dto.priceMinor,
          stockQty: dto.stockQty ?? 0,
          allowCod: dto.allowCod ?? true,
          allowPartialCod: dto.allowPartialCod ?? false,
          partialCodBps: dto.partialCodBps ?? 2000,
          minOrderQty: dto.minOrderQty ?? 1,
          minOrderAmountMinor: dto.minOrderAmountMinor ?? 0,
          imageUrl: dto.imageUrl?.trim() || null,
          isActive: dto.isActive ?? true,
          sortOrder: dto.sortOrder ?? 0,
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'ADDON_PRODUCT_CREATED',
          entityType: 'AddonProduct',
          entityId: product.id,
          after: {
            id: product.id,
            name: product.name,
            unitLabel: product.unitLabel,
            priceMinor: product.priceMinor,
            stockQty: product.stockQty,
            isActive: product.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return product;
    });

    return this.toDto(created);
  }

  async update(id: string, dto: UpdateAddonDto, req: RequestWithContext) {
    const existing = await this.prisma.addonProduct.findFirst({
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
    const nextUnit =
      dto.unitLabel !== undefined ? dto.unitLabel.trim() : undefined;

    if (
      (nextName !== undefined && nextName.length < 2) ||
      (nextUnit !== undefined && nextUnit.length < 1)
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }

    const nextPriceMinor = dto.priceMinor ?? existing.priceMinor;
    const nextMrpMinor = dto.mrpMinor ?? existing.mrpMinor;
    if (nextMrpMinor > 0 && nextPriceMinor > nextMrpMinor) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Selling price cannot be higher than MRP.',
        userMessage: 'Selling price cannot be higher than MRP.',
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (nextName !== undefined) {
        await this.ensureUniqueName(tx, nextName, existing.id);
      }

      const product = await tx.addonProduct.update({
        where: { id: existing.id },
        data: {
          ...(nextName !== undefined ? { name: nextName } : {}),
          ...(nextUnit !== undefined ? { unitLabel: nextUnit } : {}),
          ...(dto.sku !== undefined ? { sku: dto.sku?.trim() || null } : {}),
          ...(dto.barcode !== undefined
            ? { barcode: dto.barcode?.trim() || null }
            : {}),
          ...(dto.nutritionInfo !== undefined
            ? { nutritionInfo: dto.nutritionInfo?.trim() || null }
            : {}),
          ...(dto.shelfLifeDays !== undefined
            ? { shelfLifeDays: dto.shelfLifeDays }
            : {}),
          ...(dto.isSubscriptionEligible !== undefined
            ? { isSubscriptionEligible: dto.isSubscriptionEligible }
            : {}),
          ...(dto.homeSection !== undefined
            ? { homeSection: dto.homeSection }
            : {}),
          ...(dto.mrpMinor !== undefined ? { mrpMinor: dto.mrpMinor } : {}),
          ...(dto.costPriceMinor !== undefined
            ? { costPriceMinor: dto.costPriceMinor }
            : {}),
          ...(dto.description !== undefined
            ? { description: dto.description?.trim() || null }
            : {}),
          ...(dto.priceMinor !== undefined
            ? { priceMinor: dto.priceMinor }
            : {}),
          ...(dto.stockQty !== undefined ? { stockQty: dto.stockQty } : {}),
          ...(dto.imageUrl !== undefined
            ? { imageUrl: dto.imageUrl?.trim() || null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.sortOrder !== undefined ? { sortOrder: dto.sortOrder } : {}),
          ...(dto.category !== undefined ? { category: dto.category } : {}),
          ...(dto.allowCod !== undefined ? { allowCod: dto.allowCod } : {}),
          ...(dto.allowPartialCod !== undefined
            ? { allowPartialCod: dto.allowPartialCod }
            : {}),
          ...(dto.partialCodBps !== undefined
            ? { partialCodBps: dto.partialCodBps }
            : {}),
          ...(dto.minOrderQty !== undefined
            ? { minOrderQty: dto.minOrderQty }
            : {}),
          ...(dto.minOrderAmountMinor !== undefined
            ? { minOrderAmountMinor: dto.minOrderAmountMinor }
            : {}),
        },
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'ADDON_PRODUCT_UPDATED',
          entityType: 'AddonProduct',
          entityId: existing.id,
          before: {
            name: existing.name,
            unitLabel: existing.unitLabel,
            priceMinor: existing.priceMinor,
            stockQty: existing.stockQty,
            isActive: existing.isActive,
          },
          after: {
            name: product.name,
            unitLabel: product.unitLabel,
            priceMinor: product.priceMinor,
            stockQty: product.stockQty,
            isActive: product.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return product;
    });

    return this.toDto(updated);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.addonProduct.findFirst({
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
      await tx.addonProduct.update({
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
          action: 'ADDON_PRODUCT_DELETED',
          entityType: 'AddonProduct',
          entityId: existing.id,
          before: {
            name: existing.name,
            priceMinor: existing.priceMinor,
            stockQty: existing.stockQty,
            isActive: existing.isActive,
          },
          after: { isActive: false, deleted: true },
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
      message: 'Product removed.',
    };
  }
}
