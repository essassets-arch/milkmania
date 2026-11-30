import { SetMetadata } from '@nestjs/common';

export type RateLimitTier = 'login' | 'register' | 'refresh' | 'api' | 'skip';

export const RATE_LIMIT_KEY = 'rateLimitTier';
export const RateLimit = (tier: RateLimitTier) =>
  SetMetadata(RATE_LIMIT_KEY, tier);
