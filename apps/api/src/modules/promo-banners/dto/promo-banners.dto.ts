import { Transform } from 'class-transformer';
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
import { ENTITY_ID_REGEX, SAFE_IMAGE_URL_REGEX } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class CreatePromoBannerDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  subtitle?: string | null;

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
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  targetProductId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean = true;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number = 0;
}

export class UpdatePromoBannerDto {
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  title?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  subtitle?: string | null;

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
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @Transform(trimString)
  @Matches(ENTITY_ID_REGEX)
  targetProductId?: string | null;

  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_o, v) => v !== undefined)
  @IsInt()
  @Min(0)
  @Max(10000)
  displayOrder?: number;
}

export class ListPromoBannersDto extends PaginationQueryDto {
  @IsOptional()
  @IsIn(['true', 'false'])
  activeOnly?: 'true' | 'false';

  @IsOptional()
  @IsIn(['displayOrder', 'title', 'createdAt'])
  sortBy?: 'displayOrder' | 'title' | 'createdAt';
}
