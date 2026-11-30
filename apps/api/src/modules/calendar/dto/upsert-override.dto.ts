import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsString,
  ValidateNested,
} from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';
import { MilkPlanItemDto } from './update-plan.dto';

export class UpsertOverrideDto {
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  date!: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => MilkPlanItemDto)
  items!: MilkPlanItemDto[];
}
