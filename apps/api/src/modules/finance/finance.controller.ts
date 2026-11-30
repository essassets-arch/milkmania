import { Controller, Get, Query } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationQueryDto } from '../../common/dto/pagination-query.dto';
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
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  async getSummary(@Query() query: FinanceDateRangeQueryDto) {
    return this.financeService.getSummary(query);
  }

  @Get('billing')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  async getBilling(@Query() query: FinanceBillingQueryDto) {
    return this.financeService.getBilling(query);
  }

  @Get('accounts')
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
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
  @Roles(UserRole.FINANCE, UserRole.SUPER_ADMIN)
  async getLedger(@Query() query: ListLedgerDto) {
    return this.financeService.getLedger(query);
  }
}
