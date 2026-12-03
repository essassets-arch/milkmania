import { Global, Module } from '@nestjs/common';
import { AppLoggerService } from '../logger/app-logger.service';
import { LoginLockoutService } from './login-lockout.service';
import { RedisService } from './redis.service';

@Global()
@Module({
  providers: [AppLoggerService, RedisService, LoginLockoutService],
  exports: [AppLoggerService, RedisService, LoginLockoutService],
})
export class RedisModule {}
