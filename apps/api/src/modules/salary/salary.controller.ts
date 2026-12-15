import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  PartnerCashEntryType,
  PartnerCashPaymentMode,
  UserRole,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { IsIstDateString } from '../../common/decorators/is-ist-date.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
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

class ListCashEntriesQueryDto {
  @IsOptional()
  @IsString()
  deliveryBoyId?: string;

  @IsOptional()
  @IsEnum(PartnerCashEntryType)
  entryType?: PartnerCashEntryType;

  @IsOptional()
  @IsIstDateString()
  fromDate?: string;

  @IsOptional()
  @IsIstDateString()
  toDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  includeVoided?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000000)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

class CreatePartnerCashEntryDto {
  @IsString()
  deliveryBoyId!: string;

  @IsEnum(PartnerCashEntryType)
  entryType!: PartnerCashEntryType;

  @IsOptional()
  @IsEnum(PartnerCashPaymentMode)
  paymentMode?: PartnerCashPaymentMode;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountMinor!: number;

  @IsOptional()
  @IsIstDateString()
  entryDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string;

  @IsString()
  @MinLength(2)
  @MaxLength(500)
  notes!: string;
}

class UpdatePartnerCashNoteDto {
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  notes!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  referenceNo?: string | null;
}

class VoidPartnerCashEntryDto {
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  reason!: string;
}

@Controller('salary')
export class SalaryController {
  constructor(private readonly salaryService: SalaryService) {}

  @Get('substitutions')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'READ' },
  })
  listSubstitutions() {
    return this.salaryService.listSubstitutions(true);
  }

  @Post('substitutions')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_salaries', action: 'WRITE' },
  })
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
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_salaries', action: 'DELETE' },
  })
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
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'READ' },
  })
  getMonthlySummary(@Query('month') month?: string) {
    return this.salaryService.getMonthlySummary(month);
  }

  @Get('my')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: { section: 'delivery_account', action: 'READ' },
  })
  getMyEarnings(
    @CurrentUser() user: AuthenticatedUser,
    @Query('month') month?: string,
  ) {
    return this.salaryService.getMyEarnings(user, month);
  }

  @Post('generate')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'WRITE' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'WRITE' },
  })
  generateStatements(
    @Body() dto: GenerateSalaryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.generateStatements(dto.month, user, req);
  }

  @Get('cash-entries')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'READ' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'READ' },
  })
  listCashEntries(@Query() query: ListCashEntriesQueryDto) {
    return this.salaryService.listCashEntries(query);
  }

  @Get('cash-entries/my')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: { section: 'delivery_account', action: 'READ' },
  })
  getMyCashEntries(@CurrentUser() user: AuthenticatedUser) {
    return this.salaryService.getMyCashEntries(user);
  }

  @Post('cash-entries')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'WRITE' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'WRITE' },
  })
  createCashEntry(
    @Body() dto: CreatePartnerCashEntryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.salaryService.createCashEntry(dto, user, req, idempotencyKey);
  }

  @Patch('cash-entries/:id/note')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'EDIT' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'EDIT' },
  })
  updateCashEntryNote(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdatePartnerCashNoteDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.updateCashEntryNote(id, dto, user, req);
  }

  @Post('cash-entries/:id/void')
  @Roles(UserRole.SUPER_ADMIN)
  voidCashEntry(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: VoidPartnerCashEntryDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.salaryService.voidCashEntry(id, dto.reason, user, req);
  }

  @Post(':id/mark-paid')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_SALARIES')
  @RequireAuthority({
    FINANCE: { section: 'finance_salaries', action: 'EDIT' },
    ADMIN_STAFF: { section: 'admin_salaries', action: 'EDIT' },
  })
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
