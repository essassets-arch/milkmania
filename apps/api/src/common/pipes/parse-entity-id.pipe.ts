import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { getPlainErrorMessage } from '@milkmania/shared';

const ENTITY_ID_REGEX = /^[a-zA-Z0-9_-]{6,64}$/;

@Injectable()
export class ParseEntityIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (typeof value !== 'string' || !ENTITY_ID_REGEX.test(value.trim())) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'We could not read that item reference. Please try again.',
        userMessage: getPlainErrorMessage('VALIDATION_ERROR'),
      });
    }
    return value.trim();
  }
}
