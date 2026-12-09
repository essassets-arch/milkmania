import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  Validate,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { ENTITY_ID_REGEX, type GeoJsonPolygon } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { IsGeoJsonPolygonConstraint } from '../validators/geojson-polygon.validator';
import { ZonePincodeInputDto } from './detect-pincodes.dto';

export class UpdateZoneDto {
  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  city?: string | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Transform(trimString)
  @IsString()
  @Matches(/^#[0-9A-Fa-f]{6}$/, {
    message: 'Please pick a valid color.',
  })
  color?: string;

  @ValidateIf((_obj, value) => value !== undefined)
  @Validate(IsGeoJsonPolygonConstraint)
  geoJsonPolygon?: GeoJsonPolygon;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid vendor or warehouse.',
  })
  assignedVendorId?: string | null;

  @ValidateIf((_obj, value) => value !== undefined && value !== null)
  @Transform(trimString)
  @IsString()
  @Matches(ENTITY_ID_REGEX, {
    message: 'Please select a valid delivery partner.',
  })
  assignedDeliveryBoyId?: string | null;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsBoolean()
  isActive?: boolean;

  @ValidateIf((_obj, value) => value !== undefined)
  @IsInt()
  @Min(0)
  @Max(1000)
  priority?: number;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ZonePincodeInputDto)
  pincodes?: ZonePincodeInputDto[];
}
