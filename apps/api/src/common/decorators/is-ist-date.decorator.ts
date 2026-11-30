import {
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';
import { isValidIstDateString } from '@milkmania/shared';

export function IsIstDateString(validationOptions?: ValidationOptions) {
  return function (object: object, propertyName: string) {
    registerDecorator({
      name: 'isIstDateString',
      target: object.constructor,
      propertyName,
      options: {
        message: 'Please select a valid date (YYYY-MM-DD).',
        ...validationOptions,
      },
      validator: {
        validate(value: unknown): boolean {
          return typeof value === 'string' && isValidIstDateString(value);
        },
      },
    });
  };
}
