import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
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
  ValidateNested,
} from 'class-validator';
import {
  AUTHORITY_SECTION_KEYS,
  type AuthoritySectionKey,
} from '@milkmania/shared';

const trimValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class SectionAuthorityUpdateItemDto {
  @IsString()
  @IsIn(AUTHORITY_SECTION_KEYS)
  sectionKey!: AuthoritySectionKey;

  @IsOptional()
  @IsBoolean()
  read?: boolean;

  @IsOptional()
  @IsBoolean()
  write?: boolean;

  @IsOptional()
  @IsBoolean()
  edit?: boolean;

  @IsOptional()
  @IsBoolean()
  delete?: boolean;
}

export class BulkAuthorityUpdateDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => SectionAuthorityUpdateItemDto)
  updates!: SectionAuthorityUpdateItemDto[];
}

export class ListPanelAuthorityQueryDto {
  @IsOptional()
  @Transform(trimValue)
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @IsIn(['all', 'custom', 'default', 'restricted'])
  filter?: 'all' | 'custom' | 'default' | 'restricted';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class CreateFinanceUserDto {
  @Transform(trimValue)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @Transform(trimValue)
  @IsString()
  @Matches(/^(?=(?:.*\d){10,15})[+\d\s()-]{10,20}$/, {
    message: 'Please enter a valid phone number.',
  })
  phone!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @Transform(trimValue)
  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  @MaxLength(100)
  @Matches(/\S/, { message: 'Password cannot be blank spaces.' })
  password!: string;
}

export class UpdateFinanceUserDto {
  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimValue)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(trimValue)
  @IsString()
  @Matches(/^(?=(?:.*\d){10,15})[+\d\s()-]{10,20}$/, {
    message: 'Please enter a valid phone number.',
  })
  phone?: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @Transform(trimValue)
  @IsEmail()
  email?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== undefined && v !== null && v !== '')
  @IsString()
  @MinLength(8)
  @MaxLength(100)
  @Matches(/\S/, { message: 'Password cannot be blank spaces.' })
  password?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
