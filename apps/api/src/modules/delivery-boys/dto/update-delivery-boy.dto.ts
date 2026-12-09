import { SalaryMode } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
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

export class UpdateDeliveryBoyDto {
  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.replace(/[\s()-]/g, '').trim() : value,
  )
  @IsString()
  @Matches(/^(\+91|91|0)?[6-9]\d{9}$/, {
    message: 'Please enter a valid 10-digit mobile number.',
  })
  phone?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined && value !== '')
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.trim() || null : value,
  )
  @IsEmail({}, { message: 'Please enter a valid email address.' })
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
  @MinLength(2)
  @MaxLength(40)
  employeeCode?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(50)
  vehicleType?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(30)
  vehicleNumber?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(50)
  licenseNumber?: string;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined && value !== '')
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.trim().toUpperCase() || null : value,
  )
  @IsIn(['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'], {
    message: 'Please select a valid blood group.',
  })
  bloodGroup?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined)
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  emergencyContactName?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined && value !== '')
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.replace(/[\s()-]/g, '').trim() || null : value,
  )
  @IsString()
  @Matches(/^(\+91|91|0)?[6-9]\d{9}$/, {
    message: 'Emergency phone must be a valid 10-digit mobile number.',
  })
  emergencyContactPhone?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined)
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  address?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined && value !== '')
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.replace(/\s+/g, '').trim() || null : value,
  )
  @IsString()
  @Matches(/^[2-9]\d{11}$/, {
    message: 'Please enter a valid 12-digit Aadhaar number.',
  })
  aadhaarNumber?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined && value !== '')
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.replace(/\s+/g, '').trim().toUpperCase() || null : value,
  )
  @IsString()
  @Matches(/^[A-Z]{5}\d{4}[A-Z]$/, {
    message: 'Please enter a valid 10-character PAN number (e.g. ABCDE1234F).',
  })
  panNumber?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null && value !== undefined)
  @Transform(({ value }) =>
    value === null ? null : typeof value === 'string' ? value.trim() || null : value,
  )
  @IsString()
  @MaxLength(80)
  nonCriminalCertNumber?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  notes?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsEnum(SalaryMode)
  salaryMode?: SalaryMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000)
  ratePerLitreMinor?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(10000)
  commissionBps?: number;

  @IsOptional()
  @IsIn(['ACTIVE', 'INACTIVE', 'ON_LEAVE', 'SUSPENDED'])
  accountStatus?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000000)
  cashLimitMinor?: number;

  @IsOptional()
  @IsIn(['PER_DELIVERY', 'SALARIED'])
  payPlanType?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100000000)
  baseSalaryMinor?: number;
}
