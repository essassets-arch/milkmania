import { Body, Controller, Get, Header, Post, Req, Res } from '@nestjs/common';
import { PaymentMethod, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import type { Response } from 'express';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { PublicStoreService } from './public-store.service';

class RequestOtpDto {
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @IsIn(['WHATSAPP', 'SMS', 'FIREBASE'])
  channel?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}

class VerifyOtpDto {
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(8)
  code!: string;

  @IsOptional()
  @IsIn(['web', 'mobile'])
  clientType?: 'web' | 'mobile';
}

class OnboardingDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(4)
  @MaxLength(300)
  addressLine!: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Please enter a valid 6-digit pincode.' })
  pincode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  longitude?: number;
}

class QuoteItemDto {
  @IsString()
  addonProductId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity!: number;
}

class CheckoutQuoteDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => QuoteItemDto)
  items!: QuoteItemDto[];

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  couponCode?: string;
}

@Controller('public')
export class PublicStoreController {
  constructor(private readonly publicStoreService: PublicStoreService) {}

  @Get('catalog')
  @Public()
  @Header('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate')
  getCatalog() {
    return this.publicStoreService.getPublicCatalog();
  }

  @Post('otp/request')
  @Public()
  @SkipCsrf()
  @RateLimit('login')
  requestOtp(@Body() dto: RequestOtpDto, @Req() req: RequestWithContext) {
    return this.publicStoreService.requestOtp(dto.phone, dto.channel, dto.captchaToken, req);
  }

  @Post('otp/verify')
  @Public()
  @SkipCsrf()
  @RateLimit('login')
  verifyOtp(
    @Body() dto: VerifyOtpDto,
    @Req() req: RequestWithContext,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.publicStoreService.verifyOtp(dto, req, res);
  }

  @Post('onboarding')
  @Roles(UserRole.CONSUMER)
  completeOnboarding(
    @Body() dto: OnboardingDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.publicStoreService.completeOnboarding(dto, user);
  }

  @Post('checkout-quote')
  @Public()
  @SkipCsrf()
  computeQuote(@Body() dto: CheckoutQuoteDto) {
    return this.publicStoreService.computeQuote(dto);
  }
}
