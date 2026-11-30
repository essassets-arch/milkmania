import {
  ValidatorConstraint,
  type ValidatorConstraintInterface,
} from 'class-validator';
import { geoJsonPolygonSchema } from '@milkmania/shared';

@ValidatorConstraint({ name: 'isGeoJsonPolygon', async: false })
export class IsGeoJsonPolygonConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown): boolean {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return false;
    }
    const keys = Object.keys(value);
    if (
      keys.length !== 2 ||
      !keys.includes('type') ||
      !keys.includes('coordinates')
    ) {
      return false;
    }
    return geoJsonPolygonSchema.safeParse(value).success;
  }

  defaultMessage(): string {
    return 'Please draw a valid delivery area boundary.';
  }
}
