import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Validate,
} from 'class-validator';
import { type GeoJsonPolygon } from '@milkmania/shared';
import { trimString } from '../../../common/dto/dto-transforms';
import { IsGeoJsonPolygonConstraint } from '../validators/geojson-polygon.validator';

export class ZonePincodeInputDto {
  @Transform(trimString)
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Each pincode must be a valid 6-digit Indian pincode.',
  })
  pincode!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  areaName?: string | null;
}

export class DetectPincodesDto {
  @Validate(IsGeoJsonPolygonConstraint)
  geoJsonPolygon!: GeoJsonPolygon;
}
