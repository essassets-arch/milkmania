import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  parseStrictPositiveInt,
  trimString,
} from '../../../common/dto/dto-transforms';

export class CreateP2pPaymentDto {
  @Transform(parseStrictPositiveInt)
  @IsInt()
  @Min(1)
  @Max(100000000)
  amountMinor!: number;

  @IsOptional()
  @ValidateIf((_o, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  referenceNote?: string | null;
}
