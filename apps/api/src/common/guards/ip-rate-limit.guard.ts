import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RATE_LIMIT_KEY, type RateLimitTier } from '../decorators/rate-limit.decorator';
import { RedisService } from '../redis/redis.service';
import { getIpv4Subnet24, getTrustedClientIp } from '../utils/ip.util';
import { normalizeIdentifier } from '../utils/phone.util';
import type { RequestWithContext } from '../middleware/request-id.middleware';

@Injectable()
export class IpRateLimitGuard implements CanActivate {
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
    const ip = getTrustedClientIp(req);

    if (tier === 'login') {
      const body = req.body as Record<string, unknown> | undefined;
      const rawIdentifier =
        typeof body?.identifier === 'string'
          ? body.identifier
          : typeof body?.phone === 'string'
            ? body.phone
            : undefined;
      if (rawIdentifier && rawIdentifier.trim().length > 0) {
        const normIdent = normalizeIdentifier(rawIdentifier).value;
        await this.redis.checkBlockedOrThrow(
          this.redis.loginFailIpIdentLimiter,
          `${ip}:${normIdent}`,
        );
        await this.redis.checkBlockedOrThrow(
          this.redis.loginFailIdentLimiter,
          normIdent,
        );
      }
      await this.redis.consumeOrThrow(this.redis.loginIpLimiter, ip, 1, false);
      return true;
    }

    if (tier === 'register') {
      await this.redis.consumeOrThrow(this.redis.registerIpLimiter, ip, 1, false);
      await this.redis.consumeOrThrow(
        this.redis.registerSubnetLimiter,
        getIpv4Subnet24(ip),
        1,
        false,
      );
      return true;
    }

    if (tier === 'refresh') {
      await this.redis.consumeOrThrow(this.redis.refreshIpLimiter, ip, 1, false);
      return true;
    }

    await this.redis.consumeOrThrow(this.redis.apiPublicIpLimiter, ip, 1, true);
    return true;
  }
}
