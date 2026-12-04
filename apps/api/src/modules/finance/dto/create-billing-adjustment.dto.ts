import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';

export class CreateBillingAdjustmentDto {
  @IsString()
  @MinLength(4)
  @MaxLength(64)
  customerId!: string;

  @IsIn(['CREDIT', 'DEBIT', 'SET_EXACT_BALANCE'])
  mode!: 'CREDIT' | 'DEBIT' | 'SET_EXACT_BALANCE';

  @Type(() => Number)
  @IsInt()
  @Min(-100_000_000)
  @Max(100_000_000)
  amountMinor!: number;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3, { message: 'Please enter a short reason (at least 3 characters).' })
  @MaxLength(300)
  reason!: string;

  @IsOptional()
  @IsIstDateString()
  referenceDate?: string;
}
