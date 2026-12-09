import { Controller, Get, Param, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { Roles } from '../../common/decorators/roles.decorator';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CalendarService } from './calendar.service';
import { MonthQueryDto } from './dto/month-query.dto';

@Controller('customers')
export class CustomerCalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get(':id/calendar')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  async getCustomerCalendar(
    @Param('id', ParseEntityIdPipe) id: string,
    @Query() query: MonthQueryDto,
  ) {
    return this.calendarService.getCustomerCalendar(id, query);
  }
}
