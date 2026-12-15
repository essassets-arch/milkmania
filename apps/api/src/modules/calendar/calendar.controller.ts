import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CalendarService } from './calendar.service';
import { CreateLeaveDto } from './dto/create-leave.dto';
import { MonthQueryDto } from './dto/month-query.dto';
import { UpdateMilkPlanDto } from './dto/update-plan.dto';
import { UpsertOverrideDto } from './dto/upsert-override.dto';

@Controller('calendar')
@Roles(UserRole.CONSUMER)
export class CalendarController {
  constructor(private readonly calendarService: CalendarService) {}

  @Get('my-plan')
  async getMyPlan(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.getMyPlan(user);
  }

  @Put('my-plan')
  async updateMyPlan(
    @Body() dto: UpdateMilkPlanDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.calendarService.updateMyPlan(dto, user, req);
  }

  @Put('customers/:customerId/plan')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'EDIT' },
    VENDOR: { section: 'vendor_customers', action: 'EDIT' },
  })
  async updateCustomerPlanOnBehalf(
    @Param('customerId', ParseEntityIdPipe) customerId: string,
    @Body() dto: UpdateMilkPlanDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.calendarService.updateMyPlan(
      dto,
      {
        ...actor,
        customerProfileId: customerId,
      },
      req,
    );
  }

  @Get('month')
  async getMyMonth(
    @Query() query: MonthQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.calendarService.getMyMonth(query, user);
  }

  @Put('override')
  async upsertOverride(
    @Body() dto: UpsertOverrideDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.calendarService.upsertOverride(dto, user, req);
  }

  @Get('leaves')
  async listMyLeaves(@CurrentUser() user: AuthenticatedUser) {
    return this.calendarService.listMyLeaves(user);
  }

  @Post('leaves')
  @HttpCode(HttpStatus.CREATED)
  async createLeave(
    @Body() dto: CreateLeaveDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.calendarService.createLeave(dto, user, req);
  }

  @Delete('leaves/:id')
  async cancelLeave(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.calendarService.cancelLeave(id, user, req);
  }
}
