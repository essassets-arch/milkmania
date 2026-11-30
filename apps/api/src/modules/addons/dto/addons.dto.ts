import { Transform, Type } from 'class-transformer';
import {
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
} from 'class-validator';
import { ProductCategory } from '@prisma/client';
import { SAFE_IMAGE_URL_REGEX } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreateAddonDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  unitLabel!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsInt()
  @Min(1)
  @Max(100000000)
  priceMinor!: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000000)
  stockQty?: number = 0;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @Matches(SAFE_IMAGE_URL_REGEX, {
    message: 'Please enter a valid web or app image link.',
  })
  imageUrl?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number = 0;

  @IsOptional()
  @IsEnum(ProductCategory)
  category?: ProductCategory = ProductCategory.DAIRY;

  @IsOptional()
  @IsBoolean()
  allowCod?: boolean = true;

  @IsOptional()
  @IsBoolean()
  allowPartialCod?: boolean = false;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  partialCodBps?: number = 2000;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1000)
  minOrderQty?: number = 1;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100000000)
  minOrderAmountMinor?: number = 0;
}

export class UpdateAddonDto {
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  unitLabel?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(100000000)
  priceMinor?: number;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(1000000)
  stockQty?: number;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  @Matches(SAFE_IMAGE_URL_REGEX, {
    message: 'Please enter a valid web or app image link.',
  })
  imageUrl?: string | null;

  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @ValidateIf((_o, v) => v !== undefined)
  @IsEnum(ProductCategory)
  category?: ProductCategory;

  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  allowCod?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  allowPartialCod?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(10000)
  partialCodBps?: number;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(1)
  @Max(1000)
  minOrderQty?: number;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(100000000)
  minOrderAmountMinor?: number;
}

export class ListAddonsDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  activeOnly?: 'true' | 'false';

  @IsOptional()
  @IsIn(['sortOrder', 'name', 'priceMinor', 'stockQty', 'createdAt'])
  sortBy?: 'sortOrder' | 'name' | 'priceMinor' | 'stockQty' | 'createdAt';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  override limit: number = 25;
}
