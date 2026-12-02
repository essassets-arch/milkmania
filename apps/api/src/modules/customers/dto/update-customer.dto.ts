import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { ENTITY_ID_REGEX } from '@milkmania/shared';
import {
  parseOptionalCoordinate,
  trimString,
} from '../../../common/dto/dto-transforms';

export class UpdateCustomerDto {
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @Matches(/^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,18}$/, {
    message: 'Please enter a valid phone number.',
  })
  phone?: string;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsEmail()
  @MaxLength(160)
  email?: string | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/\S/, { message: 'Password must contain non-space characters.' })
  password?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  address?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  addressLine?: string;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  landmark?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null && value !== '')
  @Transform(trimString)
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Please enter a valid 6-digit pincode.',
  })
  pincode?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(parseOptionalCoordinate)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(parseOptionalCoordinate)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number | null;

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

  @ValidateIf((_obj, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;
}
