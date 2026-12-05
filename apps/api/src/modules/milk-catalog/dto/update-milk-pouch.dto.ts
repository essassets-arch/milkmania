import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { trimString } from '../../../common/dto/dto-transforms';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';

export class UpdateMilkPouchDto {
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(80)
  name?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(100000)
  volumeMl?: number;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(10000000)
  priceMinor?: number;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsIstDateString()
  effectiveFromDate?: string;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  description?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  imageUrl?: string | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}
