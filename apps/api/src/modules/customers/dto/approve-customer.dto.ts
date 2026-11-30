import { Transform } from 'class-transformer';
import { IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';

export class ApproveCustomerDto {
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery area.',
  })
  zoneId?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery partner.',
  })
  assignedDeliveryBoyId?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  notes?: string | null;
}
