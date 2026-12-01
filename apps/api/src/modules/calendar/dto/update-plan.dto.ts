import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  ENTITY_ID_REGEX,
  type FrequencyConfig,
  type SubscriptionFrequency,
} from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';

const VALID_FREQUENCIES = [
  'DAILY',
  'ALTERNATE_DAYS',
  'WEEKDAYS',
  'CUSTOM_DATES',
  'EVERY_N_DAYS',
] as const;

export class MilkPlanItemDto {
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid milk pouch size.',
  })
  milkPouchId!: string;

  @IsInt()
  @Min(0)
  @Max(100)
  quantity!: number;

  @IsOptional()
  @IsIn(VALID_FREQUENCIES)
  frequency?: SubscriptionFrequency;

  @IsOptional()
  @IsObject()
  frequencyConfigJson?: FrequencyConfig | null;
}

export class UpdateMilkPlanDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MilkPlanItemDto)
  items!: MilkPlanItemDto[];

  @IsOptional()
  @IsIn(VALID_FREQUENCIES)
  frequency?: SubscriptionFrequency;

  @IsOptional()
  @IsObject()
  frequencyConfigJson?: FrequencyConfig | null;
}
