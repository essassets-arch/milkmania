import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const parseOptionalCoordinate = ({ value }: { value: unknown }) => {
  if (value === undefined || value === null) {
    return value;
  }
  if (typeof value === 'boolean') {
    return Number.NaN;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (trimmed.length === 0) {
      return Number.NaN;
    }
    const num = Number(trimmed);
    return Number.isFinite(num) ? num : Number.NaN;
  }
  return value;
};

export class RegisterDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @Transform(trimString)
  @IsString()
  @Matches(/^(?=(?:.*\d){10,15})\+?[0-9\s()-]{10,18}$/, {
    message: 'Please enter a valid phone number.',
  })
  phone!: string;

  @IsOptional()
  @Transform(trimString)
  @IsEmail()
  @MaxLength(160)
  email?: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/\S/, { message: 'Password must contain non-space characters.' })
  password!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(300)
  addressLine?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  landmark?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Please enter a valid 6-digit pincode.',
  })
  pincode?: string;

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

  @IsOptional()
  @IsIn(['web', 'mobile'])
  clientType?: 'web' | 'mobile';
}
