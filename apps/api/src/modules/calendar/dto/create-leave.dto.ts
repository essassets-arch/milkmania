import { Transform } from 'class-transformer';
import { IsString, MaxLength, ValidateIf } from 'class-validator';
import { IsIstDateString } from '../../../common/decorators/is-ist-date.decorator';
import { trimString } from '../../../common/dto/dto-transforms';

export class CreateLeaveDto {
  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  startDate!: string;

  @Transform(trimString)
  @IsString()
  @IsIstDateString()
  endDate!: string;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  reason?: string | null;
}
