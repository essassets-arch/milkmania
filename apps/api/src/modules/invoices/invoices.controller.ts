import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import type { Response } from 'express';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { InvoicesService } from './invoices.service';

@Controller('invoices')
export class InvoicesController {
  constructor(private readonly invoicesService: InvoicesService) {}

  @Get('order/:orderId/pdf')
  @Roles(UserRole.CONSUMER, UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_orders', action: 'READ' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
    FINANCE: {
      anyOf: [
        { section: 'finance_billing', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
  })
  async downloadOrderInvoice(
    @Param('orderId', ParseEntityIdPipe) orderId: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const pdf = await this.invoicesService.generateOrderInvoicePdf(orderId, user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(pdf.buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pdf.buffer);
  }

  @Get('monthly/:month/pdf')
  @Roles(UserRole.CONSUMER, UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('VIEW_FINANCE')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_finance', action: 'READ' },
    FINANCE: {
      anyOf: [
        { section: 'finance_billing', action: 'READ' },
        { section: 'finance_accounts', action: 'READ' },
      ],
    },
  })
  async downloadMonthlyStatement(
    @Param('month') month: string,
    @Query('customerId') customerId: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const pdf = await this.invoicesService.generateMonthlyStatementPdf(
      month,
      customerId,
      user,
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', String(pdf.buffer.length));
    res.setHeader('Content-Disposition', `attachment; filename="${pdf.filename}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(pdf.buffer);
  }
}
