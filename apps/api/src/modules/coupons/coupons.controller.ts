import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { CouponType, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { AuthService } from '../auth/auth.service';
import { CouponsService } from './coupons.service';

class CreateCouponDto {
  @IsString()
  @MinLength(3)
  @MaxLength(32)
  code!: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string;

  @IsEnum(CouponType)
  type!: CouponType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  value!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minOrderMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxDiscountMinor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number | null;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isVoucher?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  assignedCustomerId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class UpdateCouponDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  isVoucher?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  assignedCustomerId?: string | null;

  @IsOptional()
  @IsEnum(CouponType)
  type?: CouponType;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  value?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  minOrderMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  maxDiscountMinor?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number | null;

  @IsOptional()
  @IsString()
  startsAt?: string | null;

  @IsOptional()
  @IsString()
  endsAt?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

class ValidateCouponDto {
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  subtotalMinor!: number;
}

class RedeemVoucherToWalletDto {
  @IsString()
  @MinLength(2)
  @MaxLength(32)
  code!: string;
}

@Controller('coupons')
export class CouponsController {
  constructor(
    private readonly couponsService: CouponsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_COUPONS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_coupons', action: 'READ' },
    FINANCE: { section: 'finance_overview', action: 'READ' },
  })
  list() {
    return this.couponsService.list();
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_COUPONS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_coupons', action: 'WRITE' },
  })
  create(
    @Body() dto: CreateCouponDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.couponsService.create(dto, user, req);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_COUPONS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_coupons', action: 'EDIT' },
  })
  update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateCouponDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.couponsService.update(id, dto, user, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_COUPONS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_coupons', action: 'DELETE' },
  })
  remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.couponsService.remove(id, user, req);
  }

  @Post(':id/mark-shared')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_COUPONS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_coupons', action: 'EDIT' },
  })
  markShared(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.couponsService.markShared(id, user, req);
  }

  @Post('redeem-to-wallet')
  @Roles(UserRole.CONSUMER)
  redeemToWallet(
    @Body() dto: RedeemVoucherToWalletDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.couponsService.redeemToWallet(dto.code, user, req);
  }

  @Post('validate')
  @Public()
  @SkipCsrf()
  async validate(
    @Body() dto: ValidateCouponDto,
    @Req() req: RequestWithContext,
  ) {
    const session = await this.authService.getOptionalSession(req);
    const customerProfileId = session.user?.customerProfile?.id ?? null;
    return this.couponsService.validateCode(
      dto.code,
      dto.subtotalMinor,
      customerProfileId,
    );
  }
}
