import { Global, Module } from '@nestjs/common';
import { AppLoggerService } from '../logger/app-logger.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [AppLoggerService, RedisService],
  exports: [AppLoggerService, RedisService],
})
export class RedisModule {}
