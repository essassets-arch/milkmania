import {
  Body,
  Controller,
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
import {
  type AuthenticatedUser,
  CurrentUser,
} from '../../common/decorators/current-user.decorator';
import { RequireAuthority } from '../../common/decorators/authority.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { RequestWithContext } from '../../common/middleware/request-id.middleware';
import { ParseEntityIdPipe } from '../../common/pipes/parse-entity-id.pipe';
import {
  CreateAdminOrderDto,
  CreateOrderDto,
  ListMyOrdersDto,
  ListOrdersDto,
  ProductDemandQueryDto,
  UpdateOrderStatusDto,
} from './dto/orders.dto';
import { OrdersService } from './orders.service';

@Controller('orders')
export class OrdersController {
  constructor(private readonly ordersService: OrdersService) {}

  @Post()
  @Roles(UserRole.CONSUMER)
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Body() dto: CreateOrderDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.ordersService.create(dto, user, req);
  }

  @Post('admin')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_orders', action: 'WRITE' },
  })
  @HttpCode(HttpStatus.CREATED)
  async createOnBehalf(
    @Body() dto: CreateAdminOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.ordersService.create(
      dto,
      {
        ...actor,
        customerProfileId: dto.customerId,
      },
      req,
    );
  }

  @Get('my')
  @Roles(UserRole.CONSUMER)
  async listMy(
    @Query() query: ListMyOrdersDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.listMy(query, user);
  }

  @Get()
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_orders', action: 'READ' },
    FINANCE: {
      anyOf: [
        { section: 'finance_accounts', action: 'READ' },
        { section: 'finance_refunds', action: 'READ' },
        { section: 'finance_overview', action: 'READ' },
      ],
    },
  })
  async listAll(@Query() query: ListOrdersDto) {
    return this.ordersService.listAll(query);
  }

  @Get('product-demand')
  @Roles(UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_orders', action: 'READ' },
    FINANCE: {
      anyOf: [
        { section: 'finance_overview', action: 'READ' },
        { section: 'finance_refunds', action: 'READ' },
      ],
    },
  })
  async getProductDemand(@Query() query: ProductDemandQueryDto) {
    return this.ordersService.getProductDemand(query);
  }

  @Get(':id')
  @Roles(UserRole.CONSUMER, UserRole.SUPER_ADMIN, UserRole.FINANCE, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_orders', action: 'READ' },
    FINANCE: {
      anyOf: [
        { section: 'finance_accounts', action: 'READ' },
        { section: 'finance_refunds', action: 'READ' },
      ],
    },
  })
  async getById(
    @Param('id', ParseEntityIdPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.ordersService.getById(id, user);
  }

  @Patch(':id/status')
  @Roles(UserRole.SUPER_ADMIN, UserRole.STAFF)
  @RequirePermissions('MANAGE_ORDERS')
  @RequireAuthority({
    ADMIN_STAFF: { section: 'admin_orders', action: 'EDIT' },
  })
  async updateStatus(
    @Param('id', ParseEntityIdPipe) id: string,
    @Body() dto: UpdateOrderStatusDto,
    @CurrentUser() user: AuthenticatedUser,
    @Req() req: RequestWithContext,
  ) {
    return this.ordersService.updateStatus(id, dto, user, req);
  }
}
