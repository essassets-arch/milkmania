import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import { CustomersService } from './customers.service';
import { ApproveCustomerDto } from './dto/approve-customer.dto';
import { CreateCustomerDto } from './dto/create-customer.dto';
import {
  ListCustomersDto,
  ListMySubmissionsDto,
} from './dto/list-customers.dto';
import { RejectCustomerDto } from './dto/reject-customer.dto';
import { SubmitCustomerDto } from './dto/submit-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customersService: CustomersService) {}

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_customers', action: 'READ' },
        { section: 'admin_orders', action: 'WRITE' },
        { section: 'admin_coupons', action: 'WRITE' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
    FINANCE: {
      anyOf: [
        { section: 'finance_accounts', action: 'READ' },
        { section: 'finance_refunds', action: 'WRITE' },
        { section: 'finance_billing', action: 'READ' },
      ],
    },
    VENDOR: {
      anyOf: [
        { section: 'vendor_customers', action: 'READ' },
        { section: 'vendor_dispatch', action: 'READ' },
      ],
    },
  })
  async list(@Query() query: ListCustomersDto) {
    return this.customersService.list(query);
  }

  @Post()
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'WRITE' },
    VENDOR: { section: 'vendor_customers', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateCustomerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.create(dto, req);
  }

  @Post('submit')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: { section: 'delivery_add_customer', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async submit(
    @Body() dto: SubmitCustomerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.submitByDeliveryBoy(dto, req);
  }

  @Get('my-submissions')
  @Roles(UserRole.DELIVERY_BOY)
  @RequireAuthority({
    DELIVERY: { section: 'delivery_submissions', action: 'READ' },
  })
  async mySubmissions(
    @Query() query: ListMySubmissionsDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.listMySubmissions(query, req);
  }

  @Get(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: {
      anyOf: [
        { section: 'admin_customers', action: 'READ' },
        { section: 'admin_finance', action: 'READ' },
      ],
    },
    FINANCE: { section: 'finance_accounts', action: 'READ' },
    VENDOR: { section: 'vendor_customers', action: 'READ' },
  })
  async getById(@Param('id', ParseEntityIdPipe) id: string) {
    return this.customersService.getById(id);
  }

  @Patch(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'EDIT' },
    VENDOR: { section: 'vendor_customers', action: 'EDIT' },
  })
  async update(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateCustomerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.update(id, dto, req);
  }

  @Delete(':id')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'DELETE' },
    VENDOR: { section: 'vendor_customers', action: 'DELETE' },
  })
  async remove(
    @Param('id', ParseEntityIdPipe) id: string,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.softDelete(id, req);
  }

  @Post(':id/approve')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'EDIT' },
    VENDOR: { section: 'vendor_customers', action: 'EDIT' },
  })
  @HttpCode(HttpStatus.OK)
  async approve(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: ApproveCustomerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.approve(id, dto, req);
  }

  @Post(':id/reject')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF, UserRole.VENDOR)
  @RequirePermissions('MANAGE_CUSTOMERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_customers', action: 'EDIT' },
    VENDOR: { section: 'vendor_customers', action: 'EDIT' },
  })
  @HttpCode(HttpStatus.OK)
  async reject(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: RejectCustomerDto,
    @Req() req: RequestWithContext,
  ) {
    return this.customersService.reject(id, dto, req);
  }
}
