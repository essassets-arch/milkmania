import { Module } from '@nestjs/common';
import { CodCashController } from './cod-cash.controller';
import { CodCashService } from './cod-cash.service';

@Module({
  controllers: [CodCashController],
  providers: [CodCashService],
  exports: [CodCashService],
})
export class CodCashModule {}
