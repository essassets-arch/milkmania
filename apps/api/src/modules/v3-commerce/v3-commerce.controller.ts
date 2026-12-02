import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { CaptchaService } from '../../common/captcha/captcha.service';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import { V3CommerceService } from './v3-commerce.service';

@Controller()
export class V3CommerceController {
  constructor(
    private readonly service: V3CommerceService,
    private readonly captchaService: CaptchaService,
  ) {}

  // --- Prepaid Milk Saver Packs ---
  @Public()
  @Get('prepaid-packs/public')
  listPublicPacks() {
    return this.service.listPublicPrepaidPacks();
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @Get('prepaid-packs')
  listAdminPacks() {
    return this.service.listAdminPrepaidPacks();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('prepaid-packs')
  createPack(
    @Body()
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
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.createPrepaidPack(body, user, req);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Patch('prepaid-packs/:id')
  updatePack(
    @Param('id') id: string,
    @Body()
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
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.updatePrepaidPack(id, body, user, req);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Delete('prepaid-packs/:id')
  deletePack(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.deletePrepaidPack(id, user, req);
  }

  @Roles(UserRole.CONSUMER)
  @Post('prepaid-packs/:id/purchase')
  purchasePack(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithContext,
  ) {
    return this.service.purchasePrepaidPack(id, user, idempotencyKey, req);
  }

  // --- Pincode Serviceability & Waitlist ---
  @Public()
  @Get('public/pincode-check')
  checkPincode(@Query('pincode') pincode: string) {
    return this.service.checkPincode(pincode ?? '');
  }

  @Public()
  @SkipCsrf()
  @RateLimit('register')
  @Post('public/waitlist')
  async joinWaitlist(
    @Body() body: { pincode: string; phone: string; fullName?: string; captchaToken?: string },
    @Req() req: RequestWithContext,
  ) {
    await this.captchaService.verifyOrThrow(body.captchaToken, getTrustedClientIp(req));
    return this.service.joinPincodeWaitlist(body);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('settings/pincodes')
  listPincodes() {
    return this.service.listPincodes();
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('settings/pincodes')
  upsertPincode(
    @Body()
    body: {
      pincode: string;
      city: string;
      areaName?: string;
      deliveryFeeMinor?: number | null;
      isActive?: boolean;
    },
  ) {
    return this.service.upsertPincode(body);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Delete('settings/pincodes/:id')
  deletePincode(@Param('id') id: string) {
    return this.service.deletePincode(id);
  }

  // --- Wishlist, Back-in-Stock & FAQs ---
  @Roles(UserRole.CONSUMER)
  @Get('public/wishlist')
  getWishlist(@CurrentUser() user: AuthenticatedUser) {
    return this.service.getMyWishlist(user);
  }

  @Roles(UserRole.CONSUMER)
  @Post('public/wishlist/:productId')
  toggleWishlist(
    @Param('productId') productId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.toggleWishlist(productId, user);
  }

  @Public()
  @SkipCsrf()
  @Post('public/notify-stock')
  notifyStock(@Body() body: { addonProductId: string; phone: string }) {
    return this.service.requestBackInStock(body.addonProductId, body.phone);
  }

  @Public()
  @Get('policies/faqs/public')
  listPublicFaqs() {
    return this.service.listFaqs(true);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Get('policies/faqs')
  listAdminFaqs() {
    return this.service.listFaqs(false);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Post('policies/faqs')
  createFaq(
    @Body()
    body: {
      category?: string;
      question: string;
      answer: string;
      sortOrder?: number;
      isActive?: boolean;
    },
  ) {
    return this.service.createFaq(body);
  }

  @Roles(UserRole.SUPER_ADMIN)
  @Delete('policies/faqs/:id')
  deleteFaq(@Param('id') id: string) {
    return this.service.deleteFaq(id);
  }

  // --- Finance Wallet Adjustment, Refunds, Analytics & Salary Adjustments ---
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @Post('finance/wallet/adjust')
  adjustWallet(
    @Body()
    body: {
      customerId: string;
      direction: 'CREDIT' | 'DEBIT';
      amountMinor: number;
      reason: string;
    },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.adjustCustomerWallet(body, user, req);
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @Get('finance/refunds')
  listRefunds() {
    return this.service.listRefunds();
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @Post('finance/refunds')
  createRefund(
    @Body()
    body: {
      customerId: string;
      orderId?: string;
      ticketId?: string;
      amountMinor: number;
      destination: 'WALLET' | 'ORIGINAL_SOURCE';
      reason: string;
    },
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithContext,
  ) {
    return this.service.createRefund(body, user, idempotencyKey, req);
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @Get('finance/reports/analytics')
  getFinanceAnalytics() {
    return this.service.getFinanceAnalytics();
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  @Patch('salary/:id/adjust')
  adjustSalary(
    @Param('id') id: string,
    @Body()
    body: {
      payableDays?: number;
      workingDays?: number;
      bonusMinor?: number;
      advanceRecoveryMinor?: number;
      shortageDeductionMinor?: number;
      notes?: string;
    },
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.applySalaryAdjustments(id, body, user, req);
  }

  // --- Owner & Vendor Command Center Overview & History ---
  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @Get('vendor/owner-overview')
  getOwnerOverview(@Query('q') q?: string) {
    return this.service.getOwnerCommandOverview(q?.trim() || undefined);
  }

  @Roles(UserRole.VENDOR, UserRole.SUPER_ADMIN, UserRole.FINANCE)
  @Get('vendor/owner-history')
  getOwnerHistory(
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
  ) {
    return this.service.getOwnerHistory(fromDate?.trim() || undefined, toDate?.trim() || undefined);
  }
}
