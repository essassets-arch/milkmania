import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { LedgerDirection, LedgerEntryType, Prisma } from '@prisma/client';
import {
  computePrepaidPackMetrics,
  computeSalariedPayrollMinor,
  formatInrFromMinor,
  getTodayIst,
  getTomorrowIst,
} from '@milkmania/shared';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { AuditService } from '../audit/audit.service';
import { VendorService } from '../vendor/vendor.service';

@Injectable()
export class V3CommerceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly vendorService?: VendorService,
  ) {}

  // =========================================================================
  // 1. PREPAID MILK SAVER PACKS (Admin CRUD + Customer Purchase -> Wallet Credit)
  // =========================================================================
  async listPublicPrepaidPacks() {
    const offers = await this.prisma.prepaidPackOffer.findMany({
      where: { isActive: true, deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    });
    return {
      items: offers.map((o) => {
        const metrics = computePrepaidPackMetrics({
          litresIncluded: o.litresIncluded,
          unitPriceMinor: o.unitPriceMinor,
          offerPriceMinor: o.offerPriceMinor,
        });
        return {
          ...o,
          ...metrics,
          regularPriceFormatted: formatInrFromMinor(o.regularPriceMinor),
          offerPriceFormatted: formatInrFromMinor(o.offerPriceMinor),
          savingsFormatted: formatInrFromMinor(o.savingsMinor),
          effectiveUnitPriceFormatted: formatInrFromMinor(metrics.effectiveUnitPriceMinor),
        };
      }),
    };
  }

  async listAdminPrepaidPacks() {
    const offers = await this.prisma.prepaidPackOffer.findMany({
      where: { deletedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: { _count: { select: { purchases: true } } },
    });
    return {
      items: offers.map((o) => {
        const metrics = computePrepaidPackMetrics({
          litresIncluded: o.litresIncluded,
          unitPriceMinor: o.unitPriceMinor,
          offerPriceMinor: o.offerPriceMinor,
        });
        return {
          ...o,
          ...metrics,
          purchaseCount: o._count.purchases,
          regularPriceFormatted: formatInrFromMinor(o.regularPriceMinor),
          offerPriceFormatted: formatInrFromMinor(o.offerPriceMinor),
          savingsFormatted: formatInrFromMinor(o.savingsMinor),
          effectiveUnitPriceFormatted: formatInrFromMinor(metrics.effectiveUnitPriceMinor),
        };
      }),
    };
  }

  async createPrepaidPack(
    body: {
      title: string;
      subtitle?: string;
      badgeText?: string;
      litresIncluded: number;
      unitPriceMinor: number;
      offerPriceMinor: number;
      validityDays?: number;
      sortOrder?: number;
      isActive?: boolean;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const metrics = computePrepaidPackMetrics({
      litresIncluded: body.litresIncluded,
      unitPriceMinor: body.unitPriceMinor,
      offerPriceMinor: body.offerPriceMinor,
    });
    if (body.offerPriceMinor > metrics.regularPriceMinor) {
      throw new BadRequestException({
        code: 'INVALID_OFFER_PRICE',
        message: 'Offer price cannot exceed the regular total price.',
        userMessage: 'Offer price must be less than or equal to the regular total price.',
      });
    }

    const created = await this.prisma.prepaidPackOffer.create({
      data: {
        title: body.title.trim(),
        subtitle: body.subtitle?.trim() || null,
        badgeText: body.badgeText?.trim() || null,
        litresIncluded: metrics.litresIncluded,
        unitPriceMinor: metrics.unitPriceMinor,
        regularPriceMinor: metrics.regularPriceMinor,
        offerPriceMinor: metrics.offerPriceMinor,
        savingsMinor: metrics.savingsMinor,
        validityDays: body.validityDays ?? 45,
        sortOrder: body.sortOrder ?? 0,
        isActive: body.isActive ?? true,
      },
    });

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PREPAID_PACK_CREATED',
      entityType: 'PrepaidPackOffer',
      entityId: created.id,
      after: created,
      ipAddress: getTrustedClientIp(req),
      userAgent: req.header('user-agent') ?? null,
      requestId: req.requestId,
    });

    return created;
  }

  async updatePrepaidPack(
    id: string,
    body: Partial<{
      title: string;
      subtitle: string | null;
      badgeText: string | null;
      litresIncluded: number;
      unitPriceMinor: number;
      offerPriceMinor: number;
      validityDays: number;
      sortOrder: number;
      isActive: boolean;
    }>,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.prepaidPackOffer.findFirst({
      where: { id, deletedAt: null },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Prepaid pack not found.',
        userMessage: 'Prepaid pack not found.',
      });
    }

    const litres = body.litresIncluded ?? existing.litresIncluded;
    const unitMinor = body.unitPriceMinor ?? existing.unitPriceMinor;
    const offerMinor = body.offerPriceMinor ?? existing.offerPriceMinor;
    const regularMinor = litres * unitMinor;
    if (offerMinor > regularMinor) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Offer price cannot exceed regular pack price.',
        userMessage: 'Offer price cannot exceed the regular pack price.',
      });
    }
    const metrics = computePrepaidPackMetrics({
      litresIncluded: litres,
      unitPriceMinor: unitMinor,
      offerPriceMinor: offerMinor,
    });

    const updated = await this.prisma.prepaidPackOffer.update({
      where: { id },
      data: {
        ...(body.title !== undefined ? { title: body.title.trim() } : {}),
        ...(body.subtitle !== undefined ? { subtitle: body.subtitle?.trim() || null } : {}),
        ...(body.badgeText !== undefined ? { badgeText: body.badgeText?.trim() || null } : {}),
        litresIncluded: metrics.litresIncluded,
        unitPriceMinor: metrics.unitPriceMinor,
        regularPriceMinor: metrics.regularPriceMinor,
        offerPriceMinor: metrics.offerPriceMinor,
        savingsMinor: metrics.savingsMinor,
        ...(body.validityDays !== undefined ? { validityDays: body.validityDays } : {}),
        ...(body.sortOrder !== undefined ? { sortOrder: body.sortOrder } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
      },
    });

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PREPAID_PACK_UPDATED',
      entityType: 'PrepaidPackOffer',
      entityId: id,
      before: existing,
      after: updated,
      ipAddress: getTrustedClientIp(req),
      userAgent: req.header('user-agent') ?? null,
      requestId: req.requestId,
    });

    return updated;
  }

  async deletePrepaidPack(id: string, actor: AuthenticatedUser, req: RequestWithContext) {
    await this.prisma.prepaidPackOffer.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });
    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'PREPAID_PACK_DELETED',
      entityType: 'PrepaidPackOffer',
      entityId: id,
      ipAddress: getTrustedClientIp(req),
      userAgent: req.header('user-agent') ?? null,
      requestId: req.requestId,
    });
    return { ok: true };
  }

  /**
   * Customer buys a Prepaid Saver Pack (e.g., pays ₹4,200 -> gets ₹4,500 wallet value = ₹300 saved).
   * Atomically locks customer profile row (`FOR UPDATE`), records purchase + double-entry ledger entries.
   */
  async purchasePrepaidPack(
    offerId: string,
    actor: AuthenticatedUser,
    idempotencyKey: string | undefined,
    req: RequestWithContext,
  ) {
    const isProduction = process.env.NODE_ENV === 'production';
    const allowDemoInstantCredit =
      process.env.ALLOW_DEMO_PREPAID_INSTANT_CREDIT === 'true';
    if (isProduction && !allowDemoInstantCredit) {
      throw new ForbiddenException({
        code: 'PAYMENT_VERIFICATION_REQUIRED',
        message: 'Verified online payment is required for prepaid packs.',
        userMessage:
          'Online payment verification is required before activating a Prepaid Saver Pack. Please pay via UPI / bank transfer and upload your receipt in My Orders & Wallet, or contact Organic HILLS™ support.',
      });
    }

    if (!actor.customerProfileId) {
      throw new BadRequestException({
        code: 'CUSTOMER_PROFILE_REQUIRED',
        message: 'Customer profile is required.',
        userMessage: 'Please complete your customer profile before purchasing a prepaid pack.',
      });
    }

    if (idempotencyKey) {
      const replay = await this.prisma.customerPrepaidPurchase.findUnique({
        where: { idempotencyKey },
      });
      if (replay) {
        return {
          purchase: replay,
          creditedValueMinor: replay.regularPriceMinor,
          creditedValueFormatted: formatInrFromMinor(replay.regularPriceMinor),
          savingsFormatted: formatInrFromMinor(replay.savingsMinor),
          replayed: true,
        };
      }
    }

    const offer = await this.prisma.prepaidPackOffer.findFirst({
      where: { id: offerId, isActive: true, deletedAt: null },
    });
    if (!offer) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'Prepaid offer is no longer available.',
        userMessage: 'This prepaid saver pack is no longer available.',
      });
    }

    const customerId = actor.customerProfileId;

    return this.prisma.runInTransaction(async (tx) => {
      const locked = await tx.$queryRaw<
        Array<{ id: string; balance_minor: number; approval_status: string }>
      >(
        Prisma.sql`SELECT id, balance_minor, approval_status FROM customer_profiles WHERE id = ${customerId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (!locked[0]) {
        throw new NotFoundException('Customer profile not found.');
      }
      if (locked[0].approval_status !== 'APPROVED') {
        throw new ForbiddenException({
          code: 'CUSTOMER_NOT_APPROVED',
          message: 'Customer account must be approved first.',
          userMessage: 'Your account is waiting for approval before purchasing a saver pack.',
        });
      }

      const currentBalance = locked[0].balance_minor;
      const purchase = await tx.customerPrepaidPurchase.create({
        data: {
          customerId,
          offerId: offer.id,
          litresIncluded: offer.litresIncluded,
          regularPriceMinor: offer.regularPriceMinor,
          offerPriceMinor: offer.offerPriceMinor,
          savingsMinor: offer.savingsMinor,
          paymentMethod: 'CASHFREE_ONLINE',
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      const afterPurchaseBalance = currentBalance + offer.offerPriceMinor;
      await tx.ledgerEntry.create({
        data: {
          customerId,
          entryType: LedgerEntryType.PREPAID_PACK_PURCHASE,
          direction: LedgerDirection.CREDIT,
          amountMinor: offer.offerPriceMinor,
          balanceAfterMinor: afterPurchaseBalance,
          description: `Prepaid Pack: ${offer.title} (${offer.litresIncluded}L paid)`,
          createdByUserId: actor.userId,
        },
      });

      let finalBalance = afterPurchaseBalance;
      if (offer.savingsMinor > 0) {
        finalBalance = afterPurchaseBalance + offer.savingsMinor;
        await tx.ledgerEntry.create({
          data: {
            customerId,
            entryType: LedgerEntryType.PREPAID_PACK_BONUS,
            direction: LedgerDirection.CREDIT,
            amountMinor: offer.savingsMinor,
            balanceAfterMinor: finalBalance,
            description: `Prepaid Saver Bonus (${offer.title} — You Saved ${formatInrFromMinor(offer.savingsMinor)})`,
            createdByUserId: actor.userId,
          },
        });
      }

      await tx.customerProfile.update({
        where: { id: customerId },
        data: { balanceMinor: finalBalance },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'PREPAID_PACK_PURCHASED',
          entityType: 'CustomerPrepaidPurchase',
          entityId: purchase.id,
          after: {
            offerId: offer.id,
            paidMinor: offer.offerPriceMinor,
            bonusMinor: offer.savingsMinor,
            finalBalanceMinor: finalBalance,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        purchase,
        newBalanceMinor: finalBalance,
        newBalanceFormatted: formatInrFromMinor(finalBalance),
        creditedValueMinor: offer.regularPriceMinor,
        creditedValueFormatted: formatInrFromMinor(offer.regularPriceMinor),
        savingsFormatted: formatInrFromMinor(offer.savingsMinor),
        replayed: false,
      };
    });
  }

  // =========================================================================
  // 2. PINCODE SERVICEABILITY & WAITLIST
  // =========================================================================
  async checkPincode(pincodeRaw: string) {
    const pincode = pincodeRaw.replace(/\D/g, '').slice(0, 6);
    if (pincode.length !== 6) {
      throw new BadRequestException({
        code: 'INVALID_PINCODE',
        message: 'Please enter a valid 6-digit pincode.',
        userMessage: 'Please enter a valid 6-digit pincode.',
      });
    }
    const found = await this.prisma.serviceablePincode.findFirst({
      where: { pincode, isActive: true },
      include: {
        zone: {
          select: {
            id: true,
            name: true,
            color: true,
            isActive: true,
            deletedAt: true,
            assignedDeliveryBoyId: true,
            assignedDeliveryBoy: {
              select: {
                id: true,
                isActive: true,
                deletedAt: true,
                user: {
                  select: {
                    fullName: true,
                    isActive: true,
                    deletedAt: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    const activeZone =
      found?.zone && found.zone.isActive && found.zone.deletedAt === null
        ? found.zone
        : null;
    const activePartner =
      activeZone?.assignedDeliveryBoy &&
      activeZone.assignedDeliveryBoy.isActive &&
      activeZone.assignedDeliveryBoy.deletedAt === null &&
      activeZone.assignedDeliveryBoy.user.isActive &&
      activeZone.assignedDeliveryBoy.user.deletedAt === null
        ? activeZone.assignedDeliveryBoy
        : null;

    return {
      pincode,
      serviceable: Boolean(found),
      city: found?.city ?? null,
      areaName: found?.areaName ?? null,
      deliveryFeeMinor: found?.deliveryFeeMinor ?? null,
      zoneId: activeZone?.id ?? null,
      zoneName: activeZone?.name ?? null,
      assignedDeliveryBoyId: activePartner?.id ?? null,
      assignedDeliveryBoyName: activePartner?.user.fullName ?? null,
      deliveryPartnerAssigned: Boolean(activePartner),
    };
  }

  async joinPincodeWaitlist(body: { pincode: string; phone: string; fullName?: string }) {
    const pincode = body.pincode.replace(/\D/g, '').slice(0, 6);
    const phone = body.phone.trim();
    if (pincode.length !== 6 || phone.length < 10) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Enter a valid 6-digit pincode and 10-digit mobile number.',
        userMessage: 'Please enter a valid 6-digit pincode and 10-digit mobile number.',
      });
    }
    const entry = await this.prisma.pincodeWaitlist.create({
      data: { pincode, phone, fullName: body.fullName?.trim() || null },
    });
    return { ok: true, id: entry.id };
  }

  async listPincodes() {
    const [pincodes, waitlistCount] = await Promise.all([
      this.prisma.serviceablePincode.findMany({
        orderBy: [{ city: 'asc' }, { pincode: 'asc' }],
        include: {
          zone: {
            select: {
              id: true,
              name: true,
              color: true,
              isActive: true,
            },
          },
        },
      }),
      this.prisma.pincodeWaitlist.count(),
    ]);
    return { items: pincodes, waitlistCount };
  }

  async upsertPincode(body: {
    pincode: string;
    city: string;
    areaName?: string;
    deliveryFeeMinor?: number | null;
    isActive?: boolean;
    zoneId?: string | null;
  }) {
    const pincode = body.pincode.replace(/\D/g, '').slice(0, 6);
    if (pincode.length !== 6) {
      throw new BadRequestException('Pincode must be 6 digits.');
    }

    const cleanZoneId =
      body.zoneId === undefined
        ? undefined
        : body.zoneId === null || body.zoneId.trim() === ''
          ? null
          : body.zoneId.trim();

    let activeZoneBoyId: string | null = null;
    if (cleanZoneId) {
      const zone = await this.prisma.deliveryZone.findFirst({
        where: { id: cleanZoneId, deletedAt: null },
        select: {
          id: true,
          isActive: true,
          assignedDeliveryBoy: {
            select: {
              id: true,
              isActive: true,
              deletedAt: true,
              user: { select: { isActive: true, deletedAt: true } },
            },
          },
        },
      });
      if (!zone) {
        throw new BadRequestException({
          code: 'INVALID_REFERENCE',
          message: 'Please select a valid delivery area.',
          userMessage: 'Please select a valid delivery area.',
        });
      }
      if (
        zone.isActive &&
        zone.assignedDeliveryBoy &&
        zone.assignedDeliveryBoy.isActive &&
        zone.assignedDeliveryBoy.deletedAt === null &&
        zone.assignedDeliveryBoy.user.isActive &&
        zone.assignedDeliveryBoy.user.deletedAt === null
      ) {
        activeZoneBoyId = zone.assignedDeliveryBoy.id;
      }
    }

    const saved = await this.prisma.serviceablePincode.upsert({
      where: { pincode },
      update: {
        city: body.city.trim(),
        areaName: body.areaName?.trim() || null,
        deliveryFeeMinor: body.deliveryFeeMinor ?? null,
        isActive: body.isActive ?? true,
        ...(cleanZoneId !== undefined ? { zoneId: cleanZoneId } : {}),
      },
      create: {
        pincode,
        city: body.city.trim(),
        areaName: body.areaName?.trim() || null,
        deliveryFeeMinor: body.deliveryFeeMinor ?? null,
        isActive: body.isActive ?? true,
        ...(cleanZoneId ? { zoneId: cleanZoneId } : {}),
      },
      include: {
        zone: {
          select: {
            id: true,
            name: true,
            color: true,
            isActive: true,
          },
        },
      },
    });

    // Auto-assign any unassigned customers in this pincode when linked to an active delivery area
    if (saved.isActive && saved.zone?.id && saved.zone.isActive) {
      await this.prisma.customerProfile.updateMany({
        where: {
          deletedAt: null,
          pincode,
          zoneId: null,
        },
        data: { zoneId: saved.zone.id },
      });
      if (activeZoneBoyId) {
        await this.prisma.customerProfile.updateMany({
          where: {
            deletedAt: null,
            pincode,
            zoneId: saved.zone.id,
            assignedDeliveryBoyId: null,
          },
          data: { assignedDeliveryBoyId: activeZoneBoyId },
        });
      }
    }

    return saved;
  }

  async deletePincode(id: string) {
    await this.prisma.serviceablePincode.delete({ where: { id } });
    return { ok: true };
  }

  async listWaitlist() {
    const items = await this.prisma.pincodeWaitlist.findMany({
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    return { items };
  }

  // =========================================================================
  // 3. WISHLIST, BACK-IN-STOCK & FAQS CMS
  // =========================================================================
  async getMyWishlist(actor: AuthenticatedUser) {
    if (!actor.customerProfileId) return { productIds: [] };
    const rows = await this.prisma.customerWishlist.findMany({
      where: { customerId: actor.customerProfileId },
      select: { addonProductId: true },
    });
    return { productIds: rows.map((r) => r.addonProductId) };
  }

  async toggleWishlist(addonProductId: string, actor: AuthenticatedUser) {
    if (!actor.customerProfileId) {
      throw new BadRequestException('Sign in as a customer to use wishlist.');
    }
    const existing = await this.prisma.customerWishlist.findUnique({
      where: {
        customerId_addonProductId: {
          customerId: actor.customerProfileId,
          addonProductId,
        },
      },
    });
    if (existing) {
      await this.prisma.customerWishlist.delete({ where: { id: existing.id } });
      return { wishlisted: false };
    }
    await this.prisma.customerWishlist.create({
      data: { customerId: actor.customerProfileId, addonProductId },
    });
    return { wishlisted: true };
  }

  async requestBackInStock(addonProductId: string, phone: string) {
    if (!phone || phone.replace(/\D/g, '').length < 10) {
      throw new BadRequestException('Please provide a valid 10-digit WhatsApp/mobile number.');
    }
    await this.prisma.backInStockAlert.create({
      data: { addonProductId, phone: phone.trim() },
    });
    return { ok: true };
  }

  async listFaqs(publicOnly = false) {
    const items = await this.prisma.faqItem.findMany({
      where: publicOnly ? { isActive: true } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
    return { items };
  }

  async createFaq(body: {
    category?: string;
    question: string;
    answer: string;
    sortOrder?: number;
    isActive?: boolean;
  }) {
    return this.prisma.faqItem.create({
      data: {
        category: body.category?.trim() || 'General',
        question: body.question.trim(),
        answer: body.answer.trim(),
        sortOrder: body.sortOrder ?? 0,
        isActive: body.isActive ?? true,
      },
    });
  }

  async deleteFaq(id: string) {
    await this.prisma.faqItem.delete({ where: { id } });
    return { ok: true };
  }

  // =========================================================================
  // 4. FINANCE: WALLET ADJUSTMENT, IDEMPOTENT REFUNDS & ANALYTICS
  // =========================================================================
  async adjustCustomerWallet(
    body: {
      customerId: string;
      direction: 'CREDIT' | 'DEBIT';
      amountMinor: number;
      reason: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const amountMinor = Math.trunc(body.amountMinor);
    if (amountMinor <= 0) {
      throw new BadRequestException('Amount must be greater than ₹0.');
    }
    if (!body.reason || body.reason.trim().length < 3) {
      throw new BadRequestException('A clear reason is mandatory for wallet adjustments.');
    }

    return this.prisma.runInTransaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; balance_minor: number }>>(
        Prisma.sql`SELECT id, balance_minor FROM customer_profiles WHERE id = ${body.customerId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (!locked[0]) {
        throw new NotFoundException('Customer profile not found.');
      }

      const delta = body.direction === 'CREDIT' ? amountMinor : -amountMinor;
      const newBalance = locked[0].balance_minor + delta;

      const entry = await tx.ledgerEntry.create({
        data: {
          customerId: body.customerId,
          entryType:
            body.direction === 'CREDIT'
              ? LedgerEntryType.MANUAL_ADJUSTMENT_CREDIT
              : LedgerEntryType.MANUAL_ADJUSTMENT_DEBIT,
          direction:
            body.direction === 'CREDIT' ? LedgerDirection.CREDIT : LedgerDirection.DEBIT,
          amountMinor,
          balanceAfterMinor: newBalance,
          description: body.reason.trim(),
          createdByUserId: actor.userId,
        },
      });

      await tx.customerProfile.update({
        where: { id: body.customerId },
        data: { balanceMinor: newBalance },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FINANCE_WALLET_ADJUSTED',
          entityType: 'CustomerProfile',
          entityId: body.customerId,
          after: { direction: body.direction, amountMinor, newBalance, reason: body.reason },
          reason: body.reason.trim(),
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        ledgerEntryId: entry.id,
        newBalanceMinor: newBalance,
        newBalanceFormatted: formatInrFromMinor(newBalance),
      };
    });
  }

  async listRefunds() {
    const items = await this.prisma.refundRecord.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const customerIds = Array.from(new Set(items.map((r) => r.customerId)));
    const approverIds = Array.from(new Set(items.map((r) => r.approvedByUserId)));

    const [customers, approvers] = await Promise.all([
      customerIds.length > 0
        ? this.prisma.customerProfile.findMany({
            where: { id: { in: customerIds } },
            select: {
              id: true,
              user: { select: { fullName: true, phone: true } },
            },
          })
        : Promise.resolve([]),
      approverIds.length > 0
        ? this.prisma.user.findMany({
            where: { id: { in: approverIds } },
            select: { id: true, fullName: true },
          })
        : Promise.resolve([]),
    ]);

    const customerMap = new Map(
      customers.map((c) => [c.id, { fullName: c.user.fullName, phone: c.user.phone }]),
    );
    const approverMap = new Map(approvers.map((u) => [u.id, u.fullName]));

    return {
      items: items.map((r) => {
        const cust = customerMap.get(r.customerId);
        return {
          ...r,
          customerName: cust?.fullName ?? 'Customer',
          customerPhone: cust?.phone ?? '',
          approvedByName: approverMap.get(r.approvedByUserId) ?? 'Team',
          amountFormatted: formatInrFromMinor(r.amountMinor),
        };
      }),
    };
  }

  async createRefund(
    body: {
      customerId: string;
      orderId?: string;
      ticketId?: string;
      amountMinor: number;
      destination: 'WALLET' | 'ORIGINAL_SOURCE';
      reason: string;
    },
    actor: AuthenticatedUser,
    idempotencyKey: string | undefined,
    req: RequestWithContext,
  ) {
    if (idempotencyKey) {
      const existing = await this.prisma.refundRecord.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { ...existing, amountFormatted: formatInrFromMinor(existing.amountMinor), replayed: true };
      }
    }

    const amountMinor = Math.trunc(body.amountMinor);
    if (amountMinor <= 0) {
      throw new BadRequestException('Refund amount must be positive.');
    }

    return this.prisma.runInTransaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; balance_minor: number }>>(
        Prisma.sql`SELECT id, balance_minor FROM customer_profiles WHERE id = ${body.customerId} AND deleted_at IS NULL FOR UPDATE`,
      );
      if (!locked[0]) {
        throw new NotFoundException('Customer not found.');
      }

      let ledgerEntryId: string | null = null;
      if (body.destination === 'WALLET') {
        const newBalance = locked[0].balance_minor + amountMinor;
        const entry = await tx.ledgerEntry.create({
          data: {
            customerId: body.customerId,
            entryType: LedgerEntryType.REFUND_CREDIT,
            direction: LedgerDirection.CREDIT,
            amountMinor,
            balanceAfterMinor: newBalance,
            addonOrderId: body.orderId ?? null,
            description: `Refund to Wallet: ${body.reason.trim()}`,
            createdByUserId: actor.userId,
          },
        });
        ledgerEntryId = entry.id;
        await tx.customerProfile.update({
          where: { id: body.customerId },
          data: { balanceMinor: newBalance },
        });
      }

      const refund = await tx.refundRecord.create({
        data: {
          customerId: body.customerId,
          orderId: body.orderId ?? null,
          ticketId: body.ticketId ?? null,
          amountMinor,
          destination: body.destination,
          reason: body.reason.trim(),
          approvedByUserId: actor.userId,
          ledgerEntryId,
          idempotencyKey: idempotencyKey ?? null,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'FINANCE_REFUND_PROCESSED',
          entityType: 'RefundRecord',
          entityId: refund.id,
          after: refund,
          reason: body.reason.trim(),
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return { ...refund, amountFormatted: formatInrFromMinor(refund.amountMinor), replayed: false };
    });
  }

  async getFinanceAnalytics() {
    const [ordersByMethod, refunds, handovers, prepaidStats, failedPaymentsCount, totalPaymentsCount] =
      await Promise.all([
        this.prisma.addonOrder.groupBy({
          by: ['paymentMethod'],
          _count: { _all: true },
          _sum: { totalAmountMinor: true },
        }),
        this.prisma.refundRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 200 }),
        this.prisma.codCashHandover.findMany({
          include: { deliveryBoy: { include: { user: { select: { fullName: true } } } } },
          orderBy: { confirmedAt: 'desc' },
          take: 100,
        }),
        this.prisma.customerPrepaidPurchase.aggregate({
          _count: { _all: true },
          _sum: { offerPriceMinor: true, savingsMinor: true, litresIncluded: true },
        }),
        this.prisma.paymentTransaction.count({ where: { status: 'FAILED' } }),
        this.prisma.paymentTransaction.count(),
      ]);

    const refundTotalMinor = refunds.reduce((s, r) => s + r.amountMinor, 0);
    const refundsByReasonMap = new Map<string, { count: number; totalMinor: number }>();
    for (const r of refunds) {
      const key = r.reason.trim().slice(0, 60) || 'Unspecified';
      const cur = refundsByReasonMap.get(key) ?? { count: 0, totalMinor: 0 };
      cur.count += 1;
      cur.totalMinor += r.amountMinor;
      refundsByReasonMap.set(key, cur);
    }

    const varianceByRider = new Map<string, { riderName: string; totalVarianceMinor: number; handovers: number }>();
    for (const h of handovers) {
      const cur = varianceByRider.get(h.deliveryBoyId) ?? {
        riderName: h.deliveryBoy.user.fullName,
        totalVarianceMinor: 0,
        handovers: 0,
      };
      cur.totalVarianceMinor += h.varianceMinor;
      cur.handovers += 1;
      varianceByRider.set(h.deliveryBoyId, cur);
    }

    const paymentFailureRatePct =
      totalPaymentsCount > 0
        ? Number(((failedPaymentsCount / totalPaymentsCount) * 100).toFixed(2))
        : 0;

    return {
      paymentMethodMix: ordersByMethod.map((row) => ({
        method: row.paymentMethod,
        count: row._count._all,
        totalMinor: row._sum.totalAmountMinor ?? 0,
        totalFormatted: formatInrFromMinor(row._sum.totalAmountMinor ?? 0),
      })),
      paymentFailureStats: {
        failedCount: failedPaymentsCount,
        totalCount: totalPaymentsCount,
        failureRatePct: paymentFailureRatePct,
      },
      refundSummary: {
        count: refunds.length,
        totalMinor: refundTotalMinor,
        totalFormatted: formatInrFromMinor(refundTotalMinor),
        byReason: Array.from(refundsByReasonMap.entries()).map(([reason, stats]) => ({
          reason,
          count: stats.count,
          totalMinor: stats.totalMinor,
          totalFormatted: formatInrFromMinor(stats.totalMinor),
        })),
      },
      prepaidSummary: {
        packsSold: prepaidStats._count._all,
        collectedMinor: prepaidStats._sum.offerPriceMinor ?? 0,
        collectedFormatted: formatInrFromMinor(prepaidStats._sum.offerPriceMinor ?? 0),
        customerSavingsMinor: prepaidStats._sum.savingsMinor ?? 0,
        customerSavingsFormatted: formatInrFromMinor(prepaidStats._sum.savingsMinor ?? 0),
        totalLitresBooked: prepaidStats._sum.litresIncluded ?? 0,
      },
      codVarianceByRider: Array.from(varianceByRider.entries()).map(([deliveryBoyId, v]) => ({
        deliveryBoyId,
        ...v,
        totalVarianceFormatted: formatInrFromMinor(v.totalVarianceMinor),
      })),
    };
  }

  // =========================================================================
  // 5. OWNER & VENDOR COMMAND CENTER OVERVIEW
  // =========================================================================
  async getOwnerCommandOverview(searchQuery?: string) {
    const todayYmd = getTodayIst();
    const tomorrowYmd = getTomorrowIst();
    const tomorrowDb = new Date(`${tomorrowYmd}T00:00:00.000Z`);

    const [
      customersCount,
      activePlansCount,
      lowStockProducts,
      allProducts,
      recentOrders,
      walletAgg,
      todayDeliveries,
      heldLeavesTomorrow,
      openTicketsCount,
      rule,
      todayDemand,
      tomorrowDemand,
    ] = await Promise.all([
      this.prisma.customerProfile.count({ where: { deletedAt: null, approvalStatus: 'APPROVED' } }),
      this.prisma.customerMilkPlan.count({ where: { quantity: { gt: 0 } } }),
      this.prisma.addonProduct.findMany({
        where: { isActive: true, deletedAt: null, stockQty: { lte: 10 } },
        orderBy: { stockQty: 'asc' },
        take: 15,
      }),
      this.prisma.addonProduct.findMany({
        where: { deletedAt: null },
        orderBy: { name: 'asc' },
        take: 50,
      }),
      this.prisma.addonOrder.findMany({
        where: searchQuery
          ? {
              OR: [
                { orderNumber: { contains: searchQuery, mode: 'insensitive' } },
                { customer: { user: { phone: { contains: searchQuery } } } },
                { customer: { user: { fullName: { contains: searchQuery, mode: 'insensitive' } } } },
              ],
            }
          : undefined,
        include: {
          customer: { include: { user: { select: { fullName: true, phone: true } } } },
          items: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 15,
      }),
      this.prisma.customerProfile.aggregate({
        where: { deletedAt: null },
        _sum: { balanceMinor: true },
      }),
      this.prisma.dailyDeliveryRecord.groupBy({
        by: ['status'],
        where: { deliveryDate: new Date(`${todayYmd}T00:00:00.000Z`) },
        _count: { _all: true },
      }),
      this.prisma.customerLeaveRange.findMany({
        where: {
          isCancelled: false,
          startDate: { lte: tomorrowDb },
          endDate: { gte: tomorrowDb },
        },
        include: {
          customer: {
            include: { user: { select: { fullName: true, phone: true } } },
          },
        },
        take: 30,
      }),
      this.prisma.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
      this.prisma.operationalRule.findUnique({ where: { id: 'default' } }),
      this.vendorService
        ? this.vendorService.getDemandForDate(todayYmd)
        : Promise.resolve(null),
      this.vendorService
        ? this.vendorService.getDemandForDate(tomorrowYmd)
        : Promise.resolve(null),
    ]);

    const totalSalesMinor = recentOrders
      .filter((o) => o.status !== 'CANCELLED')
      .reduce((s, o) => s + o.totalAmountMinor, 0);

    const deliveredCount =
      todayDeliveries.find((d) => d.status === 'DELIVERED')?._count._all ?? 0;
    const totalTodayDeliveries = Math.max(
      todayDemand?.activeCustomerCount ?? 0,
      todayDeliveries.reduce((s, d) => s + d._count._all, 0),
    );

    return {
      todayYmd,
      tomorrowYmd,
      cutoffHourIst: rule?.cutoffHourIst ?? 19,
      cutoffMinuteIst: rule?.cutoffMinuteIst ?? 0,
      kpis: {
        approvedCustomers: customersCount,
        activeMilkSubscriptions: activePlansCount,
        recentSalesMinor: totalSalesMinor,
        recentSalesFormatted: formatInrFromMinor(totalSalesMinor),
        totalWalletBalanceMinor: walletAgg._sum.balanceMinor ?? 0,
        totalWalletBalanceFormatted: formatInrFromMinor(walletAgg._sum.balanceMinor ?? 0),
        lowStockCount: lowStockProducts.length,
        openTicketsCount,
        todayDeliveredCount: deliveredCount,
        todayTotalScheduled: totalTodayDeliveries,
      },
      tomorrowDemand: tomorrowDemand
        ? {
            date: tomorrowDemand.date,
            totalLitres: tomorrowDemand.totalLitres,
            totalPouches: tomorrowDemand.totalPouches,
            totalVolumeMl: tomorrowDemand.totalVolumeMl,
            baselineLitres: tomorrowDemand.baselineLitres,
            deltaLitres: tomorrowDemand.deltaLitres,
            extraRequestCount: tomorrowDemand.extraRequestCount,
            extraLitres: tomorrowDemand.extraLitres,
            unassignedCustomerCount: tomorrowDemand.unassignedDemand.customerCount,
            unassignedLitres: tomorrowDemand.unassignedDemand.requiredLitres,
            pouchBreakdown: tomorrowDemand.pouchBreakdown,
          }
        : null,
      extraMilkRequestsTomorrow: (tomorrowDemand?.customDemandChanges ?? []).map((item) => ({
        customerId: item.customerId,
        customerName: item.fullName,
        phone: item.phone,
        zoneName: item.zoneName,
        deliveryBoyName: item.deliveryBoyName,
        changeType: item.changeType,
        baselineVolumeMl: item.baselineVolumeMl,
        requestedVolumeMl: item.requestedVolumeMl,
        deltaVolumeMl: item.deltaVolumeMl,
        requestedPouches: item.requestedPouches,
        estimatedAmountFormatted: item.estimatedAmountFormatted,
        pouchBreakdown: item.pouchBreakdown,
      })),
      lowStockProducts: lowStockProducts.map((p) => ({
        id: p.id,
        name: p.name,
        stockQty: p.stockQty,
        unitLabel: p.unitLabel,
      })),
      productMargins: allProducts.map((p) => {
        const marginMinor = Math.max(0, p.priceMinor - p.costPriceMinor);
        const marginPct = p.priceMinor > 0 ? Math.round((marginMinor * 100) / p.priceMinor) : 0;
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          costPriceMinor: p.costPriceMinor,
          costPriceFormatted: formatInrFromMinor(p.costPriceMinor),
          priceMinor: p.priceMinor,
          priceFormatted: formatInrFromMinor(p.priceMinor),
          marginMinor,
          marginFormatted: formatInrFromMinor(marginMinor),
          marginPct,
          stockQty: p.stockQty,
        };
      }),
      heldCustomersTomorrow: heldLeavesTomorrow.map((lv) => ({
        leaveId: lv.id,
        customerId: lv.customerId,
        customerName: lv.customer.user.fullName,
        phone: lv.customer.user.phone,
        reason: lv.reason ?? 'Out of town',
      })),
      recentOrders: recentOrders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer.user.fullName,
        customerPhone: o.customer.user.phone,
        status: o.status,
        paymentMethod: o.paymentMethod,
        totalAmountMinor: o.totalAmountMinor,
        totalAmountFormatted: formatInrFromMinor(o.totalAmountMinor),
        itemCount: o.items.reduce((s, i) => s + i.quantity, 0),
        createdAt: o.createdAt,
      })),
    };
  }

  // =========================================================================
  // 6. SALARIED PAYROLL STATEMENT GENERATOR / ADJUSTER (Finance)
  // =========================================================================
  async applySalaryAdjustments(
    statementId: string,
    body: {
      payableDays?: number;
      workingDays?: number;
      bonusMinor?: number;
      advanceRecoveryMinor?: number;
      shortageDeductionMinor?: number;
      notes?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const stmt = await this.prisma.deliverySalaryStatement.findUnique({
      where: { id: statementId },
      include: { deliveryBoy: true },
    });
    if (!stmt) {
      throw new NotFoundException('Salary statement not found.');
    }
    if (stmt.status === 'PAID') {
      throw new ConflictException('Paid salary rows are immutable.');
    }

    const bonusMinor = body.bonusMinor ?? stmt.bonusMinor;
    const advanceRecoveryMinor = body.advanceRecoveryMinor ?? stmt.advanceRecoveryMinor;
    const shortageDeductionMinor = body.shortageDeductionMinor ?? stmt.shortageDeductionMinor;
    const payableDays = body.payableDays ?? stmt.payableDays;
    const workingDays = body.workingDays ?? stmt.workingDays;

    const grossSalaryMinor =
      stmt.payPlanType === 'SALARIED' || stmt.deliveryBoy.payPlanType === 'SALARIED'
        ? computeSalariedPayrollMinor({
            baseSalaryMinor: stmt.baseSalaryMinor || stmt.deliveryBoy.baseSalaryMinor,
            payableDays,
            workingDays,
            bonusMinor,
            advanceRecoveryMinor,
            shortageDeductionMinor,
          })
        : Math.max(
            0,
            stmt.grossSalaryMinor -
              stmt.bonusMinor +
              stmt.advanceRecoveryMinor +
              stmt.shortageDeductionMinor +
              bonusMinor -
              advanceRecoveryMinor -
              shortageDeductionMinor,
          );

    const updated = await this.prisma.deliverySalaryStatement.update({
      where: { id: statementId },
      data: {
        payableDays,
        workingDays,
        bonusMinor,
        advanceRecoveryMinor,
        shortageDeductionMinor,
        grossSalaryMinor,
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });

    await this.audit.log({
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: 'SALARY_ADJUSTMENT_APPLIED',
      entityType: 'DeliverySalaryStatement',
      entityId: statementId,
      before: stmt,
      after: updated,
      ipAddress: getTrustedClientIp(req),
      userAgent: req.header('user-agent') ?? null,
      requestId: req.requestId,
    });

    return updated;
  }

  async getOwnerHistory(fromDateRaw?: string, toDateRaw?: string) {
    const todayYmd = getTodayIst();
    const ymdRe = /^\d{4}-\d{2}-\d{2}$/;
    const toDate = toDateRaw && ymdRe.test(toDateRaw) ? toDateRaw : todayYmd;

    let fromDate: string;
    if (fromDateRaw && ymdRe.test(fromDateRaw)) {
      fromDate = fromDateRaw;
    } else {
      const toMs = Date.parse(`${toDate}T00:00:00.000Z`);
      const fromMs = toMs - 13 * 86_400_000;
      fromDate = new Date(fromMs).toISOString().slice(0, 10);
    }

    if (fromDate > toDate) {
      throw new BadRequestException('Start date cannot be after end date.');
    }

    const startDb = new Date(`${fromDate}T00:00:00.000Z`);
    const endDb = new Date(`${toDate}T00:00:00.000Z`);
    // IST range bounds for createdAt timestamps (IST is UTC+05:30)
    const startUtc = new Date(Date.parse(`${fromDate}T00:00:00.000Z`) - 330 * 60_000);
    const endUtc = new Date(Date.parse(`${toDate}T23:59:59.999Z`) - 330 * 60_000);

    const [batches, deliveries, leakages, orders] = await Promise.all([
      this.prisma.vendorDailyBatch.findMany({
        where: { supplyDate: { gte: startDb, lte: endDb } },
        select: { supplyDate: true, totalImportedPouches: true, totalImportedVolumeMl: true },
      }),
      this.prisma.dailyDeliveryRecord.findMany({
        where: { deliveryDate: { gte: startDb, lte: endDb }, status: 'DELIVERED' },
        select: {
          deliveryDate: true,
          quantity: true,
          volumeMlSnapshot: true,
          totalAmountMinor: true,
        },
      }),
      this.prisma.leakageClaim.findMany({
        where: { supplyDate: { gte: startDb, lte: endDb }, status: 'APPROVED' },
        select: { supplyDate: true, wastedPouches: true },
      }),
      this.prisma.addonOrder.findMany({
        where: { createdAt: { gte: startUtc, lte: endUtc } },
        include: {
          customer: { include: { user: { select: { fullName: true, phone: true } } } },
          items: { select: { id: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 100,
      }),
    ]);

    const dayMap = new Map<
      string,
      {
        date: string;
        importedPouches: number;
        deliveredPouches: number;
        deliveredVolumeMl: number;
        approvedLeakagePouches: number;
        storeOrdersCount: number;
        storeSalesMinor: number;
        milkRevenueMinor: number;
      }
    >();

    const ensureDay = (dateYmd: string) => {
      let row = dayMap.get(dateYmd);
      if (!row) {
        row = {
          date: dateYmd,
          importedPouches: 0,
          deliveredPouches: 0,
          deliveredVolumeMl: 0,
          approvedLeakagePouches: 0,
          storeOrdersCount: 0,
          storeSalesMinor: 0,
          milkRevenueMinor: 0,
        };
        dayMap.set(dateYmd, row);
      }
      return row;
    };

    // Pre-populate dates in range (up to 90 days) so zero-activity days are visible
    const startMs = Date.parse(`${fromDate}T00:00:00.000Z`);
    const endMs = Date.parse(`${toDate}T00:00:00.000Z`);
    const spanDays = Math.min(90, Math.max(0, Math.round((endMs - startMs) / 86_400_000)));
    for (let i = 0; i <= spanDays; i++) {
      ensureDay(new Date(endMs - i * 86_400_000).toISOString().slice(0, 10));
    }

    for (const b of batches) {
      const ymd = b.supplyDate.toISOString().slice(0, 10);
      ensureDay(ymd).importedPouches += b.totalImportedPouches;
    }

    for (const d of deliveries) {
      const ymd = d.deliveryDate.toISOString().slice(0, 10);
      const row = ensureDay(ymd);
      row.deliveredPouches += d.quantity;
      row.deliveredVolumeMl += d.quantity * d.volumeMlSnapshot;
      row.milkRevenueMinor += d.totalAmountMinor;
    }

    for (const l of leakages) {
      const ymd = l.supplyDate.toISOString().slice(0, 10);
      ensureDay(ymd).approvedLeakagePouches += l.wastedPouches;
    }

    for (const o of orders) {
      if (o.status === 'CANCELLED') continue;
      const istMs = o.createdAt.getTime() + 330 * 60_000;
      const ymd = new Date(istMs).toISOString().slice(0, 10);
      const row = ensureDay(ymd);
      row.storeOrdersCount += 1;
      row.storeSalesMinor += o.totalAmountMinor;
    }

    const dailyRows = Array.from(dayMap.values())
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((r) => ({
        ...r,
        deliveredLitres: Number((r.deliveredVolumeMl / 1000).toFixed(2)),
        storeSalesFormatted: formatInrFromMinor(r.storeSalesMinor),
        milkRevenueFormatted: formatInrFromMinor(r.milkRevenueMinor),
      }));

    const totals = dailyRows.reduce(
      (acc, r) => {
        acc.importedPouches += r.importedPouches;
        acc.deliveredPouches += r.deliveredPouches;
        acc.deliveredVolumeMl += r.deliveredVolumeMl;
        acc.approvedLeakagePouches += r.approvedLeakagePouches;
        acc.storeOrdersCount += r.storeOrdersCount;
        acc.storeSalesMinor += r.storeSalesMinor;
        acc.milkRevenueMinor += r.milkRevenueMinor;
        return acc;
      },
      {
        importedPouches: 0,
        deliveredPouches: 0,
        deliveredVolumeMl: 0,
        approvedLeakagePouches: 0,
        storeOrdersCount: 0,
        storeSalesMinor: 0,
        milkRevenueMinor: 0,
      },
    );

    return {
      fromDate,
      toDate,
      totals: {
        ...totals,
        deliveredLitres: Number((totals.deliveredVolumeMl / 1000).toFixed(2)),
        storeSalesFormatted: formatInrFromMinor(totals.storeSalesMinor),
        milkRevenueFormatted: formatInrFromMinor(totals.milkRevenueMinor),
      },
      dailyRows,
      orders: orders.map((o) => ({
        id: o.id,
        orderNumber: o.orderNumber,
        customerName: o.customer.user.fullName,
        customerPhone: o.customer.user.phone,
        status: o.status,
        paymentMethod: o.paymentMethod,
        totalAmountFormatted: formatInrFromMinor(o.totalAmountMinor),
        itemCount: o.items.length,
        createdAt: o.createdAt,
      })),
    };
  }
}
