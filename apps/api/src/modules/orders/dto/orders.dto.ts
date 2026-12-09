import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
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
  ValidateNested,
} from 'class-validator';
import { AddonOrderStatus, PaymentMethod } from '@prisma/client';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreateOrderItemDto {
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  addonProductId!: string;

  @IsInt()
  @Min(1)
  @Max(100)
  quantity!: number;
}

export class CreateOrderDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateOrderItemDto)
  items!: CreateOrderItemDto[];

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  deliveryAddress?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  deliveryNote?: string | null;

  @IsOptional()
  @IsEnum(PaymentMethod)
  paymentMethod?: PaymentMethod;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  couponCode?: string | null;

  @IsOptional()
  @IsBoolean()
  isSubscriptionOrder?: boolean;
}

export class CreateAdminOrderDto extends CreateOrderDto {
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  customerId!: string;
}

export class ListMyOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(AddonOrderStatus)
  status?: AddonOrderStatus;

  @IsOptional()
  @IsIn(['createdAt', 'totalAmountMinor', 'status'])
  sortBy?: 'createdAt' | 'totalAmountMinor' | 'status';
}

export class ListOrdersDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(AddonOrderStatus)
  status?: AddonOrderStatus;

  @IsOptional()
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  customerId?: string;

  @IsOptional()
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  productId?: string;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @IsIn(['createdAt', 'totalAmountMinor', 'status'])
  sortBy?: 'createdAt' | 'totalAmountMinor' | 'status';
}

export class ProductDemandQueryDto {
  @IsOptional()
  @IsEnum(AddonOrderStatus)
  status?: AddonOrderStatus;

  @IsOptional()
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  productId?: string;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  search?: string;
}

export class UpdateOrderStatusDto {
  @IsEnum(AddonOrderStatus)
  status!: AddonOrderStatus;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}
