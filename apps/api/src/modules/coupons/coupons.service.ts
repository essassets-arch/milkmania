import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CouponType } from '@prisma/client';
import { getPlainErrorMessage } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const items = await this.prisma.coupon.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
    });
    return { items };
  }

  async create(
    dto: {
      code: string;
      description?: string;
      type: CouponType;
      value: number;
      minOrderMinor?: number;
      maxDiscountMinor?: number | null;
      usageLimit?: number | null;
      startsAt?: string | null;
      endsAt?: string | null;
      isActive?: boolean;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const code = dto.code.trim().toUpperCase();
    if (dto.type === CouponType.PERCENTAGE && (dto.value < 1 || dto.value > 100)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Percentage coupon value must be between 1 and 100.',
        userMessage: 'Percentage coupon value must be between 1 and 100.',
      });
    }

    const existing = await this.prisma.coupon.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That coupon code already exists.',
        userMessage: 'That coupon code already exists.',
      });
    }

    const created = await this.prisma.runInTransaction(async (tx) => {
      const row = await tx.coupon.create({
        data: {
          code,
          description: dto.description?.trim() || null,
          type: dto.type,
          value: dto.value,
          minOrderMinor: dto.minOrderMinor ?? 0,
          maxDiscountMinor: dto.maxDiscountMinor ?? null,
          usageLimit: dto.usageLimit ?? null,
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          isActive: dto.isActive ?? true,
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'COUPON_CREATED',
          entityType: 'Coupon',
          entityId: row.id,
          after: { code: row.code, type: row.type, value: row.value },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return row;
    });

    return created;
  }

  async update(
    id: string,
    dto: Partial<{
      description: string | null;
      type: CouponType;
      value: number;
      minOrderMinor: number;
      maxDiscountMinor: number | null;
      usageLimit: number | null;
      startsAt: string | null;
      endsAt: string | null;
      isActive: boolean;
    }>,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    return this.prisma.runInTransaction(async (tx) => {
      const updated = await tx.coupon.update({
        where: { id },
        data: {
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.value !== undefined ? { value: dto.value } : {}),
          ...(dto.minOrderMinor !== undefined ? { minOrderMinor: dto.minOrderMinor } : {}),
          ...(dto.maxDiscountMinor !== undefined ? { maxDiscountMinor: dto.maxDiscountMinor } : {}),
          ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
          ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null } : {}),
          ...(dto.endsAt !== undefined ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'COUPON_UPDATED',
          entityType: 'Coupon',
          entityId: id,
          after: { isActive: updated.isActive, value: updated.value },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return updated;
    });
  }

  async deactivate(id: string, actor: AuthenticatedUser, req: RequestWithContext) {
    return this.update(id, { isActive: false }, actor, req);
  }

  async validateCode(codeRaw: string, subtotalMinor: number) {
    const code = codeRaw.trim().toUpperCase();
    const coupon = await this.prisma.coupon.findUnique({ where: { code } });
    const now = new Date();

    if (!coupon || !coupon.isActive) {
      throw new BadRequestException({
        code: 'COUPON_INVALID',
        message: getPlainErrorMessage('COUPON_INVALID'),
        userMessage: getPlainErrorMessage('COUPON_INVALID'),
      });
    }
    if ((coupon.startsAt && now < coupon.startsAt) || (coupon.endsAt && now > coupon.endsAt)) {
      throw new BadRequestException({
        code: 'COUPON_EXPIRED',
        message: getPlainErrorMessage('COUPON_EXPIRED'),
        userMessage: getPlainErrorMessage('COUPON_EXPIRED'),
      });
    }
    if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
      throw new BadRequestException({
        code: 'COUPON_LIMIT_REACHED',
        message: getPlainErrorMessage('COUPON_LIMIT_REACHED'),
        userMessage: getPlainErrorMessage('COUPON_LIMIT_REACHED'),
      });
    }
    if (subtotalMinor < coupon.minOrderMinor) {
      throw new BadRequestException({
        code: 'COUPON_MIN_NOT_MET',
        message: getPlainErrorMessage('COUPON_MIN_NOT_MET'),
        userMessage: getPlainErrorMessage('COUPON_MIN_NOT_MET'),
      });
    }

    let rawDiscount =
      coupon.type === CouponType.PERCENTAGE
        ? Math.round((subtotalMinor * coupon.value) / 100)
        : coupon.value;
    if (coupon.maxDiscountMinor !== null && rawDiscount > coupon.maxDiscountMinor) {
      rawDiscount = coupon.maxDiscountMinor;
    }
    const discountMinor = Math.min(subtotalMinor, Math.max(0, rawDiscount));

    return {
      valid: true,
      code: coupon.code,
      description: coupon.description,
      discountMinor,
      finalAmountMinor: Math.max(0, subtotalMinor - discountMinor),
    };
  }
}
