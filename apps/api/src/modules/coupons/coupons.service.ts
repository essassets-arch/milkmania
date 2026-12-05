import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CouponType, LedgerDirection, LedgerEntryType } from '@prisma/client';
import { formatInrFromMinor, getPlainErrorMessage } from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

const COUPON_INCLUDE = {
  assignedCustomer: {
    select: {
      id: true,
      user: {
        select: {
          fullName: true,
          phone: true,
        },
      },
    },
  },
} as const;

type CouponWithCustomer = {
  id: string;
  code: string;
  description: string | null;
  isVoucher: boolean;
  assignedCustomerId: string | null;
  sharedAt: Date | null;
  type: CouponType;
  value: number;
  minOrderMinor: number;
  maxDiscountMinor: number | null;
  usageLimit: number | null;
  usedCount: number;
  startsAt: Date | null;
  endsAt: Date | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  assignedCustomer?: {
    id: string;
    user: {
      fullName: string;
      phone: string;
    };
  } | null;
};

function toCouponDto(row: CouponWithCustomer) {
  return {
    id: row.id,
    code: row.code,
    description: row.description,
    isVoucher: row.isVoucher,
    assignedCustomerId: row.assignedCustomerId,
    assignedCustomer: row.assignedCustomer
      ? {
          id: row.assignedCustomer.id,
          fullName: row.assignedCustomer.user.fullName,
          phone: row.assignedCustomer.user.phone,
        }
      : null,
    sharedAt: row.sharedAt,
    type: row.type,
    value: row.value,
    minOrderMinor: row.minOrderMinor,
    maxDiscountMinor: row.maxDiscountMinor,
    usageLimit: row.usageLimit,
    usedCount: row.usedCount,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class CouponsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const rows = await this.prisma.coupon.findMany({
      orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }],
      include: COUPON_INCLUDE,
    });
    return { items: rows.map(toCouponDto) };
  }

  async create(
    dto: {
      code: string;
      description?: string;
      isVoucher?: boolean;
      assignedCustomerId?: string | null;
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
        message: 'Percentage value must be between 1 and 100.',
        userMessage: 'Percentage value must be between 1 and 100.',
      });
    }

    const assignedCustomerId = dto.assignedCustomerId?.trim() || null;
    if (assignedCustomerId) {
      const cust = await this.prisma.customerProfile.findFirst({
        where: { id: assignedCustomerId, deletedAt: null },
        select: { id: true },
      });
      if (!cust) {
        throw new BadRequestException({
          code: 'NOT_FOUND',
          message: 'Selected customer was not found.',
          userMessage: 'Selected customer was not found.',
        });
      }
    }

    const existing = await this.prisma.coupon.findUnique({ where: { code } });
    if (existing) {
      throw new ConflictException({
        code: 'RESOURCE_CONFLICT',
        message: 'That code already exists.',
        userMessage: 'That coupon or voucher code already exists.',
      });
    }

    const isVoucher = Boolean(dto.isVoucher || assignedCustomerId);

    const created = await this.prisma.runInTransaction(async (tx) => {
      const row = await tx.coupon.create({
        data: {
          code,
          description: dto.description?.trim() || null,
          isVoucher,
          assignedCustomerId,
          type: dto.type,
          value: dto.value,
          minOrderMinor: dto.minOrderMinor ?? 0,
          maxDiscountMinor: dto.maxDiscountMinor ?? null,
          usageLimit: dto.usageLimit ?? (isVoucher ? 1 : null),
          startsAt: dto.startsAt ? new Date(dto.startsAt) : null,
          endsAt: dto.endsAt ? new Date(dto.endsAt) : null,
          isActive: dto.isActive ?? true,
        },
        include: COUPON_INCLUDE,
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: isVoucher ? 'VOUCHER_CREATED' : 'COUPON_CREATED',
          entityType: 'Coupon',
          entityId: row.id,
          after: {
            code: row.code,
            isVoucher: row.isVoucher,
            assignedCustomerId: row.assignedCustomerId,
            type: row.type,
            value: row.value,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return row;
    });

    return toCouponDto(created);
  }

  async update(
    id: string,
    dto: Partial<{
      description: string | null;
      isVoucher: boolean;
      assignedCustomerId: string | null;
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

    const nextType = dto.type ?? existing.type;
    const nextValue = dto.value ?? existing.value;
    if (nextType === CouponType.PERCENTAGE && (nextValue < 1 || nextValue > 100)) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Percentage value must be between 1 and 100.',
        userMessage: 'Percentage value must be between 1 and 100.',
      });
    }

    if (dto.assignedCustomerId !== undefined && dto.assignedCustomerId !== null) {
      const trimmed = dto.assignedCustomerId.trim();
      if (trimmed) {
        const cust = await this.prisma.customerProfile.findFirst({
          where: { id: trimmed, deletedAt: null },
          select: { id: true },
        });
        if (!cust) {
          throw new BadRequestException({
            code: 'NOT_FOUND',
            message: 'Selected customer was not found.',
            userMessage: 'Selected customer was not found.',
          });
        }
      }
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const row = await tx.coupon.update({
        where: { id },
        data: {
          ...(dto.description !== undefined ? { description: dto.description?.trim() || null } : {}),
          ...(dto.isVoucher !== undefined ? { isVoucher: dto.isVoucher } : {}),
          ...(dto.assignedCustomerId !== undefined
            ? { assignedCustomerId: dto.assignedCustomerId?.trim() || null }
            : {}),
          ...(dto.type !== undefined ? { type: dto.type } : {}),
          ...(dto.value !== undefined ? { value: dto.value } : {}),
          ...(dto.minOrderMinor !== undefined ? { minOrderMinor: dto.minOrderMinor } : {}),
          ...(dto.maxDiscountMinor !== undefined ? { maxDiscountMinor: dto.maxDiscountMinor } : {}),
          ...(dto.usageLimit !== undefined ? { usageLimit: dto.usageLimit } : {}),
          ...(dto.startsAt !== undefined ? { startsAt: dto.startsAt ? new Date(dto.startsAt) : null } : {}),
          ...(dto.endsAt !== undefined ? { endsAt: dto.endsAt ? new Date(dto.endsAt) : null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
        include: COUPON_INCLUDE,
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'COUPON_UPDATED',
          entityType: 'Coupon',
          entityId: id,
          after: {
            isActive: row.isActive,
            value: row.value,
            assignedCustomerId: row.assignedCustomerId,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return row;
    });

    return toCouponDto(updated);
  }

  async markShared(id: string, actor: AuthenticatedUser, req: RequestWithContext) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const row = await tx.coupon.update({
        where: { id },
        data: { sharedAt: new Date() },
        include: COUPON_INCLUDE,
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VOUCHER_SHARED',
          entityType: 'Coupon',
          entityId: id,
          after: { code: row.code, assignedCustomerId: row.assignedCustomerId },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return row;
    });

    return toCouponDto(updated);
  }

  async remove(id: string, actor: AuthenticatedUser, req: RequestWithContext) {
    const existing = await this.prisma.coupon.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    if (existing.usedCount === 0) {
      await this.prisma.runInTransaction(async (tx) => {
        await tx.coupon.delete({ where: { id } });
        await this.audit.log(
          {
            actorUserId: actor.userId,
            actorRole: actor.role,
            action: 'COUPON_DELETED',
            entityType: 'Coupon',
            entityId: id,
            before: { code: existing.code, isVoucher: existing.isVoucher },
            ipAddress: getTrustedClientIp(req),
            userAgent: req.header('user-agent') ?? null,
            requestId: req.requestId,
          },
          tx,
        );
      });
      return { deleted: true, id };
    }

    return this.update(id, { isActive: false }, actor, req);
  }

  async redeemToWallet(
    codeRaw: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    if (!actor.customerProfileId) {
      throw new BadRequestException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const code = codeRaw.trim().toUpperCase();
    const customerId = actor.customerProfileId;

    return this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM coupons WHERE code = ${code} FOR UPDATE`;
      const coupon = await tx.coupon.findUnique({ where: { code } });
      const now = new Date();

      if (!coupon || !coupon.isActive) {
        throw new BadRequestException({
          code: 'COUPON_INVALID',
          message: 'This voucher code is invalid or no longer active.',
          userMessage: 'This voucher code is invalid or no longer active.',
        });
      }
      if ((coupon.startsAt && now < coupon.startsAt) || (coupon.endsAt && now > coupon.endsAt)) {
        throw new BadRequestException({
          code: 'COUPON_EXPIRED',
          message: 'This voucher code has expired.',
          userMessage: 'This voucher code has expired.',
        });
      }
      if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
        throw new BadRequestException({
          code: 'COUPON_LIMIT_REACHED',
          message: 'This voucher code has already been redeemed.',
          userMessage: 'This voucher code has already been redeemed.',
        });
      }
      if (coupon.assignedCustomerId && coupon.assignedCustomerId !== customerId) {
        throw new BadRequestException({
          code: 'COUPON_INVALID',
          message: 'This voucher code is reserved for another customer.',
          userMessage: 'This voucher code is reserved for another customer.',
        });
      }
      if (coupon.type !== CouponType.FLAT_MINOR) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message:
            'Percentage coupons can be applied at product checkout. Only flat ₹ vouchers can be credited directly to your milk bill wallet.',
          userMessage:
            'Percentage coupons apply during Farm Store checkout. Only flat ₹ vouchers can be credited directly to your milk bill wallet.',
        });
      }

      const [cust] = await tx.$queryRaw<Array<{ id: string; balance_minor: number }>>`
        SELECT id, balance_minor FROM customer_profiles WHERE id = ${customerId} AND deleted_at IS NULL FOR UPDATE
      `;
      if (!cust) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const creditMinor = Math.max(0, coupon.value);
      const nextBalanceMinor = cust.balance_minor + creditMinor;

      await tx.coupon.update({
        where: { id: coupon.id },
        data: { usedCount: { increment: 1 } },
      });

      await tx.customerProfile.update({
        where: { id: customerId },
        data: { balanceMinor: nextBalanceMinor },
      });

      await tx.ledgerEntry.create({
        data: {
          customerId,
          entryType: LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT,
          direction: LedgerDirection.CREDIT,
          amountMinor: creditMinor,
          balanceAfterMinor: nextBalanceMinor,
          description: `Voucher ${coupon.code} applied to milk billing wallet`,
          createdByUserId: actor.userId,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VOUCHER_REDEEMED_TO_WALLET',
          entityType: 'Coupon',
          entityId: coupon.id,
          after: {
            code: coupon.code,
            customerId,
            creditedMinor: creditMinor,
            balanceAfterMinor: nextBalanceMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        code: coupon.code,
        creditedMinor: creditMinor,
        creditedFormatted: formatInrFromMinor(creditMinor),
        newBalanceMinor: nextBalanceMinor,
        newBalanceFormatted: formatInrFromMinor(nextBalanceMinor),
        message: `Voucher ${coupon.code} applied! ${formatInrFromMinor(creditMinor)} credited to your billing wallet.`,
      };
    });
  }

  async validateCode(
    codeRaw: string,
    subtotalMinor: number,
    customerProfileId?: string | null,
  ) {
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
    if (coupon.assignedCustomerId) {
      if (!customerProfileId) {
        throw new BadRequestException({
          code: 'COUPON_INVALID',
          message: 'Please sign in with your mobile number to apply this personal voucher.',
          userMessage: 'Please sign in with your mobile number to apply this personal voucher.',
        });
      }
      if (coupon.assignedCustomerId !== customerProfileId) {
        throw new BadRequestException({
          code: 'COUPON_INVALID',
          message: 'This voucher code is reserved for another customer.',
          userMessage: 'This voucher code is reserved for another customer.',
        });
      }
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
      isVoucher: coupon.isVoucher,
      description: coupon.description,
      discountMinor,
      finalAmountMinor: Math.max(0, subtotalMinor - discountMinor),
    };
  }
}
