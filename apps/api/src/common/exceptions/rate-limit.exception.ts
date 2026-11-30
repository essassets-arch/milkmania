import { HttpException, HttpStatus } from '@nestjs/common';
import { getPlainErrorMessage } from '@milkmania/shared';

export interface RateLimitHeadersMeta {
  limit: number;
  remaining: number;
  resetEpochSeconds: number;
  retryAfterSeconds: number;
}

export class RateLimitExceededException extends HttpException {
  public readonly rateLimitMeta: RateLimitHeadersMeta;

  constructor(meta: RateLimitHeadersMeta) {
    const msg = getPlainErrorMessage('RATE_LIMITED');
    super(
      {
        code: 'RATE_LIMITED',
        message: msg,
        userMessage: msg,
      },
      HttpStatus.TOO_MANY_REQUESTS,
    );
    this.rateLimitMeta = meta;
  }
}
