import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, type RateLimitTier } from '../decorators/rate-limit.decorator';
import { RedisService } from '../redis/redis.service';
import type { RequestWithContext } from '../middleware/request-id.middleware';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const tier = this.reflector.getAllAndOverride<RateLimitTier>(RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (tier === 'skip') {
      return true;
    }

    const req = context.switchToHttp().getRequest<RequestWithContext>();
    if (!req.user?.userId) {
      return true;
    }

    const cost = READ_METHODS.has(req.method.toUpperCase()) ? 1 : 3;
    await this.redis.consumeOrThrow(
      this.redis.apiUserLimiter,
      req.user.userId,
      cost,
      true,
    );
    return true;
  }
}
