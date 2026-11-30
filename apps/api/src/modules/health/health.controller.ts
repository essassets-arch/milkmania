import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { getPlainErrorMessage } from '@milkmania/shared';
import { Public } from '../../common/decorators/public.decorator';
import { RateLimit } from '../../common/decorators/rate-limit.decorator';
import { PrismaService } from '../../common/prisma/prisma.service';
import { RedisService } from '../../common/redis/redis.service';

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Health check timed out')), ms);
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  @Public()
  @RateLimit('skip')
  getLiveness() {
    return {
      status: 'ok',
      service: 'milkmania-api',
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @Public()
  @RateLimit('skip')
  async getReadiness() {
    let database: 'up' | 'down' = 'down';
    let redis: 'up' | 'down' = 'down';

    try {
      await withTimeout(this.prisma.$queryRaw`SELECT 1`, 2000);
      database = 'up';
    } catch {
      database = 'down';
    }

    try {
      const pong = await withTimeout(this.redis.ping(), 2000);
      if (pong === 'PONG') {
        redis = 'up';
      }
    } catch {
      redis = 'down';
    }

    if (database !== 'up' || redis !== 'up') {
      const msg = getPlainErrorMessage('SERVICE_UNAVAILABLE');
      throw new ServiceUnavailableException({
        code: 'SERVICE_UNAVAILABLE',
        message: msg,
        userMessage: msg,
        details: [{ field: 'dependencies', message: `postgres=${database}, redis=${redis}` }],
      });
    }

    return {
      status: 'ready',
      checks: {
        postgres: database,
        database,
        redis,
      },
      timestamp: new Date().toISOString(),
    };
  }
}
