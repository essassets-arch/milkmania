import {
  BadRequestException,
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
  CreatePromoBannerDto,
  ListPromoBannersDto,
  UpdatePromoBannerDto,
} from './dto/promo-banners.dto';

const BANNER_INCLUDE = {
  targetProduct: {
    select: {
      id: true,
      name: true,
      unitLabel: true,
      priceMinor: true,
      stockQty: true,
      imageUrl: true,
      isActive: true,
      deletedAt: true,
    },
  },
} satisfies Prisma.PromoBannerInclude;

type BannerWithProduct = Prisma.PromoBannerGetPayload<{
  include: typeof BANNER_INCLUDE;
}>;

@Injectable()
export class PromoBannersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private toDto(row: BannerWithProduct, isRestrictedViewer: boolean) {
    const tp = row.targetProduct;
    const hideTarget =
      !tp ||
      tp.deletedAt !== null ||
      (isRestrictedViewer && !tp.isActive);

    return {
      id: row.id,
      title: row.title,
      subtitle: row.subtitle,
      imageUrl: row.imageUrl,
      targetProductId: row.targetProductId,
      targetProduct: hideTarget
        ? null
        : {
            id: tp.id,
            name: tp.name,
            unitLabel: tp.unitLabel,
            priceMinor: tp.priceMinor,
            priceFormatted: formatInrFromMinor(tp.priceMinor),
            stockQty: tp.stockQty,
            imageUrl: tp.imageUrl,
            isActive: tp.isActive,
          },
      isActive: row.isActive,
      displayOrder: row.displayOrder,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async verifyTargetProduct(
    client: Prisma.TransactionClient | PrismaService,
    targetProductId: string,
  ): Promise<void> {
    const product = await client.addonProduct.findFirst({
      where: { id: targetProductId, deletedAt: null },
      select: { id: true },
    });
    if (!product) {
      throw new BadRequestException({
        code: 'INVALID_REFERENCE',
        message: getPlainErrorMessage('INVALID_REFERENCE'),
        userMessage: getPlainErrorMessage('INVALID_REFERENCE'),
      });
    }
  }

  async list(query: ListPromoBannersDto, user: AuthenticatedUser) {
    const isRestrictedViewer =
      user.role === UserRole.CONSUMER || user.role === UserRole.DELIVERY_BOY;

    const where: Prisma.PromoBannerWhereInput = {
      deletedAt: null,
      ...(isRestrictedViewer || query.activeOnly === 'true'
        ? { isActive: true }
        : {}),
    };

    if (query.search && query.search.trim().length > 0) {
      const q = query.search.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { subtitle: { contains: q, mode: 'insensitive' } },
      ];
    }

    let orderBy: Prisma.PromoBannerOrderByWithRelationInput[];
    if (query.sortBy === 'title') {
      orderBy = [{ title: query.sortOrder }, { id: 'asc' }];
    } else if (query.sortBy === 'createdAt') {
      orderBy = [{ createdAt: query.sortOrder }, { id: 'desc' }];
    } else if (query.sortBy === 'displayOrder') {
      orderBy = [{ displayOrder: query.sortOrder }, { id: 'asc' }];
    } else {
      orderBy = [{ displayOrder: 'asc' }, { createdAt: 'desc' }, { id: 'asc' }];
    }

    const skip = (query.page - 1) * query.limit;
    const [rows, total] = await Promise.all([
      this.prisma.promoBanner.findMany({
        where,
        orderBy,
        skip,
        take: query.limit,
        include: BANNER_INCLUDE,
      }),
      this.prisma.promoBanner.count({ where }),
    ]);

    return {
      items: rows.map((r) => this.toDto(r, isRestrictedViewer)),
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

    const banner = await this.prisma.promoBanner.findFirst({
      where: {
        id,
        deletedAt: null,
        ...(isRestrictedViewer ? { isActive: true } : {}),
      },
      include: BANNER_INCLUDE,
    });

    if (!banner) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.toDto(banner, isRestrictedViewer);
  }

  async create(dto: CreatePromoBannerDto, req: RequestWithContext) {
    const title = dto.title.trim();
    if (title.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      if (dto.targetProductId) {
        await this.verifyTargetProduct(tx, dto.targetProductId);
      }

      const banner = await tx.promoBanner.create({
        data: {
          title,
          subtitle: dto.subtitle?.trim() || null,
          imageUrl: dto.imageUrl?.trim() || null,
          targetProductId: dto.targetProductId ?? null,
          isActive: dto.isActive ?? true,
          displayOrder: dto.displayOrder ?? 0,
        },
        include: BANNER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'PROMO_BANNER_CREATED',
          entityType: 'PromoBanner',
          entityId: banner.id,
          after: {
            id: banner.id,
            title: banner.title,
            targetProductId: banner.targetProductId,
            isActive: banner.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return banner;
    });

    return this.toDto(created, false);
  }

  async update(id: string, dto: UpdatePromoBannerDto, req: RequestWithContext) {
    const existing = await this.prisma.promoBanner.findFirst({
      where: { id, deletedAt: null },
    });

    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextTitle = dto.title !== undefined ? dto.title.trim() : undefined;
    if (nextTitle !== undefined && nextTitle.length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: getPlainErrorMessage('VALIDATION_ERROR'),
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      if (dto.targetProductId) {
        await this.verifyTargetProduct(tx, dto.targetProductId);
      }

      const banner = await tx.promoBanner.update({
        where: { id: existing.id },
        data: {
          ...(nextTitle !== undefined ? { title: nextTitle } : {}),
          ...(dto.subtitle !== undefined
            ? { subtitle: dto.subtitle?.trim() || null }
            : {}),
          ...(dto.imageUrl !== undefined
            ? { imageUrl: dto.imageUrl?.trim() || null }
            : {}),
          ...(dto.targetProductId !== undefined
            ? { targetProductId: dto.targetProductId ?? null }
            : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
          ...(dto.displayOrder !== undefined
            ? { displayOrder: dto.displayOrder }
            : {}),
        },
        include: BANNER_INCLUDE,
      });

      await this.audit.log(
        {
          actorUserId: req.user?.userId,
          actorRole: req.user?.role,
          action: 'PROMO_BANNER_UPDATED',
          entityType: 'PromoBanner',
          entityId: existing.id,
          before: {
            title: existing.title,
            targetProductId: existing.targetProductId,
            isActive: existing.isActive,
          },
          after: {
            title: banner.title,
            targetProductId: banner.targetProductId,
            isActive: banner.isActive,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return banner;
    });

    return this.toDto(updated, false);
  }

  async softDelete(id: string, req: RequestWithContext) {
    const existing = await this.prisma.promoBanner.findFirst({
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
      await tx.promoBanner.update({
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
          action: 'PROMO_BANNER_DELETED',
          entityType: 'PromoBanner',
          entityId: existing.id,
          before: {
            title: existing.title,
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
      message: 'Banner removed.',
    };
  }
}
