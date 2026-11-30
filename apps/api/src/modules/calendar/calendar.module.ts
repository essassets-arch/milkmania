import { Module } from '@nestjs/common';
import { CalendarController } from './calendar.controller';
import { CalendarService } from './calendar.service';
import { CustomerCalendarController } from './customer-calendar.controller';
import { EffectiveMilkResolver } from './effective-milk.resolver';

@Module({
  controllers: [CalendarController, CustomerCalendarController],
  providers: [CalendarService, EffectiveMilkResolver],
  exports: [CalendarService, EffectiveMilkResolver],
})
export class CalendarModule {}
