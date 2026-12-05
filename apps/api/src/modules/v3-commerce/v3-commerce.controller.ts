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
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { getTrustedClientIp } from '../../common/utils/ip.util';
import {
  AdjustCustomerWalletDto,
  AdjustSalaryDto,
  CreateFaqDto,
  CreatePrepaidPackDto,
  CreateRefundDto,
  JoinWaitlistDto,
  NotifyStockDto,
  UpdatePrepaidPackDto,
  UpsertPincodeDto,
} from './dto/v3-commerce.dto';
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

  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Get('prepaid-packs')
  listAdminPacks() {
    return this.service.listAdminPrepaidPacks();
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Post('prepaid-packs')
  createPack(
    @Body() body: CreatePrepaidPackDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.createPrepaidPack(body, user, req);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Patch('prepaid-packs/:id')
  updatePack(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() body: UpdatePrepaidPackDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.updatePrepaidPack(id, body, user, req);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Delete('prepaid-packs/:id')
  deletePack(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.deletePrepaidPack(id, user, req);
  }

  @Roles(UserRole.CONSUMER)
  @Post('prepaid-packs/:id/purchase')
  purchasePack(
    @Param('id', ParseEntityIdPipe) id: string,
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
    @Body() body: JoinWaitlistDto,
    @Req() req: RequestWithContext,
  ) {
    await this.captchaService.verifyOrThrow(body.captchaToken, getTrustedClientIp(req));
    return this.service.joinPincodeWaitlist(body);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Get('settings/pincodes')
  listPincodes() {
    return this.service.listPincodes();
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Get('settings/waitlist')
  listWaitlist() {
    return this.service.listWaitlist();
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Post('settings/pincodes')
  upsertPincode(@Body() body: UpsertPincodeDto) {
    return this.service.upsertPincode(body);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_CATALOG')
  @Delete('settings/pincodes/:id')
  deletePincode(@Param('id', ParseEntityIdPipe) id: string) {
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
    @Param('productId', ParseEntityIdPipe) productId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.service.toggleWishlist(productId, user);
  }

  @Public()
  @SkipCsrf()
  @Post('public/notify-stock')
  notifyStock(@Body() body: NotifyStockDto) {
    return this.service.requestBackInStock(body.addonProductId, body.phone);
  }

  @Public()
  @Get('policies/faqs/public')
  listPublicFaqs() {
    return this.service.listFaqs(true);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_POLICY_CMS')
  @Get('policies/faqs')
  listAdminFaqs() {
    return this.service.listFaqs(false);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_POLICY_CMS')
  @Post('policies/faqs')
  createFaq(@Body() body: CreateFaqDto) {
    return this.service.createFaq(body);
  }

  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_POLICY_CMS')
  @Delete('policies/faqs/:id')
  deleteFaq(@Param('id', ParseEntityIdPipe) id: string) {
    return this.service.deleteFaq(id);
  }

  // --- Finance Wallet Adjustment, Refunds, Analytics & Salary Adjustments ---
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @Post('finance/wallet/adjust')
  adjustWallet(
    @Body() body: AdjustCustomerWalletDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.service.adjustCustomerWallet(body, user, req);
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @Get('finance/refunds')
  listRefunds() {
    return this.service.listRefunds();
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @Post('finance/refunds')
  createRefund(
    @Body() body: CreateRefundDto,
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: RequestWithContext,
  ) {
    return this.service.createRefund(body, user, idempotencyKey, req);
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @Get('finance/reports/analytics')
  getFinanceAnalytics() {
    return this.service.getFinanceAnalytics();
  }

  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @Patch('salary/:id/adjust')
  adjustSalary(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() body: AdjustSalaryDto,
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
