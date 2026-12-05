import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CodSourceType, LedgerDirection, LedgerEntryType } from '@prisma/client';
import {
  dbDateToIstString,
  getPlainErrorMessage,
  getTodayIst,
  istDateToDbDate,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class CodCashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async getBalances(filterDeliveryBoyId?: string) {
    const [boys, collections, handovers, ruleRow] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where: {
          deletedAt: null,
          ...(filterDeliveryBoyId ? { id: filterDeliveryBoyId } : {}),
        },
        orderBy: { user: { fullName: 'asc' } },
        select: {
          id: true,
          employeeCode: true,
          cashLimitMinor: true,
          user: { select: { fullName: true, phone: true } },
        },
      }),
      this.prisma.codCashCollection.findMany({
        where: filterDeliveryBoyId ? { deliveryBoyId: filterDeliveryBoyId } : {},
        orderBy: { collectedAt: 'desc' },
        take: 200,
        include: {
          customer: { select: { id: true, user: { select: { fullName: true, phone: true } } } },
        },
      }),
      this.prisma.codCashHandover.findMany({
        where: filterDeliveryBoyId ? { deliveryBoyId: filterDeliveryBoyId } : {},
        orderBy: { confirmedAt: 'desc' },
        take: 100,
        include: {
          deliveryBoy: { select: { id: true, user: { select: { fullName: true } } } },
          confirmedByUser: { select: { id: true, fullName: true } },
        },
      }),
      this.prisma.operationalRule.findUnique({
        where: { id: 'default' },
        select: { globalCodCashLimitMinor: true },
      }),
    ]);

    const globalCodCashLimitMinor = ruleRow?.globalCodCashLimitMinor ?? 1500000;

    const [colAgg, handAgg] = await Promise.all([
      this.prisma.codCashCollection.groupBy({
        by: ['deliveryBoyId'],
        where: filterDeliveryBoyId ? { deliveryBoyId: filterDeliveryBoyId } : {},
        _sum: { amountMinor: true },
        _count: { id: true },
      }),
      this.prisma.codCashHandover.groupBy({
        by: ['deliveryBoyId'],
        where: filterDeliveryBoyId ? { deliveryBoyId: filterDeliveryBoyId } : {},
        _sum: { amountMinor: true },
        _count: { id: true },
      }),
    ]);

    const colMap = new Map(colAgg.map((r) => [r.deliveryBoyId, r._sum.amountMinor ?? 0]));
    const handMap = new Map(handAgg.map((r) => [r.deliveryBoyId, r._sum.amountMinor ?? 0]));

    const boyBalances = boys.map((b) => {
      const totalCollectedMinor = colMap.get(b.id) ?? 0;
      const totalHandedOverMinor = handMap.get(b.id) ?? 0;
      const cashInHandMinor = Math.max(0, totalCollectedMinor - totalHandedOverMinor);
      const effectiveCashLimitMinor =
        b.cashLimitMinor > 0 ? b.cashLimitMinor : globalCodCashLimitMinor;
      return {
        deliveryBoyId: b.id,
        fullName: b.user.fullName,
        phone: b.user.phone,
        employeeCode: b.employeeCode,
        totalCollectedMinor,
        totalHandedOverMinor,
        cashInHandMinor,
        cashLimitMinor: effectiveCashLimitMinor,
        isOverLimit:
          effectiveCashLimitMinor > 0 && cashInHandMinor > effectiveCashLimitMinor,
      };
    });

    const totalCashInHandMinor = boyBalances.reduce((s, b) => s + b.cashInHandMinor, 0);

    return {
      totalCashInHandMinor,
      globalCodCashLimitMinor,
      boyBalances,
      recentCollections: collections.slice(0, 50).map((c) => ({
        id: c.id,
        deliveryBoyId: c.deliveryBoyId,
        customerId: c.customerId,
        customerName: c.customer.user.fullName,
        sourceType: c.sourceType,
        collectionDate: dbDateToIstString(c.collectionDate),
        amountMinor: c.amountMinor,
        notes: c.notes,
        collectedAt: c.collectedAt,
        handoverId: c.handoverId,
      })),
      recentHandovers: handovers.slice(0, 50).map((h) => ({
        id: h.id,
        deliveryBoyId: h.deliveryBoyId,
        deliveryBoyName: h.deliveryBoy.user.fullName,
        amountMinor: h.amountMinor,
        declaredMinor: h.declaredMinor,
        verifiedMinor: h.verifiedMinor,
        varianceMinor: h.varianceMinor,
        confirmedByName: h.confirmedByUser.fullName,
        confirmedAt: h.confirmedAt,
        notes: h.notes,
      })),
    };
  }

  async getMyCash(user: AuthenticatedUser) {
    if (!user.deliveryBoyProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }
    const res = await this.getBalances(user.deliveryBoyProfileId);
    return {
      summary: res.boyBalances[0] ?? {
        deliveryBoyId: user.deliveryBoyProfileId,
        totalCollectedMinor: 0,
        totalHandedOverMinor: 0,
        cashInHandMinor: 0,
      },
      recentCollections: res.recentCollections,
      recentHandovers: res.recentHandovers,
    };
  }

  async recordCollection(
    dto: {
      customerId: string;
      sourceType: CodSourceType;
      sourceId?: string;
      collectionDate?: string;
      amountMinor: number;
      notes?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    if (!actor.deliveryBoyProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }
    const boyId = actor.deliveryBoyProfileId;
    const dateYmd = dto.collectionDate ?? getTodayIst();
    const dbDate = istDateToDbDate(dateYmd);

    const created = await this.prisma.runInTransaction(async (tx) => {
      const [customer] = await tx.$queryRaw<
        Array<{ id: string; balance_minor: number }>
      >`SELECT id, balance_minor FROM customer_profiles WHERE id = ${dto.customerId} AND deleted_at IS NULL FOR UPDATE`;
      if (!customer) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const row = await tx.codCashCollection.create({
        data: {
          deliveryBoyId: boyId,
          customerId: dto.customerId,
          sourceType: dto.sourceType,
          sourceId: dto.sourceId ?? null,
          collectionDate: dbDate,
          amountMinor: dto.amountMinor,
          notes: dto.notes?.trim() || null,
        },
      });

      // Credit customer's balance & double-entry ledger for COD cash received
      // Convention: balanceMinor < 0 = due, > 0 = advance credit, so credits ADD (+)
      const nextBalance = customer.balance_minor + dto.amountMinor;
      await tx.customerProfile.update({
        where: { id: customer.id },
        data: { balanceMinor: nextBalance },
      });
      await tx.ledgerEntry.create({
        data: {
          customerId: customer.id,
          entryType: LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT,
          direction: LedgerDirection.CREDIT,
          amountMinor: dto.amountMinor,
          balanceAfterMinor: nextBalance,
          description: `COD cash received by delivery partner (${dateYmd})`,
          createdByUserId: actor.userId,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'COD_CASH_COLLECTED',
          entityType: 'CodCashCollection',
          entityId: row.id,
          after: {
            deliveryBoyId: boyId,
            customerId: dto.customerId,
            amountMinor: dto.amountMinor,
            sourceType: dto.sourceType,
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
      deliveryBoyId: created.deliveryBoyId,
      customerId: created.customerId,
      sourceType: created.sourceType,
      collectionDate: dbDateToIstString(created.collectionDate),
      amountMinor: created.amountMinor,
      collectedAt: created.collectedAt,
    };
  }

  async confirmHandover(
    dto: {
      deliveryBoyId: string;
      amountMinor: number;
      declaredMinor?: number;
      verifiedMinor?: number;
      notes?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
    idempotencyKey?: string,
  ) {
    const created = await this.prisma.runInTransaction(async (tx) => {
      if (idempotencyKey) {
        const dup = await tx.codCashHandover.findUnique({
          where: { idempotencyKey },
        });
        if (dup) {
          if (
            dup.deliveryBoyId !== dto.deliveryBoyId ||
            dup.amountMinor !== dto.amountMinor
          ) {
            throw new ConflictException({
              code: 'DUPLICATE_REQUEST_CONFLICT',
              message: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
              userMessage: getPlainErrorMessage('DUPLICATE_REQUEST_CONFLICT'),
            });
          }
          return dup;
        }
      }

      await tx.$queryRaw`
        SELECT id FROM delivery_boy_profiles WHERE id = ${dto.deliveryBoyId} FOR UPDATE
      `;

      const boy = await tx.deliveryBoyProfile.findFirst({
        where: { id: dto.deliveryBoyId, deletedAt: null },
        select: { id: true },
      });
      if (!boy) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      const [colSum, handSum] = await Promise.all([
        tx.codCashCollection.aggregate({
          where: { deliveryBoyId: dto.deliveryBoyId },
          _sum: { amountMinor: true },
        }),
        tx.codCashHandover.aggregate({
          where: { deliveryBoyId: dto.deliveryBoyId },
          _sum: { amountMinor: true },
        }),
      ]);

      const cashInHand =
        (colSum._sum.amountMinor ?? 0) - (handSum._sum.amountMinor ?? 0);
      if (dto.amountMinor > cashInHand) {
        throw new BadRequestException({
          code: 'COD_HANDOVER_EXCEEDS_BALANCE',
          message: getPlainErrorMessage('COD_HANDOVER_EXCEEDS_BALANCE'),
          userMessage: getPlainErrorMessage('COD_HANDOVER_EXCEEDS_BALANCE'),
        });
      }

      const declaredMinor = dto.declaredMinor ?? dto.amountMinor;
      const verifiedMinor = dto.verifiedMinor ?? dto.amountMinor;
      const varianceMinor = verifiedMinor - declaredMinor;

      const handover = await tx.codCashHandover.create({
        data: {
          deliveryBoyId: dto.deliveryBoyId,
          amountMinor: dto.amountMinor,
          declaredMinor,
          verifiedMinor,
          varianceMinor,
          confirmedByUserId: actor.userId,
          notes: dto.notes?.trim() || null,
          ...(idempotencyKey ? { idempotencyKey } : {}),
        },
      });

      // Mark oldest unsettled collections covered by this handover
      const unsettled = await tx.codCashCollection.findMany({
        where: { deliveryBoyId: dto.deliveryBoyId, handoverId: null },
        orderBy: { collectedAt: 'asc' },
        select: { id: true, amountMinor: true },
      });
      let remaining = dto.amountMinor;
      const toLink: string[] = [];
      for (const c of unsettled) {
        if (c.amountMinor <= remaining) {
          toLink.push(c.id);
          remaining -= c.amountMinor;
        }
      }
      if (toLink.length > 0) {
        await tx.codCashCollection.updateMany({
          where: { id: { in: toLink } },
          data: { handoverId: handover.id },
        });
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'COD_CASH_HANDOVER_CONFIRMED',
          entityType: 'CodCashHandover',
          entityId: handover.id,
          after: {
            deliveryBoyId: dto.deliveryBoyId,
            amountMinor: dto.amountMinor,
            declaredMinor,
            verifiedMinor,
            varianceMinor,
            remainingCashInHandMinor: cashInHand - dto.amountMinor,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return handover;
    });

    return created;
  }
}
