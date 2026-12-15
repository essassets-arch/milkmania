import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { CreateBillingAdjustmentDto } from './dto/create-billing-adjustment.dto';
import {
  FinanceBillingQueryDto,
  FinanceDateRangeQueryDto,
  ListFinanceAccountsDto,
  ListLedgerDto,
} from './dto/finance-query.dto';
import { FinanceService } from './finance.service';

@Controller('finance')
export class FinanceController {
  constructor(private readonly financeService: FinanceService) {}

  @Get('summary')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_overview', action: 'READ' },
        { section: 'finance_billing', action: 'READ' },
        { section: 'finance_refunds', action: 'READ' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_finance', action: 'READ' },
  })
  async getSummary(@Query() query: FinanceDateRangeQueryDto) {
    return this.financeService.getSummary(query);
  }

  @Get('billing')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_billing', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_finance', action: 'READ' },
  })
  async getBilling(@Query() query: FinanceBillingQueryDto) {
    return this.financeService.getBilling(query);
  }

  @Get('accounts')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_accounts', action: 'READ' },
        { section: 'finance_overview', action: 'READ' },
        { section: 'finance_refunds', action: 'WRITE' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_finance', action: 'READ' },
  })
  async getAccounts(@Query() query: ListFinanceAccountsDto) {
    return this.financeService.getAccounts(query);
  }

  @Get('ledger/my')
  @Roles(UserRole.CONSUMER)
  async getMyLedger(
    @Query() query: PaginationQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.financeService.getMyLedger(query, user);
  }

  @Get('ledger')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    FINANCE: {
      anyOf: [
        { section: 'finance_ledger', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
    ADMIN_STAFF: { section: 'admin_finance', action: 'READ' },
  })
  async getLedger(@Query() query: ListLedgerDto) {
    return this.financeService.getLedger(query);
  }

  @Post('adjustments')
  @Roles(UserRole.SUPER_ADMIN)
  async createBillingAdjustment(
    @Body() dto: CreateBillingAdjustmentDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.financeService.createBillingAdjustment(dto, user, req);
  }
}
