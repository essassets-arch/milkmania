import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  CustomerApprovalStatus,
  DeliveryStatus,
  LeakageClaimStatus,
  UserRole,
  VendorProductCategory,
} from '@prisma/client';
import * as argon2 from 'argon2';
import {
  compareIstDates,
  computeZeroZeroReconciliation,
  dbDateToIstString,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  isBeforeCutoffForDeliveryDate,
  istDateToDbDate,
  VENDOR_PRODUCT_CATEGORY_LABELS,
} from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { AuditService } from '../audit/audit.service';
import { EffectiveMilkResolver } from '../calendar/effective-milk.resolver';

@Injectable()
export class VendorService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly resolver: EffectiveMilkResolver,
    private readonly storage: ReceiptStorageService,
  ) {}

  private async resolveActiveVendorId(
    actor: AuthenticatedUser,
    explicitVendorId?: string,
  ): Promise<string> {
    if (actor.role === UserRole.VENDOR) {
      if (!actor.vendorProfileId) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_INACTIVE',
          message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
          userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        });
      }
      return actor.vendorProfileId;
    }

    if (explicitVendorId) {
      const found = await this.prisma.vendorProfile.findFirst({
        where: { id: explicitVendorId, deletedAt: null },
        select: { id: true },
      });
      if (!found) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      return found.id;
    }

    const first = await this.prisma.vendorProfile.findFirst({
      where: { isActive: true, deletedAt: null },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!first) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: 'No active milk vendor is configured yet.',
        userMessage: 'No active milk vendor is configured yet.',
      });
    }
    return first.id;
  }

  private projectSuppliedProducts(
    rows:
      | Array<{
          id: string;
          category: VendorProductCategory;
          productName: string;
          weightLabel: string;
          priceMinor: number;
          sortOrder: number;
        }>
      | undefined,
  ) {
    return (rows ?? []).map((item) => ({
      id: item.id,
      category: item.category,
      categoryLabel: VENDOR_PRODUCT_CATEGORY_LABELS[item.category] ?? item.category,
      productName: item.productName,
      weightLabel: item.weightLabel,
      priceMinor: item.priceMinor,
      priceFormatted: formatInrFromMinor(item.priceMinor),
      sortOrder: item.sortOrder,
    }));
  }

  private resolveMilkRateMinor(
    suppliedProducts:
      | Array<{
          category: VendorProductCategory;
          productName: string;
          weightLabel: string;
          priceMinor: number;
        }>
      | undefined,
    explicitRateMinor: number | undefined,
    fallbackRateMinor: number,
  ): number {
    if (explicitRateMinor !== undefined) {
      return explicitRateMinor;
    }
    if (suppliedProducts && suppliedProducts.length > 0) {
      const milkItems = suppliedProducts.filter((p) => p.category === VendorProductCategory.MILK);
      if (milkItems.length > 0) {
        const oneLitre = milkItems.find((p) =>
          /^1(\.0+)?\s*(l|ltr|litre|liter)$/i.test(p.weightLabel.trim()),
        );
        return (oneLitre ?? milkItems[0]!).priceMinor;
      }
      return 0;
    }
    return fallbackRateMinor;
  }

  async listVendors() {
    const vendors = await this.prisma.vendorProfile.findMany({
      where: { deletedAt: null, user: { deletedAt: null } },
      orderBy: { createdAt: 'asc' },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            isActive: true,
          },
        },
        suppliedProducts: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            category: true,
            productName: true,
            weightLabel: true,
            priceMinor: true,
            sortOrder: true,
          },
        },
      },
    });
    return {
      items: vendors.map((v) => ({
        id: v.id,
        userId: v.userId,
        companyName: v.companyName,
        contactPhone: v.contactPhone,
        ratePerLitreMinor: v.ratePerLitreMinor,
        locationAddress: v.locationAddress,
        latitude: v.latitude,
        longitude: v.longitude,
        notes: v.notes,
        isActive: v.isActive && v.user.isActive,
        fullName: v.user.fullName,
        email: v.user.email,
        phone: v.user.phone,
        suppliedProducts: this.projectSuppliedProducts(v.suppliedProducts),
        createdAt: v.createdAt,
      })),
    };
  }

  async createVendor(
    dto: {
      fullName: string;
      companyName?: string;
      phone: string;
      email?: string;
      password: string;
      ratePerLitreMinor?: number;
      locationAddress?: string;
      latitude?: number | null;
      longitude?: number | null;
      notes?: string;
      suppliedProducts?: Array<{
        category: VendorProductCategory;
        productName: string;
        weightLabel: string;
        priceMinor: number;
      }>;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const phone = normalizePhone(dto.phone);
    const email = dto.email?.trim().toLowerCase() || null;
    const vendorDisplayName = dto.fullName.trim();
    const resolvedCompanyName = dto.companyName?.trim() || vendorDisplayName;
    const normalizedProducts = (dto.suppliedProducts ?? [])
      .map((item, idx) => ({
        category: item.category,
        productName: item.productName.trim(),
        weightLabel: item.weightLabel.trim(),
        priceMinor: item.priceMinor,
        sortOrder: idx,
      }))
      .filter((item) => item.productName.length > 0 && item.weightLabel.length > 0);
    const resolvedMilkRate = this.resolveMilkRateMinor(
      normalizedProducts,
      dto.ratePerLitreMinor,
      5500,
    );

    const hasLat = typeof dto.latitude === 'number' && Number.isFinite(dto.latitude);
    const hasLng = typeof dto.longitude === 'number' && Number.isFinite(dto.longitude);
    if (hasLat !== hasLng) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide both latitude and longitude, or leave both empty.',
        userMessage: 'Please provide both latitude and longitude, or leave both empty.',
      });
    }

    const existing = await this.prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ phone }, ...(email ? [{ email }] : [])],
      },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException({
        code: 'CONFLICT',
        message: getPlainErrorMessage('CONFLICT'),
        userMessage: getPlainErrorMessage('CONFLICT'),
      });
    }

    const passwordHash = await argon2.hash(dto.password, ARGON2_OPTIONS);
    const created = await this.prisma.runInTransaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          role: UserRole.VENDOR,
          fullName: vendorDisplayName,
          phone,
          email,
          passwordHash,
          isActive: true,
        },
      });
      const profile = await tx.vendorProfile.create({
        data: {
          userId: user.id,
          companyName: resolvedCompanyName,
          contactPhone: phone,
          ratePerLitreMinor: resolvedMilkRate,
          locationAddress: dto.locationAddress?.trim() || null,
          latitude: hasLat ? dto.latitude! : null,
          longitude: hasLng ? dto.longitude! : null,
          notes: dto.notes?.trim() || null,
          isActive: true,
        },
      });
      const savedProducts: Array<{
        id: string;
        category: VendorProductCategory;
        productName: string;
        weightLabel: string;
        priceMinor: number;
        sortOrder: number;
      }> = [];
      if (
        normalizedProducts.length > 0 &&
        typeof tx.vendorSuppliedProduct?.create === 'function'
      ) {
        for (const item of normalizedProducts) {
          const row = await tx.vendorSuppliedProduct.create({
            data: {
              vendorId: profile.id,
              category: item.category,
              productName: item.productName,
              weightLabel: item.weightLabel,
              priceMinor: item.priceMinor,
              sortOrder: item.sortOrder,
              isActive: true,
            },
          });
          savedProducts.push(row);
        }
      }
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_CREATED',
          entityType: 'VendorProfile',
          entityId: profile.id,
          after: {
            vendorName: user.fullName,
            companyName: profile.companyName,
            phone,
            email,
            locationAddress: profile.locationAddress,
            suppliedProductsCount: savedProducts.length,
            suppliedCategories: Array.from(new Set(savedProducts.map((p) => p.category))),
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );
      return { user, profile, savedProducts };
    });

    return {
      id: created.profile.id,
      userId: created.user.id,
      companyName: created.profile.companyName,
      fullName: created.user.fullName,
      phone: created.user.phone,
      email: created.user.email,
      ratePerLitreMinor: created.profile.ratePerLitreMinor,
      locationAddress: created.profile.locationAddress,
      latitude: created.profile.latitude,
      longitude: created.profile.longitude,
      notes: created.profile.notes,
      isActive: true,
      suppliedProducts: this.projectSuppliedProducts(created.savedProducts),
    };
  }

  async updateVendor(
    id: string,
    dto: {
      fullName?: string;
      companyName?: string;
      phone?: string;
      email?: string | null;
      password?: string;
      ratePerLitreMinor?: number;
      locationAddress?: string | null;
      latitude?: number | null;
      longitude?: number | null;
      notes?: string | null;
      isActive?: boolean;
      suppliedProducts?: Array<{
        category: VendorProductCategory;
        productName: string;
        weightLabel: string;
        priceMinor: number;
      }>;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.vendorProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: {
        user: {
          select: {
            id: true,
            fullName: true,
            email: true,
            phone: true,
            isActive: true,
          },
        },
        suppliedProducts: {
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: {
            id: true,
            category: true,
            productName: true,
            weightLabel: true,
            priceMinor: true,
            sortOrder: true,
          },
        },
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const nextLat = dto.latitude !== undefined ? dto.latitude : existing.latitude;
    const nextLng = dto.longitude !== undefined ? dto.longitude : existing.longitude;
    const hasLat = typeof nextLat === 'number' && Number.isFinite(nextLat);
    const hasLng = typeof nextLng === 'number' && Number.isFinite(nextLng);
    if (hasLat !== hasLng) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide both latitude and longitude, or clear both.',
        userMessage: 'Please provide both latitude and longitude, or clear both.',
      });
    }

    const nextPhone = dto.phone !== undefined ? normalizePhone(dto.phone) : undefined;
    const nextEmail =
      dto.email === undefined
        ? undefined
        : dto.email === null || dto.email.trim() === ''
          ? null
          : dto.email.trim().toLowerCase();

    if (nextPhone || nextEmail) {
      const clash = await this.prisma.user.findFirst({
        where: {
          deletedAt: null,
          id: { not: existing.userId },
          OR: [
            ...(nextPhone ? [{ phone: nextPhone }] : []),
            ...(nextEmail ? [{ email: { equals: nextEmail, mode: 'insensitive' as const } }] : []),
          ],
        },
        select: { id: true },
      });
      if (clash) {
        throw new ConflictException({
          code: 'CONFLICT',
          message: getPlainErrorMessage('CONFLICT'),
          userMessage: getPlainErrorMessage('CONFLICT'),
        });
      }
    }

    const passwordHash =
      dto.password && dto.password.trim().length > 0
        ? await argon2.hash(dto.password, ARGON2_OPTIONS)
        : undefined;

    const normalizedProducts =
      dto.suppliedProducts !== undefined
        ? dto.suppliedProducts
            .map((item, idx) => ({
              category: item.category,
              productName: item.productName.trim(),
              weightLabel: item.weightLabel.trim(),
              priceMinor: item.priceMinor,
              sortOrder: idx,
            }))
            .filter((item) => item.productName.length > 0 && item.weightLabel.length > 0)
        : undefined;

    const nextCompanyName =
      dto.companyName !== undefined
        ? dto.companyName.trim()
        : dto.fullName !== undefined
          ? dto.fullName.trim()
          : undefined;

    const nextRateMinor =
      dto.ratePerLitreMinor !== undefined
        ? dto.ratePerLitreMinor
        : normalizedProducts !== undefined
          ? this.resolveMilkRateMinor(normalizedProducts, undefined, existing.ratePerLitreMinor)
          : undefined;

    const updated = await this.prisma.runInTransaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: existing.userId },
        data: {
          ...(dto.fullName !== undefined ? { fullName: dto.fullName.trim() } : {}),
          ...(nextPhone !== undefined ? { phone: nextPhone } : {}),
          ...(nextEmail !== undefined ? { email: nextEmail } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      const profile = await tx.vendorProfile.update({
        where: { id: existing.id },
        data: {
          ...(nextCompanyName !== undefined ? { companyName: nextCompanyName } : {}),
          ...(nextPhone !== undefined ? { contactPhone: nextPhone } : {}),
          ...(nextRateMinor !== undefined ? { ratePerLitreMinor: nextRateMinor } : {}),
          ...(dto.locationAddress !== undefined
            ? { locationAddress: dto.locationAddress?.trim() || null }
            : {}),
          ...(dto.latitude !== undefined ? { latitude: dto.latitude } : {}),
          ...(dto.longitude !== undefined ? { longitude: dto.longitude } : {}),
          ...(dto.notes !== undefined ? { notes: dto.notes?.trim() || null } : {}),
          ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
        },
      });

      let savedProducts = existing.suppliedProducts ?? [];
      if (
        normalizedProducts !== undefined &&
        typeof tx.vendorSuppliedProduct?.deleteMany === 'function' &&
        typeof tx.vendorSuppliedProduct?.create === 'function'
      ) {
        await tx.vendorSuppliedProduct.deleteMany({ where: { vendorId: existing.id } });
        savedProducts = [];
        for (const item of normalizedProducts) {
          const row = await tx.vendorSuppliedProduct.create({
            data: {
              vendorId: existing.id,
              category: item.category,
              productName: item.productName,
              weightLabel: item.weightLabel,
              priceMinor: item.priceMinor,
              sortOrder: item.sortOrder,
              isActive: true,
            },
          });
          savedProducts.push(row);
        }
      }

      if (dto.isActive === false || passwordHash !== undefined) {
        await tx.userSession.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: {
            revokedAt: new Date(),
            revokeReason:
              dto.isActive === false ? 'VENDOR_DEACTIVATED' : 'PASSWORD_UPDATED',
          },
        });
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_UPDATED',
          entityType: 'VendorProfile',
          entityId: existing.id,
          before: {
            vendorName: existing.user.fullName,
            companyName: existing.companyName,
            phone: existing.user.phone,
            ratePerLitreMinor: existing.ratePerLitreMinor,
            locationAddress: existing.locationAddress,
            isActive: existing.isActive,
            suppliedProductsCount: existing.suppliedProducts?.length ?? 0,
          },
          after: {
            vendorName: user.fullName,
            companyName: profile.companyName,
            phone: user.phone,
            ratePerLitreMinor: profile.ratePerLitreMinor,
            locationAddress: profile.locationAddress,
            isActive: profile.isActive,
            suppliedProductsCount: savedProducts.length,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return { user, profile, savedProducts };
    });

    return {
      id: updated.profile.id,
      userId: updated.user.id,
      companyName: updated.profile.companyName,
      contactPhone: updated.profile.contactPhone,
      ratePerLitreMinor: updated.profile.ratePerLitreMinor,
      locationAddress: updated.profile.locationAddress,
      latitude: updated.profile.latitude,
      longitude: updated.profile.longitude,
      notes: updated.profile.notes,
      isActive: updated.profile.isActive && updated.user.isActive,
      fullName: updated.user.fullName,
      email: updated.user.email,
      phone: updated.user.phone,
      suppliedProducts: this.projectSuppliedProducts(updated.savedProducts),
      createdAt: updated.profile.createdAt,
    };
  }

  async deleteVendor(
    id: string,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const existing = await this.prisma.vendorProfile.findFirst({
      where: { id, deletedAt: null, user: { deletedAt: null } },
      include: {
        user: { select: { id: true, fullName: true, phone: true } },
      },
    });
    if (!existing) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }

    const now = new Date();
    await this.prisma.runInTransaction(async (tx) => {
      await tx.vendorProfile.update({
        where: { id: existing.id },
        data: { isActive: false, deletedAt: now },
      });
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive: false, deletedAt: now },
      });
      await tx.userSession.updateMany({
        where: { userId: existing.userId, revokedAt: null },
        data: { revokedAt: now, revokeReason: 'VENDOR_DELETED' },
      });
      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_DELETED',
          entityType: 'VendorProfile',
          entityId: existing.id,
          before: {
            companyName: existing.companyName,
            fullName: existing.user.fullName,
            phone: existing.user.phone,
          },
          after: { deleted: true, isActive: false },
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
      message: 'Milk vendor removed.',
    };
  }

  /**
   * Computes exact morning route demand per active delivery boy AND dairy-wide totals for `dateYmd`
   * (reflecting consumer calendar overrides, leaves, zone-linked fallback, unassigned customers,
   * custom/bulk demand deltas, and admin leave substitutions).
   */
  async getDemandForDate(dateYmd?: string) {
    const targetDate = dateYmd ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    const [boys, substitutions, customers, operationalRule] = await Promise.all([
      this.prisma.deliveryBoyProfile.findMany({
        where: { isActive: true, deletedAt: null, user: { isActive: true, deletedAt: null } },
        orderBy: { user: { fullName: 'asc' } },
        select: {
          id: true,
          employeeCode: true,
          user: { select: { fullName: true, phone: true } },
        },
      }),
      this.prisma.deliveryBoyLeaveSubstitution.findMany({
        where: {
          isActive: true,
          startDate: { lte: dbDate },
          endDate: { gte: dbDate },
        },
        select: {
          absentDeliveryBoyId: true,
          substituteDeliveryBoyId: true,
          zoneId: true,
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
          zoneId: true,
          assignedDeliveryBoyId: true,
          addressLine: true,
          pincode: true,
          approvalStatus: true,
          deletedAt: true,
          user: { select: { fullName: true, phone: true } },
          zone: {
            select: {
              id: true,
              name: true,
              assignedDeliveryBoyId: true,
              isActive: true,
              deletedAt: true,
            },
          },
        },
      }),
      typeof this.prisma.operationalRule?.findUnique === 'function'
        ? this.prisma.operationalRule.findUnique({
            where: { id: 'default' },
            select: {
              cutoffHourIst: true,
              cutoffMinuteIst: true,
              cutoffEnabled: true,
            },
          })
        : Promise.resolve(null),
    ]);

    const cutoffHourIst = operationalRule?.cutoffHourIst ?? 19;
    const cutoffMinuteIst = operationalRule?.cutoffMinuteIst ?? 0;
    const cutoffEnabled = operationalRule?.cutoffEnabled ?? true;
    const cutoffLabel = `${String(cutoffHourIst).padStart(2, '0')}:${String(cutoffMinuteIst).padStart(2, '0')} IST`;
    const isLockedForDate = cutoffEnabled
      ? !isBeforeCutoffForDeliveryDate(targetDate, cutoffHourIst, cutoffMinuteIst)
      : compareIstDates(targetDate, getTodayIst()) <= 0;

    const fullSubMap = new Map<string, string>();
    const zoneSubMap = new Map<string, string>();
    for (const s of substitutions) {
      if (s.zoneId) {
        zoneSubMap.set(`${s.absentDeliveryBoyId}::${s.zoneId}`, s.substituteDeliveryBoyId);
      } else {
        fullSubMap.set(s.absentDeliveryBoyId, s.substituteDeliveryBoyId);
      }
    }

    const resolvedMap = await this.resolver.resolveForCustomersOnDate(
      targetDate,
      customers.map((c) => ({
        id: c.id,
        approvalStatus: c.approvalStatus,
        deletedAt: c.deletedAt,
      })),
    );

    const perBoy = new Map<
      string,
      {
        deliveryBoyId: string;
        fullName: string;
        phone: string;
        employeeCode: string | null;
        activeCustomerCount: number;
        requiredPouches: number;
        requiredVolumeMl: number;
        baselinePouches: number;
        baselineVolumeMl: number;
        extraRequestCount: number;
        extraVolumeMl: number;
        coveringForAbsentBoy: boolean;
        pouchMap: Map<string, { milkPouchId: string; pouchName: string; volumeMl: number; quantity: number }>;
      }
    >();

    for (const b of boys) {
      perBoy.set(b.id, {
        deliveryBoyId: b.id,
        fullName: b.user.fullName,
        phone: b.user.phone,
        employeeCode: b.employeeCode,
        activeCustomerCount: 0,
        requiredPouches: 0,
        requiredVolumeMl: 0,
        baselinePouches: 0,
        baselineVolumeMl: 0,
        extraRequestCount: 0,
        extraVolumeMl: 0,
        coveringForAbsentBoy: substitutions.some(
          (s) => s.substituteDeliveryBoyId === b.id,
        ),
        pouchMap: new Map(),
      });
    }

    const totalPouchMap = new Map<
      string,
      { milkPouchId: string; pouchName: string; volumeMl: number; quantity: number; totalVolumeMl: number }
    >();
    const unassignedPouchMap = new Map<
      string,
      { milkPouchId: string; pouchName: string; volumeMl: number; quantity: number }
    >();
    const unassignedCustomers: Array<{
      customerId: string;
      fullName: string;
      phone: string;
      addressLine: string;
      pincode: string | null;
      zoneName: string | null;
      requiredPouches: number;
      requiredVolumeMl: number;
      baselinePouches: number;
      baselineVolumeMl: number;
      deltaPouches: number;
      deltaVolumeMl: number;
      source: string;
      pouchBreakdown: Array<{ milkPouchId: string; pouchName: string; volumeMl: number; quantity: number }>;
    }> = [];
    const customDemandChanges: Array<{
      customerId: string;
      fullName: string;
      phone: string;
      addressLine: string;
      pincode: string | null;
      zoneName: string | null;
      deliveryBoyId: string | null;
      deliveryBoyName: string | null;
      changeType: 'EXTRA' | 'REDUCED' | 'SKIPPED';
      baselinePouches: number;
      baselineVolumeMl: number;
      requestedPouches: number;
      requestedVolumeMl: number;
      deltaPouches: number;
      deltaVolumeMl: number;
      estimatedAmountMinor: number;
      estimatedAmountFormatted: string;
      pouchBreakdown: Array<{ milkPouchId: string; pouchName: string; volumeMl: number; quantity: number }>;
    }> = [];

    let totalPouches = 0;
    let totalVolumeMl = 0;
    let totalBaselinePouches = 0;
    let totalBaselineVolumeMl = 0;
    let extraRequestCount = 0;
    let extraVolumeMl = 0;
    let pausedCount = 0;
    let activeCustomerCount = 0;
    let unassignedPouches = 0;
    let unassignedVolumeMl = 0;

    for (const c of customers) {
      const resolved = resolvedMap.get(c.id);
      if (!resolved) continue;

      const activeZone =
        c.zone && c.zone.isActive && c.zone.deletedAt === null ? c.zone : null;
      const primaryBoyId =
        c.assignedDeliveryBoyId ?? activeZone?.assignedDeliveryBoyId ?? null;
      const effectiveZoneId = c.zoneId ?? activeZone?.id ?? null;
      const effectiveBoyId = primaryBoyId
        ? ((effectiveZoneId
            ? zoneSubMap.get(`${primaryBoyId}::${effectiveZoneId}`)
            : undefined) ??
            fullSubMap.get(primaryBoyId) ??
            primaryBoyId)
        : null;
      const bucket = effectiveBoyId ? perBoy.get(effectiveBoyId) : undefined;

      const baselinePouches = resolved.baselinePouches ?? 0;
      const baselineLitresMl = resolved.baselineLitresMl ?? 0;
      const deltaPouches = resolved.deltaPouches ?? resolved.totalPouches - baselinePouches;
      const deltaLitresMl = resolved.deltaLitresMl ?? resolved.totalLitresMl - baselineLitresMl;

      totalBaselinePouches += baselinePouches;
      totalBaselineVolumeMl += baselineLitresMl;
      if (bucket) {
        bucket.baselinePouches += baselinePouches;
        bucket.baselineVolumeMl += baselineLitresMl;
      }

      if (resolved.onLeave) {
        pausedCount += 1;
        continue;
      }

      const isCustomOverride =
        resolved.source === 'OVERRIDE' && (deltaLitresMl !== 0 || deltaPouches !== 0);
      if (isCustomOverride) {
        const changeType: 'EXTRA' | 'REDUCED' | 'SKIPPED' =
          deltaLitresMl > 0 || (deltaLitresMl === 0 && deltaPouches > 0)
            ? 'EXTRA'
            : resolved.totalLitresMl === 0
              ? 'SKIPPED'
              : 'REDUCED';

        if (changeType === 'EXTRA') {
          extraRequestCount += 1;
          extraVolumeMl += Math.max(0, deltaLitresMl);
          if (bucket) {
            bucket.extraRequestCount += 1;
            bucket.extraVolumeMl += Math.max(0, deltaLitresMl);
          }
        }

        customDemandChanges.push({
          customerId: c.id,
          fullName: c.user.fullName,
          phone: c.user.phone,
          addressLine: c.addressLine,
          pincode: c.pincode ?? null,
          zoneName: activeZone?.name ?? null,
          deliveryBoyId: bucket?.deliveryBoyId ?? null,
          deliveryBoyName: bucket?.fullName ?? null,
          changeType,
          baselinePouches,
          baselineVolumeMl: baselineLitresMl,
          requestedPouches: resolved.totalPouches,
          requestedVolumeMl: resolved.totalLitresMl,
          deltaPouches,
          deltaVolumeMl: deltaLitresMl,
          estimatedAmountMinor: resolved.estimatedAmountMinor,
          estimatedAmountFormatted: formatInrFromMinor(resolved.estimatedAmountMinor),
          pouchBreakdown: resolved.items
            .filter((item) => item.quantity > 0)
            .map((item) => ({
              milkPouchId: item.milkPouchId,
              pouchName: item.pouchName,
              volumeMl: item.volumeMl,
              quantity: item.quantity,
            })),
        });
      }

      if (!resolved.isDeliverable || resolved.totalLitresMl <= 0) {
        continue;
      }

      activeCustomerCount += 1;
      totalPouches += resolved.totalPouches;
      totalVolumeMl += resolved.totalLitresMl;

      for (const item of resolved.items) {
        if (item.quantity <= 0) continue;
        const agg = totalPouchMap.get(item.milkPouchId);
        if (agg) {
          agg.quantity += item.quantity;
          agg.totalVolumeMl += item.totalVolumeMl;
        } else {
          totalPouchMap.set(item.milkPouchId, {
            milkPouchId: item.milkPouchId,
            pouchName: item.pouchName,
            volumeMl: item.volumeMl,
            quantity: item.quantity,
            totalVolumeMl: item.totalVolumeMl,
          });
        }
      }

      if (bucket) {
        bucket.activeCustomerCount += 1;
        bucket.requiredPouches += resolved.totalPouches;
        bucket.requiredVolumeMl += resolved.totalLitresMl;
        for (const item of resolved.items) {
          if (item.quantity <= 0) continue;
          const prev = bucket.pouchMap.get(item.milkPouchId);
          if (prev) {
            prev.quantity += item.quantity;
          } else {
            bucket.pouchMap.set(item.milkPouchId, {
              milkPouchId: item.milkPouchId,
              pouchName: item.pouchName,
              volumeMl: item.volumeMl,
              quantity: item.quantity,
            });
          }
        }
      } else {
        unassignedPouches += resolved.totalPouches;
        unassignedVolumeMl += resolved.totalLitresMl;
        for (const item of resolved.items) {
          if (item.quantity <= 0) continue;
          const prev = unassignedPouchMap.get(item.milkPouchId);
          if (prev) {
            prev.quantity += item.quantity;
          } else {
            unassignedPouchMap.set(item.milkPouchId, {
              milkPouchId: item.milkPouchId,
              pouchName: item.pouchName,
              volumeMl: item.volumeMl,
              quantity: item.quantity,
            });
          }
        }
        unassignedCustomers.push({
          customerId: c.id,
          fullName: c.user.fullName,
          phone: c.user.phone,
          addressLine: c.addressLine,
          pincode: c.pincode ?? null,
          zoneName: activeZone?.name ?? null,
          requiredPouches: resolved.totalPouches,
          requiredVolumeMl: resolved.totalLitresMl,
          baselinePouches,
          baselineVolumeMl: baselineLitresMl,
          deltaPouches,
          deltaVolumeMl: deltaLitresMl,
          source: resolved.source,
          pouchBreakdown: resolved.items
            .filter((item) => item.quantity > 0)
            .map((item) => ({
              milkPouchId: item.milkPouchId,
              pouchName: item.pouchName,
              volumeMl: item.volumeMl,
              quantity: item.quantity,
            })),
        });
      }
    }

    customDemandChanges.sort((a, b) => {
      if (b.deltaVolumeMl !== a.deltaVolumeMl) {
        return b.deltaVolumeMl - a.deltaVolumeMl;
      }
      return a.fullName.localeCompare(b.fullName);
    });
    unassignedCustomers.sort((a, b) => {
      if (b.requiredVolumeMl !== a.requiredVolumeMl) {
        return b.requiredVolumeMl - a.requiredVolumeMl;
      }
      return a.fullName.localeCompare(b.fullName);
    });

    const items = Array.from(perBoy.values()).map(({ pouchMap, ...rest }) => ({
      ...rest,
      requiredLitres: Number((rest.requiredVolumeMl / 1000).toFixed(2)),
      deltaPouches: rest.requiredPouches - rest.baselinePouches,
      deltaVolumeMl: rest.requiredVolumeMl - rest.baselineVolumeMl,
      pouchBreakdown: Array.from(pouchMap.values()).sort(
        (a, b) => a.volumeMl - b.volumeMl,
      ),
    }));

    const deltaPouches = totalPouches - totalBaselinePouches;
    const deltaVolumeMl = totalVolumeMl - totalBaselineVolumeMl;
    const pouchBreakdown = Array.from(totalPouchMap.values()).sort(
      (a, b) => a.volumeMl - b.volumeMl || a.pouchName.localeCompare(b.pouchName),
    );

    return {
      date: targetDate,
      cutoff: {
        cutoffHourIst,
        cutoffMinuteIst,
        cutoffEnabled,
        cutoffLabel,
        isLockedForDate,
      },
      activeCustomerCount,
      pausedCount,
      totalPouches,
      totalVolumeMl,
      totalLitres: Number((totalVolumeMl / 1000).toFixed(2)),
      baselinePouches: totalBaselinePouches,
      baselineVolumeMl: totalBaselineVolumeMl,
      baselineLitres: Number((totalBaselineVolumeMl / 1000).toFixed(2)),
      deltaPouches,
      deltaVolumeMl,
      deltaLitres: Number((deltaVolumeMl / 1000).toFixed(2)),
      extraRequestCount,
      extraVolumeMl,
      extraLitres: Number((extraVolumeMl / 1000).toFixed(2)),
      pouchBreakdown,
      unassignedDemand: {
        customerCount: unassignedCustomers.length,
        requiredPouches: unassignedPouches,
        requiredVolumeMl: unassignedVolumeMl,
        requiredLitres: Number((unassignedVolumeMl / 1000).toFixed(2)),
        pouchBreakdown: Array.from(unassignedPouchMap.values()).sort(
          (a, b) => a.volumeMl - b.volumeMl,
        ),
        customers: unassignedCustomers,
      },
      customDemandChanges,
      deliveryBoys: items,
    };
  }

  async upsertDailyBatch(
    dto: {
      supplyDate: string;
      totalImportedPouches: number;
      totalImportedVolumeMl?: number;
      vendorId?: string;
      notes?: string;
    },
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const vendorId = await this.resolveActiveVendorId(actor, dto.vendorId);
    const dbDate = istDateToDbDate(dto.supplyDate);
    const volumeMl = dto.totalImportedVolumeMl ?? dto.totalImportedPouches * 1000;

    const batch = await this.prisma.runInTransaction(async (tx) => {
      const existing = await tx.vendorDailyBatch.findUnique({
        where: { vendorId_supplyDate: { vendorId, supplyDate: dbDate } },
        include: {
          allocations: { select: { allocatedPouches: true, allocatedVolumeMl: true } },
        },
      });

      if (existing) {
        const allocatedSum = existing.allocations.reduce(
          (s, a) => s + a.allocatedPouches,
          0,
        );
        const allocatedVolumeSum = existing.allocations.reduce(
          (s, a) => s + (a.allocatedVolumeMl || a.allocatedPouches * 1000),
          0,
        );
        if (dto.totalImportedPouches < allocatedSum || volumeMl < allocatedVolumeSum) {
          throw new BadRequestException({
            code: 'ALLOCATION_EXCEEDS_BATCH',
            message: getPlainErrorMessage('ALLOCATION_EXCEEDS_BATCH'),
            userMessage: getPlainErrorMessage('ALLOCATION_EXCEEDS_BATCH'),
          });
        }
      }

      const saved = await tx.vendorDailyBatch.upsert({
        where: { vendorId_supplyDate: { vendorId, supplyDate: dbDate } },
        update: {
          totalImportedPouches: dto.totalImportedPouches,
          totalImportedVolumeMl: volumeMl,
          notes: dto.notes?.trim() || null,
        },
        create: {
          vendorId,
          supplyDate: dbDate,
          totalImportedPouches: dto.totalImportedPouches,
          totalImportedVolumeMl: volumeMl,
          notes: dto.notes?.trim() || null,
        },
      });

      // Auto-sync into IncomingMilkSupply so Admin Overview, /supply, and Finance Supply Cost stay live
      const vendorProfile = await tx.vendorProfile.findUnique({
        where: { id: vendorId },
        select: { companyName: true, ratePerLitreMinor: true },
      });
      if (vendorProfile && volumeMl > 0) {
        const ratePerLitreMinor = vendorProfile.ratePerLitreMinor ?? 5500;
        const computedCostMinor = Math.max(
          0,
          Math.round((volumeMl * ratePerLitreMinor) / 1000),
        );
        const syncedNotes = `Synced from Vendor Portal (${saved.totalImportedPouches} pouches)${saved.notes ? ` — ${saved.notes}` : ''}`;

        const existingSupply = await tx.incomingMilkSupply.findFirst({
          where: {
            supplyDate: dbDate,
            supplierName: vendorProfile.companyName,
            deletedAt: null,
            notes: { startsWith: 'Synced from Vendor Portal' },
          },
          select: { id: true },
        });

        if (existingSupply) {
          await tx.incomingMilkSupply.update({
            where: { id: existingSupply.id },
            data: {
              volumeMl,
              costMinor: computedCostMinor,
              notes: syncedNotes,
              recordedByUserId: actor.userId,
            },
          });
        } else {
          await tx.incomingMilkSupply.create({
            data: {
              supplyDate: dbDate,
              supplierName: vendorProfile.companyName,
              volumeMl,
              costMinor: computedCostMinor,
              notes: syncedNotes,
              recordedByUserId: actor.userId,
            },
          });
        }
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_DAILY_BATCH_UPSERTED',
          entityType: 'VendorDailyBatch',
          entityId: saved.id,
          after: {
            supplyDate: dto.supplyDate,
            totalImportedPouches: saved.totalImportedPouches,
            totalImportedVolumeMl: saved.totalImportedVolumeMl,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return saved;
    });

    return {
      id: batch.id,
      vendorId: batch.vendorId,
      supplyDate: dbDateToIstString(batch.supplyDate),
      totalImportedPouches: batch.totalImportedPouches,
      totalImportedVolumeMl: batch.totalImportedVolumeMl,
      notes: batch.notes,
    };
  }

  async setBatchAllocations(
    batchId: string,
    allocations: Array<{
      deliveryBoyId: string;
      allocatedPouches: number;
      allocatedVolumeMl?: number;
      notes?: string;
    }>,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const result = await this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM vendor_daily_batches WHERE id = ${batchId} FOR UPDATE
      `;

      const batch = await tx.vendorDailyBatch.findUnique({
        where: { id: batchId },
      });
      if (!batch) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }

      if (
        actor.role === UserRole.VENDOR &&
        actor.vendorProfileId !== batch.vendorId
      ) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: getPlainErrorMessage('FORBIDDEN'),
          userMessage: getPlainErrorMessage('FORBIDDEN'),
        });
      }

      const seen = new Set<string>();
      let totalRequested = 0;
      let totalRequestedVolumeMl = 0;
      for (const item of allocations) {
        if (seen.has(item.deliveryBoyId)) {
          throw new BadRequestException({
            code: 'VALIDATION_ERROR',
            message: 'Each delivery partner can only appear once.',
            userMessage: 'Each delivery partner can only appear once.',
          });
        }
        seen.add(item.deliveryBoyId);
        totalRequested += item.allocatedPouches;
        totalRequestedVolumeMl +=
          item.allocatedVolumeMl !== undefined
            ? item.allocatedVolumeMl
            : item.allocatedPouches * 1000;
      }

      if (
        totalRequested > batch.totalImportedPouches ||
        totalRequestedVolumeMl > batch.totalImportedVolumeMl
      ) {
        throw new BadRequestException({
          code: 'ALLOCATION_EXCEEDS_BATCH',
          message: getPlainErrorMessage('ALLOCATION_EXCEEDS_BATCH'),
          userMessage: getPlainErrorMessage('ALLOCATION_EXCEEDS_BATCH'),
        });
      }

      const boyIds = Array.from(seen);
      if (boyIds.length > 0) {
        const validBoys = await tx.deliveryBoyProfile.findMany({
          where: { id: { in: boyIds }, deletedAt: null },
          select: { id: true },
        });
        if (validBoys.length !== boyIds.length) {
          throw new BadRequestException({
            code: 'INVALID_REFERENCE',
            message: getPlainErrorMessage('INVALID_REFERENCE'),
            userMessage: getPlainErrorMessage('INVALID_REFERENCE'),
          });
        }
      }

      const savedRows = [];
      for (const item of allocations) {
        const volMl =
          item.allocatedVolumeMl !== undefined
            ? item.allocatedVolumeMl
            : item.allocatedPouches * 1000;
        const row = await tx.vendorBoyAllocation.upsert({
          where: {
            batchId_deliveryBoyId: {
              batchId: batch.id,
              deliveryBoyId: item.deliveryBoyId,
            },
          },
          update: {
            allocatedPouches: item.allocatedPouches,
            allocatedVolumeMl: volMl,
            notes: item.notes?.trim() || null,
          },
          create: {
            batchId: batch.id,
            deliveryBoyId: item.deliveryBoyId,
            supplyDate: batch.supplyDate,
            allocatedPouches: item.allocatedPouches,
            allocatedVolumeMl: volMl,
            notes: item.notes?.trim() || null,
          },
        });
        // Auto-attach any standalone leakage claims reported earlier by this partner on this date
        if (typeof tx.leakageClaim?.updateMany === 'function') {
          await tx.leakageClaim.updateMany({
            where: {
              deliveryBoyId: item.deliveryBoyId,
              supplyDate: batch.supplyDate,
              allocationId: null,
            },
            data: { allocationId: row.id },
          });
        }
        savedRows.push(row);
      }

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_ALLOCATIONS_SAVED',
          entityType: 'VendorDailyBatch',
          entityId: batch.id,
          after: {
            totalAllocatedPouches: totalRequested,
            unallocatedPouches: batch.totalImportedPouches - totalRequested,
            boyCount: savedRows.length,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return {
        batchId: batch.id,
        supplyDate: dbDateToIstString(batch.supplyDate),
        totalImportedPouches: batch.totalImportedPouches,
        totalAllocatedPouches: totalRequested,
        unallocatedPouches: batch.totalImportedPouches - totalRequested,
        allocations: savedRows,
      };
    });

    return result;
  }

  async updateReturnedPouches(
    allocationId: string,
    returnedPouches: number,
    notes: string | undefined,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      const alloc = await tx.vendorBoyAllocation.findUnique({
        where: { id: allocationId },
        include: { batch: true },
      });
      if (!alloc) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      if (
        actor.role === UserRole.VENDOR &&
        actor.vendorProfileId !== alloc.batch.vendorId
      ) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: getPlainErrorMessage('FORBIDDEN'),
          userMessage: getPlainErrorMessage('FORBIDDEN'),
        });
      }
      if (returnedPouches > alloc.allocatedPouches) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Returned pouches cannot exceed assigned pouches.',
          userMessage: 'Returned pouches cannot exceed assigned pouches.',
        });
      }

      const row = await tx.vendorBoyAllocation.update({
        where: { id: allocationId },
        data: {
          returnedPouches,
          ...(notes !== undefined ? { notes: notes.trim() || null } : {}),
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action: 'VENDOR_RETURNED_POUCHES_UPDATED',
          entityType: 'VendorBoyAllocation',
          entityId: allocationId,
          before: { returnedPouches: alloc.returnedPouches },
          after: { returnedPouches },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return row;
    });

    return updated;
  }

  /**
   * Exact 0-0 Daily Reconciliation Sheet across Vendor batches, Delivery Boy allocations,
   * actual delivered pouches, camera-verified leakage claims, and returned pouches.
   */
  async getReconciliation(dateYmd: string | undefined, actor: AuthenticatedUser) {
    const targetDate = dateYmd ?? getTodayIst();
    const dbDate = istDateToDbDate(targetDate);

    const batchWhere =
      actor.role === UserRole.VENDOR && actor.vendorProfileId
        ? { supplyDate: dbDate, vendorId: actor.vendorProfileId }
        : { supplyDate: dbDate };

    const [batches, deliveredRecords, standaloneClaims] = await Promise.all([
      this.prisma.vendorDailyBatch.findMany({
        where: batchWhere,
        include: {
          vendor: {
            select: { id: true, companyName: true, contactPhone: true },
          },
          allocations: {
            include: {
              deliveryBoy: {
                select: {
                  id: true,
                  employeeCode: true,
                  user: { select: { fullName: true, phone: true } },
                },
              },
              leakageClaims: {
                orderBy: { createdAt: 'desc' },
                include: {
                  reviewedByUser: { select: { id: true, fullName: true } },
                },
              },
            },
            orderBy: { deliveryBoy: { user: { fullName: 'asc' } } },
          },
        },
      }),
      this.prisma.dailyDeliveryRecord.findMany({
        where: {
          deliveryDate: dbDate,
          status: DeliveryStatus.DELIVERED,
        },
        select: {
          deliveryBoyId: true,
          actualDeliveredByBoyId: true,
          quantity: true,
          volumeMlSnapshot: true,
        },
      }),
      typeof this.prisma.leakageClaim?.findMany === 'function'
        ? this.prisma.leakageClaim.findMany({
            where: {
              supplyDate: dbDate,
              allocationId: null,
            },
            orderBy: { createdAt: 'desc' },
            include: {
              deliveryBoy: {
                select: {
                  id: true,
                  employeeCode: true,
                  user: { select: { fullName: true, phone: true } },
                },
              },
              reviewedByUser: { select: { id: true, fullName: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    const deliveredPouchesByBoy = new Map<string, number>();
    for (const rec of deliveredRecords) {
      const boyId = rec.actualDeliveredByBoyId ?? rec.deliveryBoyId;
      deliveredPouchesByBoy.set(
        boyId,
        (deliveredPouchesByBoy.get(boyId) ?? 0) + rec.quantity,
      );
    }

    let totalImportedPouches = 0;
    let totalImportedVolumeMl = 0;
    let totalAllocatedPouches = 0;
    let totalAllocatedVolumeMl = 0;
    let totalDeliveredPouches = 0;
    let totalApprovedLeakage = 0;
    let totalPendingLeakage = 0;
    let totalReturnedPouches = 0;

    const boySheets = [];
    const pendingClaims = [];

    for (const batch of batches) {
      totalImportedPouches += batch.totalImportedPouches;
      totalImportedVolumeMl += batch.totalImportedVolumeMl;
      for (const alloc of batch.allocations) {
        const allocVolMl =
          alloc.allocatedVolumeMl > 0
            ? alloc.allocatedVolumeMl
            : alloc.allocatedPouches * 1000;
        const deliveredPouches =
          deliveredPouchesByBoy.get(alloc.deliveryBoyId) ?? 0;
        let approvedLeakage = 0;
        let pendingLeakage = 0;

        for (const claim of alloc.leakageClaims) {
          if (claim.status === LeakageClaimStatus.APPROVED) {
            approvedLeakage += claim.wastedPouches;
          } else if (claim.status === LeakageClaimStatus.PENDING_REVIEW) {
            pendingLeakage += claim.wastedPouches;
            pendingClaims.push({
              id: claim.id,
              allocationId: alloc.id,
              deliveryBoyId: alloc.deliveryBoyId,
              deliveryBoyName: alloc.deliveryBoy.user.fullName,
              supplyDate: dbDateToIstString(claim.supplyDate),
              wastedPouches: claim.wastedPouches,
              capturedAt: claim.capturedAt,
              captureLatitude: claim.captureLatitude,
              captureLongitude: claim.captureLongitude,
              notes: claim.notes,
              status: claim.status,
              photoUrl: `/api/v1/vendor/leakage/${claim.id}/photo`,
              createdAt: claim.createdAt,
            });
          }
        }

        const recon = computeZeroZeroReconciliation({
          allocatedPouches: alloc.allocatedPouches,
          deliveredPouches,
          approvedLeakagePouches: approvedLeakage,
          pendingLeakagePouches: pendingLeakage,
          returnedPouches: alloc.returnedPouches,
        });

        totalAllocatedPouches += recon.allocatedPouches;
        totalAllocatedVolumeMl += allocVolMl;
        totalDeliveredPouches += recon.deliveredPouches;
        totalApprovedLeakage += recon.approvedLeakagePouches;
        totalPendingLeakage += recon.pendingLeakagePouches;
        totalReturnedPouches += recon.returnedPouches;

        boySheets.push({
          allocationId: alloc.id,
          batchId: batch.id,
          vendorName: batch.vendor.companyName,
          deliveryBoyId: alloc.deliveryBoyId,
          deliveryBoyName: alloc.deliveryBoy.user.fullName,
          employeeCode: alloc.deliveryBoy.employeeCode,
          allocatedVolumeMl: allocVolMl,
          allocatedLitres: Number((allocVolMl / 1000).toFixed(2)),
          ...recon,
          claims: alloc.leakageClaims.map((c) => ({
            id: c.id,
            wastedPouches: c.wastedPouches,
            status: c.status,
            capturedAt: c.capturedAt,
            notes: c.notes,
            reviewNote: c.reviewNote,
            reviewedByName: c.reviewedByUser?.fullName ?? null,
            reviewedAt: c.reviewedAt,
            photoUrl: `/api/v1/vendor/leakage/${c.id}/photo`,
          })),
        });
      }
    }

    // Include standalone leakage claims submitted before a vendor dispatch allocation was logged
    if (standaloneClaims.length > 0) {
      const standaloneByBoy = new Map<string, typeof standaloneClaims>();
      for (const claim of standaloneClaims) {
        const list = standaloneByBoy.get(claim.deliveryBoyId) ?? [];
        list.push(claim);
        standaloneByBoy.set(claim.deliveryBoyId, list);
      }

      for (const [boyId, claims] of standaloneByBoy.entries()) {
        const firstBoy = claims[0]!.deliveryBoy;
        let approvedLeakage = 0;
        let pendingLeakage = 0;

        for (const claim of claims) {
          if (claim.status === LeakageClaimStatus.APPROVED) {
            approvedLeakage += claim.wastedPouches;
          } else if (claim.status === LeakageClaimStatus.PENDING_REVIEW) {
            pendingLeakage += claim.wastedPouches;
            pendingClaims.push({
              id: claim.id,
              allocationId: null,
              deliveryBoyId: boyId,
              deliveryBoyName: firstBoy.user.fullName,
              supplyDate: dbDateToIstString(claim.supplyDate),
              wastedPouches: claim.wastedPouches,
              capturedAt: claim.capturedAt,
              captureLatitude: claim.captureLatitude,
              captureLongitude: claim.captureLongitude,
              notes: claim.notes,
              status: claim.status,
              photoUrl: `/api/v1/vendor/leakage/${claim.id}/photo`,
              createdAt: claim.createdAt,
            });
          }
        }

        totalApprovedLeakage += approvedLeakage;
        totalPendingLeakage += pendingLeakage;

        const existingSheet = boySheets.find((s) => s.deliveryBoyId === boyId);
        if (!existingSheet) {
          const deliveredPouches = deliveredPouchesByBoy.get(boyId) ?? 0;
          const recon = computeZeroZeroReconciliation({
            allocatedPouches: 0,
            deliveredPouches,
            approvedLeakagePouches: approvedLeakage,
            pendingLeakagePouches: pendingLeakage,
            returnedPouches: 0,
          });
          boySheets.push({
            allocationId: `standalone_${boyId}`,
            batchId: '',
            vendorName: 'Pending vendor dispatch',
            deliveryBoyId: boyId,
            deliveryBoyName: firstBoy.user.fullName,
            employeeCode: firstBoy.employeeCode,
            allocatedVolumeMl: 0,
            allocatedLitres: 0,
            ...recon,
            claims: claims.map((c) => ({
              id: c.id,
              wastedPouches: c.wastedPouches,
              status: c.status,
              capturedAt: c.capturedAt,
              notes: c.notes,
              reviewNote: c.reviewNote,
              reviewedByName: c.reviewedByUser?.fullName ?? null,
              reviewedAt: c.reviewedAt,
              photoUrl: `/api/v1/vendor/leakage/${c.id}/photo`,
            })),
          });
        }
      }
    }

    const overall = computeZeroZeroReconciliation({
      allocatedPouches: totalAllocatedPouches,
      deliveredPouches: totalDeliveredPouches,
      approvedLeakagePouches: totalApprovedLeakage,
      pendingLeakagePouches: totalPendingLeakage,
      returnedPouches: totalReturnedPouches,
    });

    return {
      date: targetDate,
      batches: batches.map((b) => ({
        id: b.id,
        vendorId: b.vendorId,
        vendorName: b.vendor.companyName,
        supplyDate: dbDateToIstString(b.supplyDate),
        totalImportedPouches: b.totalImportedPouches,
        totalImportedVolumeMl: b.totalImportedVolumeMl,
        notes: b.notes,
      })),
      totals: {
        totalImportedPouches,
        totalImportedVolumeMl,
        totalImportedLitres: Number((totalImportedVolumeMl / 1000).toFixed(2)),
        allocatedVolumeMl: totalAllocatedVolumeMl,
        allocatedLitres: Number((totalAllocatedVolumeMl / 1000).toFixed(2)),
        unallocatedPouches: Math.max(0, totalImportedPouches - totalAllocatedPouches),
        unallocatedVolumeMl: Math.max(0, totalImportedVolumeMl - totalAllocatedVolumeMl),
        unallocatedLitres: Number(
          (Math.max(0, totalImportedVolumeMl - totalAllocatedVolumeMl) / 1000).toFixed(2),
        ),
        ...overall,
      },
      boySheets,
      pendingClaims,
    };
  }

  async reviewLeakageClaim(
    claimId: string,
    decision: 'APPROVE' | 'REJECT',
    reviewNote: string | undefined,
    actor: AuthenticatedUser,
    req: RequestWithContext,
  ) {
    const updated = await this.prisma.runInTransaction(async (tx) => {
      await tx.$queryRaw`
        SELECT id FROM leakage_claims WHERE id = ${claimId} FOR UPDATE
      `;
      const claim = await tx.leakageClaim.findUnique({
        where: { id: claimId },
        include: { allocation: { include: { batch: true } } },
      });
      if (!claim) {
        throw new NotFoundException({
          code: 'NOT_FOUND',
          message: getPlainErrorMessage('NOT_FOUND'),
          userMessage: getPlainErrorMessage('NOT_FOUND'),
        });
      }
      if (
        actor.role === UserRole.VENDOR &&
        claim.allocation?.batch &&
        actor.vendorProfileId !== claim.allocation.batch.vendorId
      ) {
        throw new ForbiddenException({
          code: 'FORBIDDEN',
          message: getPlainErrorMessage('FORBIDDEN'),
          userMessage: getPlainErrorMessage('FORBIDDEN'),
        });
      }
      if (claim.status !== LeakageClaimStatus.PENDING_REVIEW) {
        throw new ConflictException({
          code: 'LEAKAGE_ALREADY_REVIEWED',
          message: getPlainErrorMessage('LEAKAGE_ALREADY_REVIEWED'),
          userMessage: getPlainErrorMessage('LEAKAGE_ALREADY_REVIEWED'),
        });
      }

      const nextStatus =
        decision === 'APPROVE'
          ? LeakageClaimStatus.APPROVED
          : LeakageClaimStatus.REJECTED;

      const saved = await tx.leakageClaim.update({
        where: { id: claimId },
        data: {
          status: nextStatus,
          reviewedByUserId: actor.userId,
          reviewedAt: new Date(),
          reviewNote: reviewNote?.trim() || null,
        },
      });

      await this.audit.log(
        {
          actorUserId: actor.userId,
          actorRole: actor.role,
          action:
            decision === 'APPROVE'
              ? 'LEAKAGE_CLAIM_APPROVED'
              : 'LEAKAGE_CLAIM_REJECTED',
          entityType: 'LeakageClaim',
          entityId: claimId,
          before: { status: claim.status },
          after: {
            status: saved.status,
            wastedPouches: saved.wastedPouches,
            reviewNote: saved.reviewNote,
          },
          ipAddress: getTrustedClientIp(req),
          userAgent: req.header('user-agent') ?? null,
          requestId: req.requestId,
        },
        tx,
      );

      return saved;
    });

    return updated;
  }

  async getLeakagePhotoFile(claimId: string, actor: AuthenticatedUser) {
    const claim = await this.prisma.leakageClaim.findUnique({
      where: { id: claimId },
      include: { allocation: { include: { batch: true } } },
    });
    if (!claim) {
      throw new NotFoundException({
        code: 'NOT_FOUND',
        message: getPlainErrorMessage('NOT_FOUND'),
        userMessage: getPlainErrorMessage('NOT_FOUND'),
      });
    }
    if (
      actor.role === UserRole.DELIVERY_BOY &&
      actor.deliveryBoyProfileId !== claim.deliveryBoyId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }
    if (
      actor.role === UserRole.VENDOR &&
      claim.allocation?.batch &&
      actor.vendorProfileId !== claim.allocation.batch.vendorId
    ) {
      throw new ForbiddenException({
        code: 'FORBIDDEN',
        message: getPlainErrorMessage('FORBIDDEN'),
        userMessage: getPlainErrorMessage('FORBIDDEN'),
      });
    }

    const { stream, sizeBytes } = await this.storage.openReadStream(
      claim.photoStorageKey,
    );
    return {
      stream,
      sizeBytes,
      mimeType: claim.photoMimeType,
    };
  }
}
