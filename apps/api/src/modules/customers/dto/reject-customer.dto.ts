import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { trimString } from '../../../common/dto/dto-transforms';

export class RejectCustomerDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  reason!: string;
}
