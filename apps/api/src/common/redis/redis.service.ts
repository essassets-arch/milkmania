import {
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import Redis from 'ioredis';
import {
  RateLimiterMemory,
  RateLimiterRedis,
  RateLimiterRes,
} from 'rate-limiter-flexible';
import { getPlainErrorMessage } from '@milkmania/shared';
import { getEnv } from '../config/env';
import { AppLoggerService } from '../logger/app-logger.service';
import { RateLimitExceededException } from '../exceptions/rate-limit.exception';
import { normalizeIdentifier } from '../utils/phone.util';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  public readonly client: Redis;

  public readonly loginIpLimiter: RateLimiterRedis;
  public readonly loginFailIpIdentLimiter: RateLimiterRedis;
  public readonly loginFailIdentLimiter: RateLimiterRedis;
  public readonly registerIpLimiter: RateLimiterRedis;
  public readonly registerSubnetLimiter: RateLimiterRedis;
  public readonly refreshIpLimiter: RateLimiterRedis;
  public readonly apiPublicIpLimiter: RateLimiterRedis;
  public readonly apiUserLimiter: RateLimiterRedis;

  constructor(private readonly logger: AppLoggerService) {
    const env = getEnv();
    this.client = new Redis(env.REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => Math.min(times * 100, 2000),
    });

    this.client.on('error', (err) => {
      this.logger.error(`Redis error: ${err.message}`, undefined, 'RedisService');
    });

    this.loginIpLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:login:ip',
      points: 20,
      duration: 900,
      insuranceLimiter: new RateLimiterMemory({ points: 20, duration: 900 }),
    });

    this.loginFailIpIdentLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:login:ip_ident',
      points: 30,
      duration: 900,
      blockDuration: 900,
      insuranceLimiter: new RateLimiterMemory({
        points: 30,
        duration: 900,
        blockDuration: 900,
      }),
    });

    this.loginFailIdentLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:login:ident',
      points: 20,
      duration: 3600,
      blockDuration: 900,
      insuranceLimiter: new RateLimiterMemory({
        points: 20,
        duration: 3600,
        blockDuration: 900,
      }),
    });

    this.registerIpLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:register:ip',
      points: 5,
      duration: 900,
      insuranceLimiter: new RateLimiterMemory({ points: 5, duration: 900 }),
    });

    this.registerSubnetLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:register:subnet',
      points: 15,
      duration: 3600,
      insuranceLimiter: new RateLimiterMemory({ points: 15, duration: 3600 }),
    });

    this.refreshIpLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:refresh:ip',
      points: 30,
      duration: 900,
      insuranceLimiter: new RateLimiterMemory({ points: 30, duration: 900 }),
    });

    this.apiPublicIpLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:api:ip',
      points: 120,
      duration: 60,
    });

    this.apiUserLimiter = new RateLimiterRedis({
      storeClient: this.client,
      keyPrefix: 'rl:api:user',
      points: 120,
      duration: 60,
    });
  }

  private getInsuranceLimiter(
    limiter: RateLimiterRedis,
  ): RateLimiterMemory | undefined {
    const candidate = (
      limiter as unknown as { insuranceLimiter?: RateLimiterMemory }
    ).insuranceLimiter;
    return candidate instanceof RateLimiterMemory ? candidate : undefined;
  }

  async consumeOrThrow(
    limiter: RateLimiterRedis,
    key: string,
    points = 1,
    failOpen = false,
  ): Promise<void> {
    try {
      await limiter.consume(key, points);
    } catch (err) {
      if (err instanceof RateLimiterRes) {
        const retryAfterSeconds = Math.max(1, Math.ceil(err.msBeforeNext / 1000));
        throw new RateLimitExceededException({
          limit: limiter.points,
          remaining: Math.max(0, err.remainingPoints),
          retryAfterSeconds,
          resetEpochSeconds: Math.ceil((Date.now() + err.msBeforeNext) / 1000),
        });
      }
      const failMode = getEnv().RATE_LIMIT_FAIL_MODE;
      if (failOpen || failMode === 'open') {
        this.logger.warn(
          `Rate limiter Redis unavailable (fail-open for ${limiter.keyPrefix}): ${(err as Error).message}`,
          'RedisService',
        );
        return;
      }
      this.logger.warn(
        `Rate limiter Redis unavailable (fail-closed for ${limiter.keyPrefix}): ${(err as Error).message}`,
        'RedisService',
      );
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
        userMessage: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
      });
    }
  }

  async checkBlockedOrThrow(
    limiter: RateLimiterRedis,
    key: string,
    failOpen = false,
  ): Promise<void> {
    try {
      const res = await limiter.get(key);
      if (res && res.remainingPoints <= 0) {
        const retryAfterSeconds = Math.max(1, Math.ceil(res.msBeforeNext / 1000));
        throw new RateLimitExceededException({
          limit: limiter.points,
          remaining: 0,
          retryAfterSeconds,
          resetEpochSeconds: Math.ceil((Date.now() + res.msBeforeNext) / 1000),
        });
      }
    } catch (err) {
      if (err instanceof RateLimitExceededException) {
        throw err;
      }
      const failMode = getEnv().RATE_LIMIT_FAIL_MODE;
      if (failOpen || failMode === 'open') {
        this.logger.warn(
          `Rate limiter lookup unavailable (fail-open for ${limiter.keyPrefix}): ${(err as Error).message}`,
          'RedisService',
        );
        return;
      }

      const insurance = this.getInsuranceLimiter(limiter);
      if (insurance && failMode === 'closed_auth') {
        try {
          const fallbackRes = await insurance.get(key);
          if (fallbackRes && fallbackRes.remainingPoints <= 0) {
            const retryAfterSeconds = Math.max(
              1,
              Math.ceil(fallbackRes.msBeforeNext / 1000),
            );
            throw new RateLimitExceededException({
              limit: limiter.points,
              remaining: 0,
              retryAfterSeconds,
              resetEpochSeconds: Math.ceil(
                (Date.now() + fallbackRes.msBeforeNext) / 1000,
              ),
            });
          }
          this.logger.warn(
            `Rate limiter Redis lookup error (${limiter.keyPrefix}), using in-memory fallback: ${(err as Error).message}`,
            'RedisService',
          );
          return;
        } catch (fallbackErr) {
          if (fallbackErr instanceof RateLimitExceededException) {
            throw fallbackErr;
          }
        }
      }

      this.logger.warn(
        `Rate limiter lookup error (fail-closed for ${limiter.keyPrefix}): ${(err as Error).message}`,
        'RedisService',
      );
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
        userMessage: getPlainErrorMessage('SERVICE_UNAVAILABLE'),
      });
    }
  }

  async consumeLoginFailure(ip: string, identifier: string): Promise<void> {
    const normIdent = normalizeIdentifier(identifier).value;
    await Promise.allSettled([
      this.loginFailIpIdentLimiter.consume(`${ip}:${normIdent}`, 1),
      this.loginFailIdentLimiter.consume(normIdent, 1),
    ]);
  }

  async resetLoginFailure(ip: string, identifier: string): Promise<void> {
    const normIdent = normalizeIdentifier(identifier).value;
    const ipIdentKey = `${ip}:${normIdent}`;
    const insurance = this.getInsuranceLimiter(this.loginFailIpIdentLimiter);
    await Promise.allSettled([
      this.loginFailIpIdentLimiter.delete(ipIdentKey),
      ...(insurance ? [insurance.delete(ipIdentKey)] : []),
    ]);
  }

  async onModuleInit() {
    if (this.client.status === 'ready') {
      return;
    }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        cleanup();
        resolve();
      }, 3000);
      const onReady = () => {
        cleanup();
        resolve();
      };
      const onErr = () => {
        // Keep waiting up to timeout or ready; avoid unhandled rejection on startup.
      };
      const cleanup = () => {
        clearTimeout(timer);
        this.client.off('ready', onReady);
        this.client.off('error', onErr);
      };
      this.client.once('ready', onReady);
      this.client.on('error', onErr);
    });
  }

  async ping(): Promise<string> {
    return this.client.ping();
  }

  async onModuleDestroy() {
    try {
      await this.client.quit();
    } catch {
      this.client.disconnect();
    }
  }
}
