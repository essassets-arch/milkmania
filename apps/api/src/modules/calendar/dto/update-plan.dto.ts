import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';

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
}

export class UpdateMilkPlanDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MilkPlanItemDto)
  items!: MilkPlanItemDto[];
}
