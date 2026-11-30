import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DeliveriesService } from './deliveries.service';
import { RouteQueryDto } from './dto/route-query.dto';

@Controller('deliveries')
@Roles(UserRole.DELIVERY_BOY)
export class DeliveriesController {
  constructor(private readonly deliveriesService: DeliveriesService) {}

  @Get('today')
  async getToday(@CurrentUser() user: AuthenticatedUser) {
    return this.deliveriesService.getRouteForDate(user);
  }

  @Get('route')
  async getRoute(
    @Query() query: RouteQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.deliveriesService.getRouteForDate(user, query.date);
  }
}
