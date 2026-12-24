import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AddonOrderStatus,
  CustomerApprovalStatus,
  CustomerSubmissionSource,
  DeliveryStatus,
  PaymentMethod,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';
import type { Response } from 'express';
import {
  computeCheckoutQuote,
  computeDiscountPercent,
  computePrepaidPackMetrics,
  dbDateToIstString,
  formatInrFromMinor,
  getPlainErrorMessage,
  getTodayIst,
  PRODUCT_CATEGORY_LABELS,
  ROLE_LABELS,
} from '@milkmania/shared';
import { ARGON2_OPTIONS } from '../../common/constants/auth.constants';
import { CaptchaService } from '../../common/captcha/captcha.service';
import type { AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PrismaService } from '../../common/prisma/prisma.service';
import { LoginLockoutService } from '../../common/redis/login-lockout.service';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { normalizePhone } from '../../common/utils/phone.util';
import { AuthService } from '../auth/auth.service';
import { resolveUnitPriceForDate } from '../calendar/effective-milk.resolver';
import { SettingsService } from '../settings/settings.service';
import { ZonesService } from '../zones/zones.service';

@Injectable()
export class PublicStoreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly zonesService: ZonesService,
    private readonly settingsService: SettingsService,
    private readonly captchaService: CaptchaService,
    private readonly loginLockout: LoginLockoutService,
  ) {}

  async getPublicCatalog() {
    const [
      milkPouches,
      products,
      banners,
      prepaidPacks,
      faqs,
      operationalRules,
      ruleRow,
      approvedReviews,
      activeHouseholds,
      serviceableAreas,
      serviceablePincodes,
      deliveredMilkDrops,
      deliveredAddonOrders,
      activeDeliveryPartners,
    ] = await Promise.all([
        this.prisma.milkPouch.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { volumeMl: 'asc' }],
          include: {
            priceHistory: {
              select: {
                effectiveFromDate: true,
                priceMinor: true,
              },
              orderBy: { effectiveFromDate: 'asc' },
            },
          },
        }),
        this.prisma.addonProduct.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
        }),
        this.prisma.promoBanner.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }],
          include: {
            targetProduct: {
              select: {
                id: true,
                name: true,
                priceMinor: true,
                unitLabel: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
        }),
        this.prisma.prepaidPackOffer.findMany({
          where: { isActive: true, deletedAt: null },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
        }),
        this.prisma.faqItem.findMany({
          where: { isActive: true },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
        }),
        this.settingsService.getOperationalRules(),
        this.prisma.operationalRule.findUnique({ where: { id: 'default' } }),
        typeof this.prisma.customerReview?.findMany === 'function'
          ? this.prisma.customerReview.findMany({
              where: { isApproved: true },
              select: { addonProductId: true, rating: true },
            })
          : Promise.resolve([]),
        typeof this.prisma.customerProfile?.count === 'function'
          ? this.prisma.customerProfile.count({
              where: {
                deletedAt: null,
                user: { isActive: true, deletedAt: null },
              },
            })
          : Promise.resolve(0),
        typeof this.prisma.deliveryZone?.count === 'function'
          ? this.prisma.deliveryZone.count({
              where: { isActive: true, deletedAt: null },
            })
          : Promise.resolve(0),
        typeof this.prisma.serviceablePincode?.count === 'function'
          ? this.prisma.serviceablePincode.count({
              where: { isActive: true },
            })
          : Promise.resolve(0),
        typeof this.prisma.dailyDeliveryRecord?.count === 'function'
          ? this.prisma.dailyDeliveryRecord.count({
              where: { status: DeliveryStatus.DELIVERED },
            })
          : Promise.resolve(0),
        typeof this.prisma.addonOrder?.count === 'function'
          ? this.prisma.addonOrder.count({
              where: { status: AddonOrderStatus.DELIVERED },
            })
          : Promise.resolve(0),
        typeof this.prisma.deliveryBoyProfile?.count === 'function'
          ? this.prisma.deliveryBoyProfile.count({
              where: {
                isActive: true,
                deletedAt: null,
                user: { isActive: true, deletedAt: null },
              },
            })
          : Promise.resolve(0),
      ]);

    const reviewStatsByProduct = new Map<string, { count: number; sum: number }>();
    let approvedRatingSum = 0;
    for (const rev of approvedReviews) {
      approvedRatingSum += rev.rating;
      if (!rev.addonProductId) continue;
      const prev = reviewStatsByProduct.get(rev.addonProductId) ?? { count: 0, sum: 0 };
      prev.count += 1;
      prev.sum += rev.rating;
      reviewStatsByProduct.set(rev.addonProductId, prev);
    }
    const approvedReviewsCount = approvedReviews.length;
    const averageRating =
      approvedReviewsCount > 0 ? Number((approvedRatingSum / approvedReviewsCount).toFixed(1)) : 0;

    // Auto-hide any banner linked to a product that Admin turned OFF or deleted
    const visibleBanners = banners.filter(
      (b) => !b.targetProduct || (b.targetProduct.isActive && b.targetProduct.deletedAt === null),
    );

    return {
      operationalRules,
      captcha: this.captchaService.getPublicConfig(),
      liveStats: {
        activeHouseholds,
        serviceableAreas,
        serviceablePincodes,
        activeProducts: products.length + milkPouches.length,
        milkPouchCount: milkPouches.length,
        addonProductCount: products.length,
        completedDeliveries: deliveredMilkDrops + deliveredAddonOrders,
        activeDeliveryPartners,
        approvedReviewsCount,
        averageRating,
      },
      businessProfile: {
        businessName: ruleRow?.businessName ?? 'Organic HILLS™',
        gstNumber: ruleRow?.gstNumber ?? null,
        fssaiNumber: ruleRow?.fssaiNumber ?? null,
        maintenanceMode: ruleRow?.maintenanceMode ?? false,
        defaultGstBps: ruleRow?.defaultGstBps ?? 500,
        defaultDeliveryFeeMinor: ruleRow?.defaultDeliveryFeeMinor ?? 2500,
        freeDeliveryThresholdMinor: ruleRow?.freeDeliveryThresholdMinor ?? 50000,
      },
      milkPouches: milkPouches.map((p) => {
        const activePriceMinor =
          p.priceHistory && p.priceHistory.length > 0
            ? resolveUnitPriceForDate(
                {
                  id: p.id,
                  name: p.name,
                  volumeMl: p.volumeMl,
                  priceMinor: p.priceMinor,
                  isActive: p.isActive,
                  sortOrder: p.sortOrder,
                  deletedAt: p.deletedAt,
                  priceHistory: p.priceHistory.map((h) => ({
                    effectiveFromDate: dbDateToIstString(h.effectiveFromDate),
                    priceMinor: h.priceMinor,
                  })),
                },
                getTodayIst(),
              )
            : p.priceMinor;
        return {
          id: p.id,
          name: p.name,
          volumeMl: p.volumeMl,
          priceMinor: activePriceMinor,
          priceFormatted: formatInrFromMinor(activePriceMinor),
          description: p.description,
          imageUrl: p.imageUrl,
        };
      }),
      prepaidPacks: prepaidPacks.map((o) => {
        const m = computePrepaidPackMetrics({
          litresIncluded: o.litresIncluded,
          unitPriceMinor: o.unitPriceMinor,
          offerPriceMinor: o.offerPriceMinor,
        });
        return {
          id: o.id,
          title: o.title,
          subtitle: o.subtitle,
          badgeText: o.badgeText,
          validityDays: o.validityDays,
          ...m,
          regularPriceFormatted: formatInrFromMinor(m.regularPriceMinor),
          offerPriceFormatted: formatInrFromMinor(m.offerPriceMinor),
          savingsFormatted: formatInrFromMinor(m.savingsMinor),
          effectiveUnitPriceFormatted: formatInrFromMinor(m.effectiveUnitPriceMinor),
        };
      }),
      products: products.map((p) => {
        const revStats = reviewStatsByProduct.get(p.id);
        const reviewCount = revStats?.count ?? 0;
        const averageRating =
          reviewCount > 0 ? Number((revStats!.sum / reviewCount).toFixed(1)) : 0;
        return {
          id: p.id,
          name: p.name,
          sku: p.sku,
          category: p.category,
          categoryLabel: PRODUCT_CATEGORY_LABELS[p.category] ?? p.category,
          unitLabel: p.unitLabel,
          description: p.description,
          nutritionInfo: p.nutritionInfo,
          shelfLifeDays: p.shelfLifeDays,
          isSubscriptionEligible: p.isSubscriptionEligible,
          homeSection: p.homeSection,
          mrpMinor: p.mrpMinor > p.priceMinor ? p.mrpMinor : p.priceMinor,
          mrpFormatted: formatInrFromMinor(p.mrpMinor > p.priceMinor ? p.mrpMinor : p.priceMinor),
          discountPercent: computeDiscountPercent(p.mrpMinor, p.priceMinor),
          priceMinor: p.priceMinor,
          priceFormatted: formatInrFromMinor(p.priceMinor),
          stockQty: p.stockQty,
          allowCod: p.allowCod,
          allowPartialCod: p.allowPartialCod,
          partialCodBps: p.partialCodBps,
          minOrderQty: p.minOrderQty,
          minOrderAmountMinor: p.minOrderAmountMinor,
          imageUrl: p.imageUrl,
          reviewCount,
          averageRating,
        };
      }),
      banners: visibleBanners.map((b) => ({
        id: b.id,
        title: b.title,
        subtitle: b.subtitle,
        imageUrl: b.imageUrl,
        targetProductId: b.targetProductId,
        targetProduct: b.targetProduct,
      })),
      faqs,
    };
  }

  private resolveFallbackOtp(): string | null {
    const hasLiveWhatsApp = Boolean(
      process.env.WHATSAPP_CLOUD_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    );
    if (hasLiveWhatsApp || process.env.OTP_DISABLE_FALLBACK === 'true') {
      return null;
    }

    const explicit = (process.env.OTP_STATIC_CODE ?? '').trim();
    const isProd = process.env.NODE_ENV === 'production';

    // In production, never silently enable a hardcoded 123456 backdoor.
    // Sandbox OTP requires explicit OTP_SANDBOX_MODE=true + explicit OTP_STATIC_CODE.
    if (isProd) {
      if (process.env.OTP_SANDBOX_MODE === 'true' && /^\d{4,6}$/.test(explicit)) {
        return explicit;
      }
      return null;
    }

    if (/^\d{4,6}$/.test(explicit)) {
      return explicit;
    }
    return '123456';
  }

  private safeHashEqual(aHex: string, bHex: string): boolean {
    const a = Buffer.from(aHex, 'utf8');
    const b = Buffer.from(bHex, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }

  async requestOtp(
    phoneRaw: string,
    channel = 'WHATSAPP',
    captchaToken?: string,
    req?: RequestWithContext,
  ) {
    await this.captchaService.verifyOrThrow(
      captchaToken,
      req ? getTrustedClientIp(req) : undefined,
    );
    const phone = normalizePhone(phoneRaw);
    if (!phone || phone.replace(/[^\d]/g, '').length < 10) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please enter a valid 10-digit mobile number.',
        userMessage: 'Please enter a valid 10-digit mobile number.',
      });
    }

    const existingAccount = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null },
      select: { id: true, role: true },
    });
    if (existingAccount && existingAccount.role !== UserRole.CONSUMER) {
      // Role-agnostic response prevents unauthenticated staff role enumeration.
      const msg =
        'This mobile number cannot be used for customer store sign-in. Please use a customer mobile number.';
      throw new BadRequestException({
        code: 'STORE_CUSTOMER_PHONE_REQUIRED',
        message: msg,
        userMessage: msg,
      });
    }

    const waToken = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
    const waPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
    const hasLiveWhatsApp = Boolean(waToken && waPhoneId);
    const fallbackOtp = this.resolveFallbackOtp();

    if (process.env.NODE_ENV === 'production' && !hasLiveWhatsApp && !fallbackOtp) {
      throw new ServiceUnavailableException({
        code: 'OTP_DELIVERY_UNAVAILABLE',
        message: 'Verification code delivery is temporarily unavailable. Please contact support.',
        userMessage:
          'Verification code delivery is temporarily unavailable. Please contact support.',
      });
    }

    const code = fallbackOtp ?? String(randomInt(100000, 999999));
    const codeHash = createHash('sha256').update(`${phone}:${code}`).digest('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await this.prisma.otpVerification.create({
      data: {
        phone,
        codeHash,
        channel: channel.toUpperCase(),
        expiresAt,
      },
    });

    // Optional live WhatsApp Cloud API dispatch when credentials are configured
    if (hasLiveWhatsApp) {
      await fetch(`https://graph.facebook.com/v20.0/${waPhoneId}/messages`, {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: `Bearer ${waToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: phone.replace(/[^\d]/g, ''),
          type: 'text',
          text: { body: `Your Organic HILLS verification code is ${code}. Valid for 10 minutes.` },
        }),
      }).catch(() => undefined);
    }

    return {
      ok: true,
      phone,
      expiresInSeconds: 600,
      ...(process.env.NODE_ENV !== 'production' ? { devOtp: code } : {}),
    };
  }

  async verifyOtp(
    dto: {
      phone: string;
      code: string;
      clientType?: 'web' | 'mobile';
      pincode?: string;
      latitude?: number;
      longitude?: number;
    },
    req: RequestWithContext,
    res: Response,
  ) {
    const phone = normalizePhone(dto.phone);
    const code = dto.code.trim();
    const clientType = dto.clientType ?? 'web';
    const ip = getTrustedClientIp(req);

    await this.loginLockout.assertNotLocked('otp', ip, phone);

    const latest = await this.prisma.otpVerification.findFirst({
      where: { phone, consumedAt: null },
      orderBy: { createdAt: 'desc' },
    });

    if (!latest) {
      const lockout = await this.loginLockout.recordFailure('otp', ip, phone);
      if (lockout.locked) {
        const msg = this.loginLockout.formatLockedMessage(lockout.retryAfterSeconds);
        throw new HttpException(
          {
            code: 'LOGIN_LOCKED',
            message: msg,
            userMessage: msg,
            retryAfterSeconds: lockout.retryAfterSeconds,
            lockedUntil: lockout.lockedUntil,
            lockoutTier: lockout.lockoutTier,
            attemptsRemaining: 0,
            maxAttempts: lockout.maxAttempts,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const warnMsg = this.loginLockout.formatRemainingWarning(
        'otp',
        lockout.attemptsRemaining,
        lockout.nextLockMinutes,
      );
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message: warnMsg,
        userMessage: warnMsg,
        attemptsRemaining: lockout.attemptsRemaining,
        maxAttempts: lockout.maxAttempts,
      });
    }

    if (latest.expiresAt < new Date()) {
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: getPlainErrorMessage('OTP_EXPIRED'),
        userMessage: getPlainErrorMessage('OTP_EXPIRED'),
      });
    }

    if ((latest.attempts ?? 0) >= 5) {
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'Too many attempts for this code. Please request a fresh verification code.',
        userMessage:
          'Too many attempts for this code. Please request a fresh verification code.',
      });
    }

    const fallbackOtp = this.resolveFallbackOtp();
    const expectedHash = createHash('sha256').update(`${phone}:${code}`).digest('hex');
    const fallbackHash = fallbackOtp
      ? createHash('sha256').update(`${phone}:${fallbackOtp}`).digest('hex')
      : null;
    const isValidOtp =
      this.safeHashEqual(expectedHash, latest.codeHash) ||
      (fallbackHash !== null && this.safeHashEqual(expectedHash, fallbackHash));
    if (!isValidOtp) {
      await this.prisma.otpVerification.update({
        where: { id: latest.id },
        data: { attempts: { increment: 1 } },
      });
      const lockout = await this.loginLockout.recordFailure('otp', ip, phone);
      if (lockout.locked) {
        const msg = this.loginLockout.formatLockedMessage(lockout.retryAfterSeconds);
        throw new HttpException(
          {
            code: 'LOGIN_LOCKED',
            message: msg,
            userMessage: msg,
            retryAfterSeconds: lockout.retryAfterSeconds,
            lockedUntil: lockout.lockedUntil,
            lockoutTier: lockout.lockoutTier,
            attemptsRemaining: 0,
            maxAttempts: lockout.maxAttempts,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const warnMsg = this.loginLockout.formatRemainingWarning(
        'otp',
        lockout.attemptsRemaining,
        lockout.nextLockMinutes,
      );
      throw new BadRequestException({
        code: 'OTP_INVALID',
        message: warnMsg,
        userMessage: warnMsg,
        attemptsRemaining: lockout.attemptsRemaining,
        maxAttempts: lockout.maxAttempts,
      });
    }

    let existingUser = await this.prisma.user.findFirst({
      where: { phone, deletedAt: null },
      include: {
        customerProfile: {
          select: {
            id: true,
            addressLine: true,
            pincode: true,
            zoneId: true,
            assignedDeliveryBoyId: true,
          },
        },
      },
    });

    if (existingUser && existingUser.role !== UserRole.CONSUMER) {
      const msg =
        'This mobile number cannot be used for customer store sign-in. Please use a customer mobile number.';
      throw new BadRequestException({
        code: 'STORE_CUSTOMER_PHONE_REQUIRED',
        message: msg,
        userMessage: msg,
      });
    }

    await this.loginLockout.reset('otp', ip, phone);

    await this.prisma.otpVerification.update({
      where: { id: latest.id },
      data: { consumedAt: new Date() },
    });

    let isNewCustomer = false;

    const cleanHintPincode =
      dto.pincode && /^\d{6}$/.test(dto.pincode.trim()) ? dto.pincode.trim() : null;
    const hasHintCoords =
      typeof dto.latitude === 'number' &&
      Number.isFinite(dto.latitude) &&
      typeof dto.longitude === 'number' &&
      Number.isFinite(dto.longitude);

    let hintedZoneId: string | null = null;
    let hintedBoyId: string | null = null;
    if (hasHintCoords || cleanHintPincode) {
      if (hasHintCoords) {
        const coordMatch = await this.zonesService.findZoneForCoordinates(
          dto.latitude!,
          dto.longitude!,
        );
        if (coordMatch) {
          hintedZoneId = coordMatch.zoneId;
          hintedBoyId = coordMatch.assignedDeliveryBoyId;
        }
      }
      if (!hintedZoneId && cleanHintPincode) {
        const pinMatch = await this.zonesService.findZoneForPincode(cleanHintPincode);
        if (pinMatch) {
          hintedZoneId = pinMatch.zoneId;
          hintedBoyId = pinMatch.assignedDeliveryBoyId;
        }
      }
    }

    if (!existingUser) {
      isNewCustomer = true;
      const randomPwdHash = await argon2.hash(
        randomBytes(24).toString('base64url'),
        ARGON2_OPTIONS,
      );
      existingUser = await this.prisma.runInTransaction(async (tx) => {
        const u = await tx.user.create({
          data: {
            role: UserRole.CONSUMER,
            fullName: 'Organic HILLS Customer',
            phone,
            passwordHash: randomPwdHash,
            isActive: true,
          },
        });
        const cp = await tx.customerProfile.create({
          data: {
            userId: u.id,
            addressLine: '',
            ...(cleanHintPincode ? { pincode: cleanHintPincode } : {}),
            ...(hasHintCoords
              ? { latitude: dto.latitude!, longitude: dto.longitude! }
              : {}),
            ...(hintedZoneId ? { zoneId: hintedZoneId } : {}),
            ...(hintedBoyId ? { assignedDeliveryBoyId: hintedBoyId } : {}),
            approvalStatus: CustomerApprovalStatus.PENDING_APPROVAL,
            submissionSource: CustomerSubmissionSource.SELF_REGISTERED,
          },
          select: {
            id: true,
            addressLine: true,
            pincode: true,
            zoneId: true,
            assignedDeliveryBoyId: true,
          },
        });
        return { ...u, customerProfile: cp };
      });
    } else if (
      existingUser.customerProfile &&
      (cleanHintPincode || hasHintCoords) &&
      (!existingUser.customerProfile.pincode || !existingUser.customerProfile.zoneId)
    ) {
      await this.prisma.customerProfile.update({
        where: { id: existingUser.customerProfile.id },
        data: {
          ...(!existingUser.customerProfile.pincode && cleanHintPincode
            ? { pincode: cleanHintPincode }
            : {}),
          ...(hasHintCoords
            ? { latitude: dto.latitude!, longitude: dto.longitude! }
            : {}),
          ...(!existingUser.customerProfile.zoneId && hintedZoneId
            ? { zoneId: hintedZoneId }
            : {}),
          ...(!existingUser.customerProfile.assignedDeliveryBoyId && hintedBoyId
            ? { assignedDeliveryBoyId: hintedBoyId }
            : {}),
        },
      });
    }

    const sessionResult = await this.authService.issueSessionForUserId(
      existingUser.id,
      clientType,
      req,
      res,
    );

    const needsProfileOnboarding =
      isNewCustomer ||
      !existingUser.customerProfile?.addressLine ||
      existingUser.fullName === 'Organic HILLS Customer';

    return {
      ...sessionResult,
      isNewCustomer,
      needsProfileOnboarding,
    };
  }

  async completeOnboarding(
    dto: {
      fullName: string;
      addressLine: string;
      landmark?: string;
      pincode?: string;
      latitude?: number;
      longitude?: number;
    },
    actor: AuthenticatedUser,
  ) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    let matchedZoneId: string | null = null;
    let matchedBoyId: string | null = null;
    let matchedZoneName: string | null = null;

    if (typeof dto.latitude === 'number' && typeof dto.longitude === 'number') {
      const zoneMatch = await this.zonesService.findZoneForCoordinates(
        dto.latitude,
        dto.longitude,
      );
      if (zoneMatch) {
        matchedZoneId = zoneMatch.zoneId;
        matchedBoyId = zoneMatch.assignedDeliveryBoyId;
        matchedZoneName = zoneMatch.zoneName;
      }
    }

    const cleanPincode = dto.pincode?.trim() || null;
    if (!matchedZoneId && cleanPincode) {
      const pinMatch = await this.zonesService.findZoneForPincode(cleanPincode);
      if (pinMatch) {
        matchedZoneId = pinMatch.zoneId;
        matchedBoyId = pinMatch.assignedDeliveryBoyId;
        matchedZoneName = pinMatch.zoneName;
      }
    }

    const updated = await this.prisma.runInTransaction(async (tx) => {
      await tx.user.update({
        where: { id: actor.userId },
        data: { fullName: dto.fullName.trim() },
      });

      return tx.customerProfile.update({
        where: { id: actor.customerProfileId! },
        data: {
          addressLine: dto.addressLine.trim(),
          landmark: dto.landmark?.trim() || null,
          ...(cleanPincode !== null ? { pincode: cleanPincode } : {}),
          latitude: dto.latitude ?? null,
          longitude: dto.longitude ?? null,
          ...(matchedZoneId ? { zoneId: matchedZoneId } : {}),
          ...(matchedBoyId ? { assignedDeliveryBoyId: matchedBoyId } : {}),
          approvalStatus: CustomerApprovalStatus.APPROVED,
          approvedAt: new Date(),
        },
        select: {
          id: true,
          addressLine: true,
          landmark: true,
          pincode: true,
          latitude: true,
          longitude: true,
          approvalStatus: true,
          zoneId: true,
          assignedDeliveryBoyId: true,
        },
      });
    });

    return {
      ok: true,
      customerProfile: updated,
      matchedZoneName,
    };
  }

  async detectLocation(dto: { latitude: number; longitude: number }) {
    const lat = Number(dto.latitude);
    const lng = Number(dto.longitude);
    if (
      !Number.isFinite(lat) ||
      !Number.isFinite(lng) ||
      lat < -90 ||
      lat > 90 ||
      lng < -180 ||
      lng > 180
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Could not read valid location coordinates.',
        userMessage: 'Could not read valid location coordinates.',
      });
    }

    const [coordZone, geo] = await Promise.all([
      this.zonesService.findZoneForCoordinates(lat, lng),
      this.zonesService.reverseGeocodeLocation(lat, lng),
    ]);

    const detectedPincode = geo?.pincode ?? null;
    const pincodeRow = detectedPincode
      ? await this.prisma.serviceablePincode.findFirst({
          where: { pincode: detectedPincode, isActive: true },
          include: {
            zone: {
              select: {
                id: true,
                name: true,
                isActive: true,
                deletedAt: true,
              },
            },
          },
        })
      : null;

    let matchedZone = coordZone;
    if (!matchedZone && detectedPincode) {
      matchedZone = await this.zonesService.findZoneForPincode(detectedPincode);
    }

    return {
      latitude: Number(lat.toFixed(6)),
      longitude: Number(lng.toFixed(6)),
      pincode: detectedPincode,
      city: pincodeRow?.city ?? geo?.city ?? null,
      areaName: pincodeRow?.areaName ?? geo?.areaName ?? null,
      formattedAddress: geo?.formattedAddress ?? null,
      serviceable: Boolean(matchedZone || pincodeRow),
      zoneId: matchedZone?.zoneId ?? null,
      zoneName: matchedZone?.zoneName ?? null,
      assignedDeliveryBoyId: matchedZone?.assignedDeliveryBoyId ?? null,
      assignedDeliveryBoyName: matchedZone?.assignedDeliveryBoy?.fullName ?? null,
    };
  }

  async updateMyLocation(
    dto: {
      pincode?: string;
      addressLine?: string;
      landmark?: string;
      latitude?: number;
      longitude?: number;
    },
    actor: AuthenticatedUser,
  ) {
    if (!actor.customerProfileId) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_INACTIVE',
        message: getPlainErrorMessage('ACCOUNT_INACTIVE'),
        userMessage: getPlainErrorMessage('ACCOUNT_INACTIVE'),
      });
    }

    const cleanPincode = dto.pincode?.trim() || null;
    const cleanAddress = dto.addressLine?.trim();
    const cleanLandmark = dto.landmark?.trim();
    const hasCoords =
      typeof dto.latitude === 'number' &&
      Number.isFinite(dto.latitude) &&
      typeof dto.longitude === 'number' &&
      Number.isFinite(dto.longitude);

    if (!cleanPincode && !hasCoords && !cleanAddress) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Please provide a pincode, address, or GPS location.',
        userMessage: 'Please provide a pincode, address, or location.',
      });
    }

    let matchedZone = hasCoords
      ? await this.zonesService.findZoneForCoordinates(dto.latitude!, dto.longitude!)
      : null;

    if (!matchedZone && cleanPincode) {
      matchedZone = await this.zonesService.findZoneForPincode(cleanPincode);
    }

    const pincodeRow = cleanPincode
      ? await this.prisma.serviceablePincode.findFirst({
          where: { pincode: cleanPincode, isActive: true },
          select: { city: true, areaName: true },
        })
      : null;

    const updated = await this.prisma.customerProfile.update({
      where: { id: actor.customerProfileId },
      data: {
        ...(cleanPincode !== null ? { pincode: cleanPincode } : {}),
        ...(cleanAddress && cleanAddress.length >= 4 ? { addressLine: cleanAddress } : {}),
        ...(cleanLandmark !== undefined ? { landmark: cleanLandmark || null } : {}),
        ...(hasCoords
          ? {
              latitude: Number(dto.latitude!.toFixed(6)),
              longitude: Number(dto.longitude!.toFixed(6)),
            }
          : {}),
        ...(matchedZone?.zoneId ? { zoneId: matchedZone.zoneId } : {}),
        ...(matchedZone?.assignedDeliveryBoyId
          ? { assignedDeliveryBoyId: matchedZone.assignedDeliveryBoyId }
          : {}),
      },
      select: {
        id: true,
        addressLine: true,
        landmark: true,
        pincode: true,
        latitude: true,
        longitude: true,
        approvalStatus: true,
        zoneId: true,
        assignedDeliveryBoyId: true,
      },
    });

    return {
      ok: true,
      customerProfile: updated,
      serviceable: Boolean(matchedZone || pincodeRow),
      city: pincodeRow?.city ?? null,
      areaName: pincodeRow?.areaName ?? null,
      matchedZoneName: matchedZone?.zoneName ?? null,
      assignedDeliveryBoyName: matchedZone?.assignedDeliveryBoy?.fullName ?? null,
    };
  }

  async computeQuote(
    dto: {
      items: Array<{ addonProductId: string; quantity: number }>;
      paymentMethod?: PaymentMethod;
      couponCode?: string;
    },
    req?: RequestWithContext,
  ) {
    const productIds = Array.from(new Set(dto.items.map((i) => i.addonProductId)));
    const products = await this.prisma.addonProduct.findMany({
      where: { id: { in: productIds }, isActive: true, deletedAt: null },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    const rules = dto.items.map((item) => {
      const p = productMap.get(item.addonProductId);
      if (!p) {
        throw new BadRequestException({
          code: 'PRODUCT_UNAVAILABLE',
          message: getPlainErrorMessage('PRODUCT_UNAVAILABLE'),
          userMessage: getPlainErrorMessage('PRODUCT_UNAVAILABLE'),
        });
      }
      return {
        productId: p.id,
        productName: p.name,
        unitPriceMinor: p.priceMinor,
        quantity: item.quantity,
        allowCod: p.allowCod,
        allowPartialCod: p.allowPartialCod,
        partialCodBps: p.partialCodBps,
        minOrderQty: p.minOrderQty,
        minOrderAmountMinor: p.minOrderAmountMinor,
      };
    });

    const coupon = dto.couponCode?.trim()
      ? await this.prisma.coupon.findUnique({
          where: { code: dto.couponCode.trim().toUpperCase() },
        })
      : null;

    if (dto.couponCode?.trim() && !coupon) {
      throw new BadRequestException({
        code: 'COUPON_INVALID',
        message: getPlainErrorMessage('COUPON_INVALID'),
        userMessage: getPlainErrorMessage('COUPON_INVALID'),
      });
    }

    if (coupon?.assignedCustomerId) {
      const session = req ? await this.authService.getOptionalSession(req) : { user: null };
      const customerProfileId = session.user?.customerProfile?.id ?? null;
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

    const ruleRow = await this.prisma.operationalRule.findUnique({ where: { id: 'default' } });

    return computeCheckoutQuote({
      items: rules,
      paymentMethod: dto.paymentMethod ?? PaymentMethod.CASHFREE_ONLINE,
      coupon,
      gstBps: ruleRow?.defaultGstBps ?? 500,
      deliveryFeeMinor: ruleRow?.defaultDeliveryFeeMinor ?? 2500,
      freeDeliveryThresholdMinor: ruleRow?.freeDeliveryThresholdMinor ?? 50000,
    });
  }
}
