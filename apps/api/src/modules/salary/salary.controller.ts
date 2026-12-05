import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { IsIstDateString } from '../../common/decorators/is-ist-date.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { SalaryService } from './salary.service';

class CreateSubstitutionDto {
  @IsString()
  absentDeliveryBoyId!: string;

  @IsString()
  substituteDeliveryBoyId!: string;

  @IsOptional()
  @IsString()
  zoneId?: string;

  @IsIstDateString()
  startDate!: string;

  @IsIstDateString()
  endDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(250)
  reason?: string;
}

class GenerateSalaryDto {
  @IsOptional()
  @IsString()
  month?: string;
}

class MarkPaidDto {
  @IsOptional()
  @IsString()
  @MaxLength(250)
  notes?: string;
}

@Controller('salary')
export class SalaryController {
  constructor(private readonly salaryService: SalaryService) {}

  @Get('substitutions')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  listSubstitutions() {
    return this.salaryService.listSubstitutions(true);
  }

  @Post('substitutions')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  createSubstitution(
    @Body() dto: CreateSubstitutionDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.createSubstitution(dto, user, req);
  }

  @Delete('substitutions/:id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  cancelSubstitution(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.cancelSubstitution(id, user, req);
  }

  @Get('summary')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  getMonthlySummary(@Query('month') month?: string) {
    return this.salaryService.getMonthlySummary(month);
  }

  @Get('my')
  @Roles(UserRole.DELIVERY_BOY)
  getMyEarnings(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
  ) {
    return this.salaryService.getMyEarnings(user, month);
  }

  @Post('generate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  generateStatements(
    @Body() dto: GenerateSalaryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.generateStatements(dto.month, user, req);
  }

  @Post(':id/mark-paid')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  markPaid(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: MarkPaidDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.salaryService.markStatementPaid(
      id,
      dto.notes,
      user,
      req,
      idempotencyKey,
    );
  }
}
