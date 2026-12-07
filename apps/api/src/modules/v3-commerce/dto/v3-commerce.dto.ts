import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trimStr = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreatePrepaidPackDto {
  @Transform(trimStr)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Transform(trimStr)
  @IsString()
  @MaxLength(200)
  subtitle?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Transform(trimStr)
  @IsString()
  @MaxLength(40)
  badgeText?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  litresIncluded!: number;

  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  unitPriceMinor!: number;

  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(100_000_000)
  offerPriceMinor!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  validityDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdatePrepaidPackDto {
  @IsOptional()
  @Transform(trimStr)
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Transform(trimStr)
  @IsString()
  @MaxLength(200)
  subtitle?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Transform(trimStr)
  @IsString()
  @MaxLength(40)
  badgeText?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  litresIncluded?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(1_000_000)
  unitPriceMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(100_000_000)
  offerPriceMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  validityDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class JoinWaitlistDto {
  @Transform(trimStr)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Please enter a valid 6-digit pincode.' })
  pincode!: string;

  @Transform(trimStr)
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;

  @IsOptional()
  @Transform(trimStr)
  @IsString()
  @MaxLength(100)
  fullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(4096)
  captchaToken?: string;
}

export class UpsertPincodeDto {
  @Transform(trimStr)
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Please enter a valid 6-digit pincode.' })
  pincode!: string;

  @Transform(trimStr)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  city!: string;

  @IsOptional()
  @Transform(trimStr)
  @IsString()
  @MaxLength(120)
  areaName?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined)
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000)
  deliveryFeeMinor?: number | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null && v !== undefined && v !== '')
  @Transform(trimStr)
  @IsString()
  @MaxLength(64)
  zoneId?: string | null;
}

export class NotifyStockDto {
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  addonProductId!: string;

  @Transform(trimStr)
  @IsString()
  @MinLength(8)
  @MaxLength(20)
  phone!: string;
}

export class CreateFaqDto {
  @IsOptional()
  @Transform(trimStr)
  @IsString()
  @MaxLength(60)
  category?: string;

  @Transform(trimStr)
  @IsString()
  @MinLength(4)
  @MaxLength(240)
  question!: string;

  @Transform(trimStr)
  @IsString()
  @MinLength(4)
  @MaxLength(2000)
  answer!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class AdjustCustomerWalletDto {
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  customerId!: string;

  @IsIn(['CREDIT', 'DEBIT'])
  direction!: 'CREDIT' | 'DEBIT';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountMinor!: number;

  @Transform(trimStr)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class CreateRefundDto {
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  customerId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  orderId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ticketId?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountMinor!: number;

  @IsIn(['WALLET', 'ORIGINAL_SOURCE'])
  destination!: 'WALLET' | 'ORIGINAL_SOURCE';

  @Transform(trimStr)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}

export class AdjustSalaryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(31)
  payableDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(31)
  workingDays?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  bonusMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  advanceRecoveryMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100_000_000)
  shortageDeductionMinor?: number;

  @IsOptional()
  @Transform(trimStr)
  @IsString()
  @MaxLength(300)
  notes?: string;
}
