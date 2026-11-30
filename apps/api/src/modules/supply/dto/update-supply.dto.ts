import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';

export class UpdateSupplyDto {
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  supplyDate?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  supplierName?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(1)
  @Max(100000000)
  volumeMl?: number;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @IsNumber({ allowNaN: false, allowInfinity: false, maxDecimalPlaces: 2 })
  @Min(0)
  @Max(99.99)
  fatPercent?: number | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(1000000000)
  costMinor?: number;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}
