import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  Patch,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { PaymentMethod, UserRole } from '@prisma/client';
import { Type } from 'class-transformer';
import { memoryStorage } from 'multer';
import {
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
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
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { SkipCsrf } from '../../common/decorators/skip-csrf.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ReceiptStorageService } from '../../common/uploads/receipt-storage.service';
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

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Please enter a valid 6-digit pincode.' })
  pincode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
}

class DetectLocationDto {
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude!: number;
}

class UpdateMyLocationDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Please enter a valid 6-digit pincode.' })
  pincode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  addressLine?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;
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
  constructor(
    private readonly publicStoreService: PublicStoreService,
    private readonly storage: ReceiptStorageService,
  ) {}

  @Post('media/upload')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_catalog', action: 'WRITE' },
        { section: 'admin_catalog', action: 'EDIT' },
      ],
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
    }),
  )
  async uploadCatalogImage(
    @UploadedFile() file: Express.Multer.File | undefined,
  ) {
    const stored = await this.storage.savePublicCatalogImage(file);
    return {
      fileKey: stored.fileKey,
      imageUrl: `/api/v1/public/media/${stored.fileKey}`,
      mimeType: stored.mimeType,
      sizeBytes: stored.sizeBytes,
    };
  }

  @Get('media/:fileKey')
  @Public()
  @RateLimit('skip')
  async serveCatalogImage(
    @Param('fileKey') fileKey: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { stream, mimeType, sizeBytes } =
      await this.storage.openPublicCatalogImageStream(fileKey);
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Length', String(sizeBytes));
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return new StreamableFile(stream);
  }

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

  @Post('detect-location')
  @Public()
  @SkipCsrf()
  detectLocation(@Body() dto: DetectLocationDto) {
    return this.publicStoreService.detectLocation(dto);
  }

  @Patch('my-location')
  @Roles(UserRole.CONSUMER)
  updateMyLocation(
    @Body() dto: UpdateMyLocationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.publicStoreService.updateMyLocation(dto, user);
  }

  @Post('checkout-quote')
  @Public()
  @SkipCsrf()
  computeQuote(@Body() dto: CheckoutQuoteDto, @Req() req: RequestWithContext) {
    return this.publicStoreService.computeQuote(dto, req);
  }
}
